# Cloud Monitor 架构说明

Token Monitor 本机组件使用原生同步协议连接云端；Python 网关提供鉴权、持久化和面板接口，官方核心处理协议。

## 数据流与分工

```
Token Monitor widget/headless agent ──官方同步协议──► Python 网关（鉴权/严格校验/2MiB 实测限流）
                                   │ 转发
                                   ▼
                          tm-core（官方 v0.102.0 @1521684，逐字节未改）
                            规范化 / 设备合并(含 limitsOnly) / 多设备聚合 /
                            periodWindows 过期 / syncUploadIntervalMs stale /
                            history / limits / SSE 广播 / subscriptions /
                            sync/content（设置与可选会话标题同步）/
                            devices.json 原子持久化
                                   ▲
                          Python 网关 ingest 成功后读回合并记录
                                   │
                          SQLite tm_snapshot_buckets（5 分钟桶 × 设备本地日）
                                   │
                          /api/v1/tm/overview + / 用量面板
                          （趋势按模型堆叠/活动热力图/会话/项目/配额/订阅）
```

差分测试（tests/test_tm_differential.py）对同一载荷序列（widget 风格、
headless agent 风格、官方 mergeDeviceRecord 生成的载荷、partial、
limits-only、trackedClients 变化、窗口过期、删除）断言：经 Cloud 全链路
与直连官方 hub 的 stats/devices/history/ingest 响应核心字段等价。

固定版本测试 `tests/test_tm_v070_core.py` 校验当前固定版本（v0.102.0）与内核构建号，并验证 v0.70 引入的 CatPaw（`catpaw`）/ FX（`fx`）/ MiniMax Code（`mcode`）/ Factory Droid 客户端、会话实时状态（`waitingForInput`、`liveActivity`、`promptCache`、流式输出速率与父子会话关联）、内容同步端点（`/api/sync/*`）及上报合并；`tests/test_tm_v064_core.py` 与 `tests/test_tm_v062_core.py` 继续验证旧客户端载荷。样例与预期独立提交，不通过当前内核生成预期。
完整依赖与来源哈希由 `tm-core/upstream-v102.json` 固定，`tm-core/sync_vendor.py --check` 校验；生成清单不能替代版本契约检查。Git 保留 vendor 原始字节，跨平台检出不能改变来源哈希。

v0.77.0 上游提供可选批量保存；本项目启动器继续采用默认 `persistIntervalMs=0`，成功回应前立即完成核心文件保存，未接入 `TOKEN_MONITOR_PERSIST_INTERVAL_MS`。上游将文件改为紧凑 JSON，结构版本仍为 1，无需迁移。`tests/test_tm_v077_core.py` 验证旧格式读取、立即落盘和强制终止后的恢复。

v0.78.0–v0.80.0 在内核依赖范围内只改 5 个文件，上报格式不变，旧客户端照常上传。`tests/test_tm_v080_core.py` 验证 Senpi（OmO Native）的几种写法合并为 `senpi` 一个客户端、Muse Code 配额按设备分行，以及共享自定义价格（`customPricing`）经网关读写。

v0.81.0–v0.83.0 在内核依赖范围内改 6 个文件并新增 `hubDelta.js`，上报格式不变。实时流协议升到 4，网关随之改为转发版本 3 和 4（见下文 SSE）；会话多出推理强度与按模型的词元组成。`tests/test_tm_v083_core.py` 验证版本 4 的首帧修订号、新鲜度事件和增量补丁经网关衔接，以及两个新会话字段通过网关校验。

v0.84.0–v0.87.0 在内核依赖范围内改 8 个文件，新增 `uploadDelta.js` 与 `deviceKind.js`，依赖闭包从 25 个文件增加到 27 个。上报端多了两种省流量的做法：一是 15 分钟内已经确认过、没有变化的历史不再重发（省略 `history` 表示保留核心里存的历史，`null` 才清空），对任何 Hub 都这样做；二是增量上报 `POST /api/ingest/delta`，只有 Hub 在完整上报的回执里给出 `upload` 基线时才会启用。网关不提供增量上报（见下文「增量上报」）。实时流协议和会话字段没有变（`hubProtocol.js`、`sessionLive.js` 未改），网关转发的流版本和概览的会话字段白名单照旧。设备记录多出可选的 `deviceKind`（硬件图标提示），后续上报省略时核心保留上次的值；面板还没有用到，概览不带出。Muse 的网页订阅额度跨设备只留一行，Muse Code（命令行）仍按设备分行；新增 Manus 与 OpenDesign 配额。`tests/test_tm_v087_core.py` 验证省略历史与 `null` 清空、网关不给出增量基线、`deviceKind` 透传与保留，以及 Muse 两种额度的分行方式。

