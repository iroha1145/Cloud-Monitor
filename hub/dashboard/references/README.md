# Cloud-Monitor 界面参考与源码

核对时间：2026-09-05；动效部分 2026-09-26 更新，界面与动效 2026-10-18 对齐 game-manage，2026-10-31 参照 Paper Widgets 改了阴影、强调色和列表样式，随后按 TypeUI 复核。此目录保留官方来源与未修改源码；实际采用哪些组件以预览项目导入为准。

## 建议组合

| 来源 | 用在何处 | 本地文件 | 接入说明 |
| --- | --- | --- | --- |
| Beautiful UI | Insight Cards 每日曲线、顶部快捷查找与列表悬停 | `beautifului/InsightCards.tsx`、`SearchList.tsx`、`GlideMenu.tsx` | 曲线使用同源 Liveline；浮窗读取当天记录。搜索接入业务选择回调。 |
| beUI | 刷新状态与数字更新 | `beui/components/motion/button/stateful.tsx`、`number-ticker.tsx` | `StatefulButton` 和 `NumberTicker` 命名导出，保留同目录 base 与 lib helpers。 |
| Rare UI | 顶部告警入口 | `rareui/notification-bell.tsx` | `NotificationBell` 命名或默认导出；`count`、`size={34}`、`color="violet"`、`onClick`。 |
| Transitions.dev | 信息提示框、菜单与详情浮层的节奏 | `transitions/tooltip.css`、对应 `.md` | tooltip.css 为官方 CSS 代码块逐字提取，含减少动画保护，可直接导入。 |
| shadcn/ui | 对话框和通用控件的规范 | `shadcn/dialog.tsx`、`button.tsx` | 官方 new-york-v4 源码，保留许可证；推荐实际通过 shadcn CLI 安装来解析最新依赖。 |

## 依赖与使用限制

Beautiful UI 必须整体导入完整 `beautifului/globals.css` 一次，包括 `@theme inline`；只复制 CSS 变量不够。其依赖 Tailwind CSS v4、`shadow-plugin` 和 React。全局令牌在完整基础文件之后覆盖。`SidebarNav.tsx` 作为研究参考，含付费 `@central-icons-react` 图标，实际接入应换成本项目图标库；建议采用无需付费依赖的 SearchList + GlideMenu。

beUI 的独立组件依赖 `motion`、`clsx`、`tailwind-merge`；StatefulButton 另需 `lucide-react`。已经运行官方 shadcn `view @beui/tabs @beui/number-ticker @beui/button-stateful`，结果保存在 `beui/cli-view.json`。实际工程安装命令：

```sh
npx shadcn@latest add @beui/button-stateful @beui/number-ticker
```

`StatefulButton` 支持 `state="idle" | "loading" | "success" | "error"`，中文标签通过 `loadingText`、`successText`、`errorText` 传入。它包含减少动画处理。

`NumberTicker` 会对 value 做整数四舍五入。金额应以整数分传入，再格式化，而非直接传小数：

```tsx
<NumberTicker value={5145} format={(cents) => (cents / 100).toFixed(2)}
  prefix="$" duration={0.45} stagger={0.018} blur={false} />
```

beUI Tabs 支持 `Tabs`、`TabsList`、`TabsTrigger`、`TabsContent`，`variant="segment" | "pill" | "underline"`，受控 `value/onValueChange`。当前源码没有实现左右箭头焦点游走，关键分区优先使用 shadcn Tabs 的完整键盘交互。可以把 beUI 留给刷新状态和数字变化，避免重叠实现。

Rare UI 通知铃依赖 `motion` 和 `@/lib/utils` 的 cn；告警数量变化时才产生摆动，支持 `useReducedMotion`。需要真实 count 变化，不设置持续循环动画。

## 界面与动效