v0.88.0–v0.102.0 在内核依赖范围内改 16 个文件、新增 18 个，依赖闭包从 27 个文件增加到 45 个，构建号 core 152、node-hub 运行时 18。数据仍只存在 `devices.json` 一个文件里（多出 `fixedRanges`、`projectPages` 两个顶层键），备份脚本不用改；v0.102 改写过的文件 v0.87 仍能读，可以回退。上游 `package.json` 把 Node 最低版本提到 22.22，内核镜像随之从 `node:22.18.0-slim` 换成 `node:22.22.3-slim`（内核这 45 个文件只用 Node 内置模块，没有 npm 依赖）。这一段的变化和网关的对应做法：

- **正文上限 2 MiB**。官方 Hub 的上限从 1 MiB 提到 2 MiB，上报端也按 2 MiB 组装载荷；被 413 拒绝后只重试一次，改按 1 MiB 且固定去掉模型计时、历史分项和累计项目。网关的上限随之提到 2 MiB，否则 1 到 2 MiB 之间的设备每次上报都走那条缩减的路。校验器的条数上限同时放宽（会话 16384、项目 8192、配额行 256）：官方核心不限条数，2 MiB 里装得下的会话超过原来的 4096 条，而上报端收到 400 不会回退。
- **不提供的三种旁路上传**。固定区间会话分页（`/api/fixed-ranges`，昨天、本周、近 7 天、近 30 天的会话与项目明细）、累计项目分页（`/api/all-time-projects`）和 `/api/ingest/compact` 都要 Hub 在上报回执里当场确认，随后的分页请求还要和核心里刚收下的那次上报对得上。网关的转发队列在核心不可用时先暂存、之后按顺序重放，做不到这一点，所以和增量上报一样不提供：转发不带 `X-Token-Monitor-Fixed-Ranges`，由载荷触发的 `allTimeProjectPages` 等确认字段从回执里去掉，这几条路由返回 404。上报端于是把今日、本月的会话和累计项目照旧内联在完整上报里。代价有两处：单次上报超过 2 MiB 的设备，累计项目汇总会被省略且补不回来（聚合结果标 `projectsIncomplete`）；`/api/stats` 里的 `fixedRangeRevisions`、`allTimeProjectRevisions` 恒为空。
- **全历史活动日历**。v0.90 起设备另报一份不带客户端和模型的全历史每日合计（`history.dailyTotals`），核心按日期跨设备合并，`/api/history` 多出 `dailyTotals` 和 `summary.activeDaysComplete`。只要有一台有用量的设备没报全，核心就不给全历史。网关的 `GET /api/v1/tm/history/calendar` 照这个口径带出，见契约文档。
- **共享的账户名称与顺序**。共享设置多了 `limitAccountPresentation`（桌面端给配额账户起的名称、排的顺序），网关放行它的读写，并在总览的配额行上照它改名、排序。
- **新客户端与配额服务商**。用量客户端多了 Mistral Vibe（`mistral`）、Prime Agent（`prime-agent`）、Jcode（`jcode`）、Junie（`junie`）、OpenCodeReview（`opencodereview`），配额多了 Mistral、Hark。配额窗口多出 `productId`（同一账户下的不同产品，如 OpenCode 的 `go` 与 `zen`），多账户的服务商按账户分行。会话多出 `latestModel`。

`tests/test_tm_v102_core.py` 用官方 `syncPayload.js` 组装真实载荷（`tm-core/make_sync_payload.js`），验证满额上报不被缩减、旁路上传不被确认、账户名称与顺序、全历史日历的完整与不完整两种情况。

## 关键语义（全部由官方代码执行，网关不重造）

- **过期**：`isPeriodExpired` —— periodWindows.{today,month}.endsAt 到期即
  不参与聚合；无窗口时按记录 UTC 日/月兜底；allTime 永不过期。stale 按
  `staleAfterMsForSyncUpload(syncUploadIntervalMs)` 每设备独立判定。
- **合并**：`mergeDeviceRecord` —— limitsOnly:true 继承 periods/窗口等；
  省略 limits/history 时保留旧值；trackedClients 收缩时保留未跟踪客户端
  用量；partial 更新不带 month/allTime 时按官方语义归零（组件与总量矛盾
  时以组件归一）。
- **订阅**：条目必须含 provider+startDate（topup 需 topUps）；过期
  baseUpdatedAt → 409 stale_write；非法币种 → 400。
- **SSE**：首帧 `event: snapshot`；请求头 `X-Token-Monitor-Stream: 3` 可启用
  仅更新设备新鲜度的 `event: freshness`，`4`（官方小组件的默认）另有按
  `baseRevision`/`revision` 衔接的 `event: delta` 补丁，丢帧或乱序时客户端
  重连取完整快照。版本 2、不带或未知版本收完整 `event: stats`（v0.83 起
  版本 2 不再收新鲜度事件，与官方 Hub 相同）。核心合并短时间内的上传广播；
  删除和订阅变更仍发布完整统计，30s `: hb` 心跳。网关只转发内核支持的版本
  3 和 4，字节级透传、不压缩，设置 `x-accel-buffering: no`。
- **精简回执**：外部 `X-Token-Monitor-Response: minimal` 不传给内部核心。
  转发队列收到完整 `stats.devices`、持久保存本请求的规范化记录后，外层才将
  成功回应裁为 `ok/deviceId`。错误及 Retry-After 保持原状；本地快照写入失败
  仍由已确认记录重放。`tests/test_tm_v062_gateway.py` 验证这一顺序。
- **增量上报**：v0.87 起官方上报端在完整上报时带 `X-Token-Monitor-Upload: 1`，
  Hub 在回执里给出 `upload` 基线后，上报端才改发 `/api/ingest/delta` 补丁。
  补丁依赖核心内存里的临时基线，而网关的转发队列要对完整载荷做校验、去重、
  写快照，核心不可用时还要按顺序重放，两者对不上。所以转发队列不把这个请求头
  传给核心，回执里没有 `upload`，上报端一直发完整载荷；误发到
  `/api/ingest/delta` 得到 404，官方上报端据此改发一次完整上报。
- **压缩**：普通响应通过 Starlette 标准压缩器处理（1 KiB、level 1），协商前
  合并重复 Accept-Encoding 头并尊重 q=0；事件流排除在外。跨域允许的新协商头
  仍仅限配置的来源。

## 快照分桶（网关自有，官方无此数据）

`UNIQUE(device_id, local_day, bucket_start)`，桶起点 = 生产者时间
（payload.updatedAt）floor 5 分钟，同桶 UPSERT 保留最后。local_day 回退链：
today.key → timeZone+updatedAt 本地日 → endsAt 反推 → UTC（tz 留空标注）。
保留：近 7 天全量、更早每日一锚点、370 天硬删；阈值触发清理（≥10 分钟）。
v1 tm_devices/tm_snapshots 迁移：快照搬入桶表，设备 payload 启动时回灌
官方 hub，旧表原样保留不删。

## 待发送与快照补写的恢复边界

网关将两个阶段分开持久化：完整载荷尚未获得核心确认时，由
`tm_forwarding` 负责转发；确认结果保存后，完整载荷释放，`tm_outbox`
只负责本地快照补写。原始输入本身不能证明上游接受，不能用它直接伪造历史。

- 同一设备按持久 `ingest_sequence` 顺序发送。前台、后台、设备删除和旧表
  回灌共用设备占用状态；较早请求未确认时，后来请求不能越过它。
  无法立即发送的请求返回 503，并给出重试间隔；只有已确认请求返回成功。
  旧表回灌不会覆盖核心中已存在的设备。设备删除会留下旧表迁移的删除标记，
  防止未完成的迁移再次恢复该设备；已确认的快照补写也会在写事务内重查
  请求状态，删除先完成时不再使用提前取出的旧任务。