2026-10-18 按 game-manage 的 `docs/frontend-motion.md` 对齐外观与动效；2026-10-31 按 [Paper Widgets](https://uberdesigner.ai/t/paper-widgets)（uberdesigner 的免费模板，只参照了公开的封面与说明，没有用它的提示词或源码）改了阴影、强调色和列表样式。它的暖灰纸色页面和纸白卡片、细体大数字也试过，前者按要求改回白色，后者不符合 TypeUI「主要数字要突出」（示例 36/700），改回 500。组成色、热力色、额度色和趋势线颜色都没有动。

**表面**：页面纯白；卡片白色、一圈 `--card-border` 细线，阴影照参考图实测：顶边 1px 白色高光，四周几乎没有阴影，底下一道向下偏、约 30px 渐隐的柔和投影（`--shadow-panel`）。总览上的列表和数字行（用量组成的五项、用量趋势的三个数字、客户端分布、模型用量）照参考图直接放在卡片上，不再垫灰色小块：用量组成和趋势数字靠色块、圆点和留白分开（手机上用量组成逐行加细线）；客户端分布和模型用量是细线列表（`--line-soft`），品牌图标放在灰色小底块上（模型 32px、客户端 27px）；模型表鼠标经过时一块 14px 圆角的浅色高亮跟着滑动，高亮上下两条细线随之隐去，手机上是同样的细线列表，左右与卡片内边距对齐。其余页面卡片里的小块（设备统计、额度窗口、订阅日期、归档日期等）仍用 `--inset` 灰底和极淡的内描边；会话表的每一行仍是 14px 圆角小卡。只有浮层（菜单、对话框、提示、拖动中的菜单）有更深的 `--shadow-float`；毛玻璃（白 96%、模糊 16px）只给浮动菜单和手机底栏。圆角：菜单 30、卡片 26（手机 22）、卡片内小块 18 或 14、按钮与输入框 14、标签 7。按钮、搜索框、分段控件都是圆角矩形，不再用胶囊形。

**强调色**：唯一的强调色是参考图的群青 `--primary #2b36ff`（白底上 6.8:1），用于选中的分段、当前页面、链接和数字卡标题前的小圆点；深色主题提亮到 `#8e95ff`（卡面上 6.7:1）。灰色仍是原来不带色相的一套。

**总用量卡**：照参考图里唯一的深色小卡做成近黑底（`--lead-bg #121215`），右上角一团群青光晕，浅深主题都一样；深色主题下另加一圈群青细环，免得和深色页面混在一起。

**文字**：字号、字重、字距沿用 10-21 版。不小于 12px；页面标题 28/600，卡片标题 16/600，区块标题 18/600；关键数字字重 500、字距收紧。更新时间、趋势图日期这类小号时间改用 Geist Mono，字号不变。总用量卡的次要文字用浅群青（`--lead-ink-2`、`--lead-ink-3`），照 TypeUI「彩色卡片上的辅助文字用卡片颜色的浅色」，光晕最亮处仍不低于 4.5:1。

**动效**（时长与缓动在 `src/tokens.css`，弹簧缓动 `--ease-spring`、`--ease-spring-smooth` 是从 Feel 弹簧采样的 `linear()` 曲线）：

| 交互 | 实现 | 数值 |
| --- | --- | --- |
| 浮动菜单 | `FloatingNavigation.tsx` | 拖动顶部抓手跟手移动，松手按位置加 70ms 的速度选最近的角，弹簧（质量 1、刚度 260、阻尼 28）收进去，离窗口边 16px；方向键、Home/End 换角；鼠标拖动不画键盘焦点框 |
| 卡片避让 | `lib/feel-cards.ts`、`lib/feel-physics.ts` | 每张卡（`data-feel-card`）在原位置独立判断，靠菜单一侧让出宽度，最多让三分之一、保留 272px 可读宽度，让不开就允许被盖住；同一组弹簧；静止时不留变换和合成层 |
| 卡内回应 | 同上，`data-feel-item` | 菜单移动时，附近的横卡（最多 7px，只左右）和热力格（最多 1.8px）轻微让开并缩小约 1%，菜单停下后全部归位 |
| 卡片回弹 | `lib/elastic-cards.ts` | 拖动卡片空白处最多偏移 8px、轻微倾斜，松手弹回（刚度 330、阻尼 29）；按钮、表格滚动区和文字选择不接管，手机上纵向滑动立即交还页面滚动 |
| 按钮按下 | `motion.css`、`surface.css` | 所有按钮和分段项按下时下沉 1px，悬停只换底色，不放大、不加光晕 |
| 手机底栏与抽屉 | `FloatingNavigation.tsx`、`lib/drawer-physics.ts` | 照 Feel「02 · Magnetic drawer」：菜单是一块贴底、上方圆角的固定高度面板，最宽 520px，收起时露出 84px（抓手条加底栏），每帧只改它的上下位移、底栏的反向位移和遮罩透明度，不写会被子元素继承的变量；没有预设目标，三个停靠点各是一块磁铁（远处 1.1Hz 的弱吸引、22px 内 7Hz 的强吸引），阻尼让它滑行，两端是 8Hz 的墙、只在往里压时阻尼 0.9；手指通过 6Hz 的弹簧拖着它，速度按 0.35 旧加 0.65 新平滑，停手超过 60ms 松开不带惯性；点按抓手、点「更多」或按方向键给它一次正好滑到下一档的推力（位移乘阻尼） |
| 避让变量 | `floating-navigation.css`、`lib/feel-cards.ts` | `--feel-avoid-y`、`--feel-item-x/y/scale` 用 `@property` 注册成不继承，每帧写在卡片或记录上只重算这一个元素的样式；菜单移动的帧里不读任何布局，视口尺寸（手机上连 `innerHeight` 也会触发计算）只在尺寸变化时读，否则浏览器要当场多算一遍样式和排版 |
| 滚动出现 | `lib/scroll-reveal.ts` | 只有首屏以下的卡片先隐藏，滚到时上移 20px、去模糊出现，同批依次延后 60ms；减少动态效果时不隐藏 |
| 顶栏 | `surface.css`、`lib/feel-cards.ts` | 和 game-manage 一样横跨整个窗口：搜索贴左边、操作贴右边，离窗口边 24px（960px 以下 16px）；顶栏也是一张避让卡，只有菜单真的盖住它时，被盖的一侧才让开 |
| 模型详情 | `AppDialogs.tsx` | 居中弹窗，和其他对话框一样打开时由 0.96 放大，关闭时缩回 |
| 提示框 | 17 tooltip | 延迟 80ms，出现 150ms，退出 50ms |
| 对话框 | 06 modal | 打开 250ms 由 0.96 放大，关闭 150ms 缩回；弹窗层首次打开后常驻，关闭动画才能播完 |
| 下拉选择 | 05 menu dropdown | 打开 250ms 由 0.97 放大，关闭 150ms |
| 分段切换 | 16 tabs sliding | 统计周期、趋势范围与指标、矩阵指标、项目拆分方式、活动范围共用一个滑块，位移用 `--ease-spring`（340ms，略过头再回），宽高用 `--ease-spring-smooth`（260ms）；首次定位与尺寸变化不做动画 |
| 页面切换 | 18 texts reveal | 容器淡入 250ms、淡出 150ms；切换页面后各区块上移 8px 依次出现，间隔 40ms，最多 4 级；首次打开的页面保持静止 |
| 折叠明细 | 21 accordion | 所有原生 `<details>` 用 `::details-content` 展开收起 250ms，箭头同步转动；不支持的浏览器保持立即切换 |
| 加载占位 | 14 skeleton | 视图代码加载时显示卡片骨架，1 秒一次的脉动；内容到达后随页面区块上移出现 |
| 提示条 | 22 toast | 上移 16px、去模糊、由 0.97 放大，打开 350ms，关闭 250ms |
| 主题切换 | 圆形展开 | 新外观从菜单按钮处圆形展开 500ms |
| 用量条与环形图 | — | 首次出现时从左填充 500ms，行间隔 40ms；周期切换时宽度和环段过渡 400ms |
| 活动热力图 | beUI heat calendar | 切换日/周/月时格子沿对角线依次弹出，每格延后 18ms；指针悬停的格子放大 1.14 倍 |
| 导航图标 | lucide-animated | 悬停、聚焦、按下和选中变化时播放 380ms 的短动作 |
| 密钥被拒绝 | 12 error shake | 用户提交的密钥被服务端拒绝（401/403）时，输入框 280ms 左右抖动并标为无效；网络错误、自动登录失败和会话过期只显示文字 |

只在用户操作或数据状态变化时触发。同步状态点在每次拿到新快照时闪一圈；数值没变时，数字和用量条不会重播动画。示例数据每次点「刷新数据」会给当天加一点用量，用来检查数字滚动和用量条过渡。减少动画设置下，菜单直接到位、卡片回弹和滚动出现关闭，页面区块、骨架脉动和抖动全部关闭，其余动效时长和延迟压到接近 0。


## 视觉系统（2026-10 改版）

方向是「数字在前，界面退后」：每天打开看一眼用量的人，要的是今天用了多少、花了多少、缓存省了多少，界面不该抢这些数字的位置。

- **令牌**：颜色、字阶、圆角、阴影都在 `src/tokens.css`，浅深两套；Beautiful UI 基础样式先导入，令牌后导入覆盖。文字对比度成对检查：正文与辅助文字在页面底色和卡面上都不低于 4.5:1。
- **字体**：Geist 可变字体（OFL，拉丁字符 29 kB），中文回落苹方 / 微软雅黑；全页启用等宽数位，表格和卡片里的数字上下对齐。字阶 12 / 13 / 14 / 16 / 18 / 28，总览首个数字最大 44px，界面里没有小于 12px 的文字。标题和强调用 600，按钮、标签和数字用 500，正文用 400（2026-10-18 起与 game-manage 一致；此前只用 400 与 500）。
- **表面**：见上文「界面与动效」。白色页面、白卡片加一圈细线和柔和投影，总览的列表直接放在卡片上，其余卡片里只有一层灰底小块；只有菜单、对话框、提示这些浮起来的东西投更深的阴影。按钮、搜索框和分段控件是 14px 圆角矩形，图标线宽 1.75；矩阵里未上报的组合只写「—」，不画框。灰色不带色相，深色主题同理。
- **组成色谱**：用回面板原版的五色，浅深主题同值：缓存读取 `#25a878`、非缓存输入 `#3d9aff`、输出 `#f09a2f`、缓存写入 `#b393c5`、未分类 `#b4becf`，唯一来源是 `src/palette.ts`。较浅的几色在浅色卡面上低于 3:1，所以凡是用它们的图都在旁边写出数值和占比。这五色只表示用量组成，品牌标记、登录页、总览的通栏色谱和模型表的细条都是同一条色谱。
- **图表配色（原版）**：趋势线词元蓝 `#3d9aff`、费用橙 `#f09a2f`，标题前的圆点同色，缓存占比用缓存读取绿（`TREND_COLOR`）；活动日历用原版绿色阶、客户端 × 模型矩阵用原版青绿色阶（两种度量相同），浅深各一套，令牌是 `--activity-1…4`、`--matrix-1…4`，每级自带文字色；额度进度条按卡片轮换三色 `--quota-1…3`，用到 75% 转琥珀、90% 转红；项目用量的分段沿用这三色（`--share-1…3`），其余模型或客户端合为一段由文字灰调出的中性灰 `--share-rest`（不借组成色谱的「未分类」灰），没有模型或客户端明细的部分用斜线；摘要条图标保留原版三色。
- **图表形状（参照 uiarc.dev）**：模型详情的组成图是 208px、24px 厚的圆环，扇区带 4px 圆角、段间留 3px 缝（几何取自 Arc UI 的 donut chart，MIT，见 `src/lib/donut-sector.ts`），缓存占比放在圆心；图例逐行写名称、次要色的数值、加粗的占比。条形照 Arc UI 的 usage meter：胶囊形、段间 2px 缝露出卡片底色，客户端条用一段浅灰表示其余客户端；额度条 10px。趋势折线带渐变面积，右侧留 56px 写刻度（8000万、$90 这类短写法）。
- **总览**：顶部是四张数字卡（总用量最大，是唯一的深色卡；费用、缓存占比、在线设备并列，标题前各有一个群青小圆点）和一张通栏组成卡（色谱与五项数值）。环形图只留在模型详情里。
- **热度格**：零用量是空心描边格，未上报是斜线格，三者不靠深浅区分；图例写「颜色越浓」（深色主题下高值更亮），矩阵在费用视图里写「费用越高」。
- **活动一览的「年」**：日、周、月之外的第四个视图，只在服务器提供全历史日历（`/api/v1/tm/history/calendar`）时出现。一年画成十二个小月历，三列四行，周一在左，和月视图同一种格子、同一套绿色阶，格子之间 2px；上方一行是年份和前后两个翻年按钮，能翻到有记录的第一年为止。方向键在全年里按天、按周移动，会从一个月走进下一个月。下面三个数字是这一年的合计、活跃天数和单日最高，再往下是全部历史的活跃天数、连续天数、单日最高、活跃时长和最常用模型，用的是覆盖详情那种灰底小块。其中两项的范围不跟日历走：最常用模型内核只按最近 370 天算，日历完整时标签写「近 12 个月最常用模型」；活跃时长始终是累计，日历不完整时标签写「累计活跃时长」。有设备没报完整日历时范围写「最近 12 个月」，更早的日期画成斜线格，并点出是哪几台设备、怎么补全。「没有记录的一天」在两处含义不同，是有意的：日、周、月视图的数据来自面板自己的采样，缺一天表示那天没采到，画成斜线格；年视图的数据来自各设备的历史记录，历史只列有用量的日期，所以范围以内缺的一天就是没有用量，画成空心格。全年 365 个格子不参与浮动菜单经过时的逐格避让（那是按几十个格子设计的），整张卡片照常避让。
- **配额卡片的产品名**：同一个账户下有两种以上产品时（如 OpenCode 的 Go 与 Zen），窗口名称前写「产品名 · 」；只有一种时不写，产品名只出现在悬停详情里。官方只给产品标识，名称对照表在 `src/vendors.ts`。
- **去掉的装饰**：标题旁渐变飘带、侧栏推广卡、个人空间占位、各面板标题右侧的装饰图标、口号式标题与页脚标语。

色彩依据仍是 Stripe 关于可访问配色的文章：可预测的对比度、清晰的色相差异、相近的视觉重量。

## 官方来源

- Beautiful UI 目录：https://www.beautifului.dev/
- Beautiful UI Insight Cards：https://github.com/slev12397/beautiful-ui/blob/main/components/primitives/InsightCards.tsx
- Beautiful UI LoadingState：https://github.com/slev12397/beautiful-ui/blob/main/components/primitives/LoadingState.tsx
- Beautiful UI StreamingText：https://github.com/slev12397/beautiful-ui/blob/main/components/primitives/StreamingText.tsx
- Liveline：https://www.npmjs.com/package/liveline
- Beautiful UI SearchList：https://github.com/slev12397/beautiful-ui/blob/main/components/primitives/SearchList.tsx
- Beautiful UI 基础样式：https://github.com/slev12397/beautiful-ui/blob/main/app/globals.css
- beUI 目录：https://beui.dev/
- beUI 组件注册表：https://beui.dev/r/registry.json
- beUI Tabs：https://beui.dev/r/tabs.json
- beUI NumberTicker：https://beui.dev/r/number-ticker.json
- beUI StatefulButton：https://beui.dev/r/button-stateful.json
- Rare UI 通知铃：https://www.rareui.com/components/notificationbell
- Rare UI 源码：https://github.com/swamimalode07/rare-ui/blob/main/components/ui/notification-bell.tsx
- Transitions.dev：https://transitions.dev/
- Transitions.dev 官方动作令牌：https://github.com/Jakubantalik/transitions.dev/blob/main/skills/transitions-dev/_root.css
- Transitions.dev 提示框：https://github.com/Jakubantalik/transitions.dev/blob/main/skills/transitions-dev/17-tooltip.md
- shadcn/ui 对话框：https://ui.shadcn.com/docs/components/base/dialog
- shadcn/ui 标签页：https://ui.shadcn.com/docs/components/base/tabs
- Stripe 色彩系统：https://stripe.com/blog/accessible-color-systems
- TypeUI UI Foundations：https://www.typeui.sh/ui-foundations/configurator

## 许可

Beautiful UI、beUI、Rare UI 与 shadcn/ui 的官方 MIT 许可证保留在各自目录。Transitions.dev 官方使用条款说明可把所获免费或 Pro 动效用于个人与商业产品、允许修改，但不可重新打包分发整个动效库或其大部分；本项目只选取必要的免费动效。其条款原文来自官方 GitHub 的 `terms.html` 并保留于 `transitions/terms.html`。Rare UI 于 2026-09-22 把上游许可改为 MIT 加 Commons Clause 与署名要求（需在用户能看到的位置链接 rareui.com）；本目录的通知铃是此前按 MIT 许可复制的，以后再从上游取用组件时需按新条款署名。来源参考目录不代表所有源文件都进入预览应用。

原版品牌图标来自相邻 Cloud-Monitor 项目，原始 SVG 与 NOTICE 均保留于 `public/client-logos/`；界面以单色遮罩呈现。Liveline 的许可见 `node_modules/liveline/LICENSE`。