- 408/425/429、5xx 和网络错误可重试。默认退避为 5、10、20、40、80、160、
  300 秒，并遵守更长的 `Retry-After`。每条最多尝试 8 次或等待 1 小时，
  以先到者为准；超过保留期的重试要求会导致终结，不会提前重试。
- 活动任务默认上限 1000 条，完整转发载荷的 UTF-8 总量上限 16 MiB；
  入队与容量预占在同一事务中完成。`snapshot_backpressure` 表示没有暂存
  这次请求，客户端仍须稍后重试。设备占用集合可回收并有固定上限，
  不让每个等待请求都占住同步线程。
- 完整输入摘要用于有界幂等。有显式 `updatedAt` 的同一输入在记录保留期内
  复用原请求，确认过的输入只读取当前统计用于响应，不重新发送或重写旧历史。
  没有时间戳的输入只合并同接收本地日仍活动的相同请求；完成后新的心跳
  会产生新的采样时间和序号。这不是永久幂等或按生产时间拒绝旧数据的协议。
- 缺省采样时间在入队时冻结，显式设备时间保留。发送时补时间不能突破核心
  的 2 MiB 正文限制；恰好装满且没有时间戳的合法请求仍按原完整正文首发。
  若此类请求没有核心可识别的日期窗口，重试又已跨日，则终结为
  `forward_sample_time_missing_across_day`，明确保留缺口，而不把昨日用量
  送成今日用量。历史分桶和服务器接收时间沿用最初入队的依据。
- 进程中断可能发生在核心已接收、确认尚未保存之间；在途请求有五分钟
  恢复等待，同设备的后来请求仍被它阻挡。确认保存和释放完整载荷在同一
  数据库事务内完成；失败提交会回滚，后续请求不会加入未提交的旧事务。
- 新转发状态只适用于保存了完整载荷的请求。升级旧库的未确认记录没有这份
  依据，五分钟后隔离，不自动重发，也不生成快照。终结后按 `terminal_at`
  再保留两小时，包含原因和载荷摘要；旧终结行迁移时也获得完整保留窗口。
  网页对等待确认、等待快照及已终结缺口分别提示，不能只靠就绪检查表达历史缺口。

离线超过上述次数、时间或容量边界不承诺无损。规范化、组件合并及当前统计
仍由固定版本的官方核心负责；快照只使用本次请求确认的记录，额度更新不额外
生成用量快照。完整待发送载荷可能含官方身份或订阅字段，应像原数据库一样
保护存储和备份；网页不会原样展示内部失败文本。

## 配置与部署

- `ACCESS_TOKEN` 是面板登录密钥；`TOKEN_MONITOR_SECRET` 是 Token Monitor 同步密钥，留空时停用主实例同步。配置的密钥均至少 32 字符、不得为弱默认值，各用途和各租户之间不得复用。
- `TENANTS_JSON` 为每人配置独立同步密钥和访问密钥；网关与官方核心分别使用 `tenants/<用户>/` 下的数据库和设备文件。服务共用两个容器。
- 跨域默认关闭；`CORS_ORIGINS` 指定来源后启用。接口文档默认关闭，由 `DOCS_ENABLED` 控制。
- 容器使用普通用户、只读根目录、临时文件系统和受限能力。网关默认只绑定 `127.0.0.1:7878`，公网经安全超文本传输协议（HTTPS）反向代理；事件流需关闭代理缓冲。
- `install.sh` 仅为新安装生成两把密钥，重复执行保留已有密钥与租户配置；同步密钥已有空值也保留。在线更新保留 `.env` 和两个数据卷。
- 新数据库只创建 Token Monitor 使用的表。已有数据库中的历史表原样保留，不主动删除；设备删除和历史保留策略仍按各自 Token Monitor 功能执行。
- `hub/scripts/backup.sh` 对两个数据卷及全部已落盘租户执行备份，SQLite 使用一致性快照；`restore.sh` 验证备份后恢复。业务数据备份不含密钥，`.env` 应另外安全保存。

数据库就绪检查共用一秒预算，覆盖进程内互斥锁和 SQLite 写锁等待；超时返回结构化 503。`/api/v1/health/live` 只检查进程响应。SQLite 使用写前日志（WAL），单个 Uvicorn 工作进程管理连接。
