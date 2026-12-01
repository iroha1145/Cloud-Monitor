import { Fragment, useMemo, useState, type ReactNode } from "react";
import {
  Activity,
  ArrowDownToLine,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  CreditCard,
  Database,
  Laptop,
  Monitor,
  Search,
  Server,
  Wifi,
  X,
} from "lucide-react";
import {
  type DashboardData,
  type Device,
  type Quota,
  type Session,
  type Subscription,
} from "./data";
import { clientName, providerName, quotaProductName } from "./vendors";
import "./secondary.css";
import { BrandIcon } from "./BrandIcon";
import { MetricTooltip } from "./MetricTooltip";
import { ActivityPanel } from "./ActivityPanel";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./components/ui/select";
import { compact } from "./lib/format";
import { DAY_MS, dayKeyZoned, formatZoned } from "./lib/datetime";
import { downloadCsv, rowsToCsv } from "./lib/csv";
import { formatMoney as money, usd } from "./money";
import { quotaAmount, quotaBalance, quotaBoundaryLabel, quotaHeadline, quotaPercent } from "./quota-presentation";
import { sessionActivity } from "./session-presentation";
import { SessionDetails } from "./SessionUsage";
import { useActivityReference } from "./lib/hooks/use-activity-reference";
// Last import: mobile overrides must win ties within this async chunk.
import "./secondary-mobile.css";

export interface SecondaryProps {
  data: DashboardData;
}

/** Third-party quota adapters reported by the service, in reader-facing words. */
const ADAPTER_NAMES: Record<string, string> = {
  "newapi-account": "New API 账户",
  "newapi-token": "New API 密钥",
  sub2api: "Sub2API",
  custom: "自定义接口",
};

const fullNumber = (value: number) =>
  new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 }).format(value);
const DAY = DAY_MS;

function dateLabel(
  value: string | null,
  timeZone: string,
  withTime = false,
): string {
  if (!value) return "未提供";
  const parsed = new Date(value.length === 10 ? `${value}T12:00:00Z` : value);
  if (!Number.isFinite(parsed.getTime())) return "未提供";
  const fallback = () =>
    parsed
      .toISOString()
      .slice(0, withTime ? 16 : 10)
      .replace("T", " ");
  return (
    formatZoned(parsed, value.length === 10 ? "UTC" : timeZone, {
      month: "2-digit",
      day: "2-digit",
      ...(withTime
        ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" as const }
        : {}),
    }) ?? fallback()
  );
}

function detailDateTime(
  value: string | null | undefined,
  timeZone: string,
): string {
  if (!value || !Number.isFinite(Date.parse(value))) return "未提供";
  return (
    formatZoned(new Date(value), timeZone, {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }) ?? value
  );
}

function dateKey(value: string | null, timeZone: string): string | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) return null;
  return dayKeyZoned(parsed, timeZone) ?? parsed.toISOString().slice(0, 10);
}

function relativeTime(value: string | null, reference: string): string {
  if (!value) return "尚未同步";
  const seconds =
    (new Date(reference).getTime() - new Date(value).getTime()) / 1000;
  if (!Number.isFinite(seconds)) return "同步时间未知";
  if (seconds < -60) return "同步时间晚于页面数据";
  if (seconds < 60) return "刚刚同步";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} 分钟前同步`;
  if (seconds < DAY / 1000) return `${Math.floor(seconds / 3600)} 小时前同步`;
  return `${Math.floor(seconds / (DAY / 1000))} 天前同步`;
}

function EmptyState({
  icon,
  title,
  text,
  children,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <div className="sv-empty">
      <div className="sv-empty-icon" aria-hidden="true">
        {icon}
      </div>
      <h3>{title}</h3>
      <p>{text}</p>
      {children}
    </div>
  );
}

function SummaryItem({
  icon,
  label,
  value,
  unit,
  foot,
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  unit?: string;
  foot: string;
}) {
  return (
    <div className="sv-summary-item" data-feel-card>
      <div className="sv-summary-label">
        <span aria-hidden="true">{icon}</span>
        {label}
      </div>
      <div className="sv-summary-value">
        {value}
        {unit && <small>{unit}</small>}
      </div>
      <div className="sv-summary-foot">{foot}</div>
    </div>
  );
}

function syncInterval(value?: number | null): string {
  if (!value || value < 0) return "";
  if (value % 3_600_000 === 0) return `每 ${value / 3_600_000} 小时`;
  if (value >= 60_000) return `每 ${fullNumber(value / 60_000)} 分钟`;
  return value >= 1000
    ? `每 ${Math.round(value / 1000)} 秒`
    : `每 ${value} 毫秒`;
}

const CLIENT_HEALTH_STATE_LABELS: Record<string, string> = {
  active: "活跃",
  direct: "直读",
  detected: "已检测到",
  healthy: "正常",
  operational: "正常",
  ok: "正常",
  ready: "正常",
  normal: "正常",
  waiting: "等待用量",
  idle: "闲置",
  pending: "同步中",
  attention: "同步需关注",
  warning: "警告",
  stale: "数据已过期",
  degraded: "部分异常",
  partial: "部分可用",
  "no-data": "暂无数据",
  unavailable: "未检测到数据源",
  missing: "未检测到数据源",
  error: "读取异常",
  failed: "同步失败",
  unhealthy: "状态异常",
  critical: "严重异常",
  "not-running": "未运行",
  stopped: "已停止",
  crashed: "异常退出",
  unknown: "状态未知",
};

function DeviceCard({
  device,
  total,
  data,
}: { device: Device; total: number } & SecondaryProps) {
  const [expanded, setExpanded] = useState(false);
  // A device without a lifetime total has no lifetime cost either; the zero
  // the hub fills in is not a measured free total.
  const lifetimeCost = device.allTimeUnknown && !device.periods.allTime.costUsd
    ? null : device.periods.allTime.costUsd;
  const Icon = /linux|ubuntu|debian|server/i.test(device.platform)
    ? Server
    : /mac/i.test(device.platform)
      ? Laptop
      : Monitor;
  const status = { online: "在线", delayed: "同步延迟", offline: "离线" }[
    device.status
  ];
  const share =
    total > 0
      ? Math.min(100, (device.periods.today.totalTokens / total) * 100)
      : 0;
  const healthNames = new Set(
    (device.clientHealth || []).flatMap((client) => [
      client.name.toLowerCase(),
      clientName(client.name).toLowerCase(),
    ]),
  );
  return (
    <article className="sv-card sv-device-card" data-feel-card>
      <div className="sv-device-main">
        <div className="sv-device-statusline">
          <span
            className={`sv-status sv-status-${device.status === "delayed" ? "stale" : device.status}`}
          >
            {status}
          </span>
          <MetricTooltip
            title={`${device.name} · 最近同步`}
            rows={[
              {
                label: "同步时间",
                value: detailDateTime(device.lastSeen, data.timeZone),
              },
              { label: "设备状态", value: status },
            ]}
          >
            <span className="sv-inline-detail">
              <Clock3 size={12} aria-hidden="true" />
              {relativeTime(device.lastSeen, data.generatedAt)}
            </span>
          </MetricTooltip>
        </div>
        <div className="sv-device-heading">
          <div className="sv-device-icon" aria-hidden="true">
            <Icon />
          </div>
          <div>
            <h3>{device.name}</h3>
            <p>
              {[device.platform, device.osVersion].filter(Boolean).join(" ")}
              <MetricTooltip
                title="设备标识"
                rows={[
                  { label: "设备", value: device.name },
                  { label: "完整标识", value: device.id },
                ]}
              >
                <span className="sv-device-id sv-inline-detail">
                  {device.id}
                </span>
              </MetricTooltip>
            </p>
          </div>
        </div>
        <div className="sv-device-meta">
          <span>
            同步程序 {/^v?\d/.test(device.version) ? `v${device.version.replace(/^v/, "")}` : device.version || "未知版本"}
            {device.runtime
              ? ` · ${({ desktop: "桌面程序", widget: "桌面小组件", service: "后台服务", daemon: "后台进程", cli: "命令行" } as Record<string, string>)[device.runtime] || device.runtime}`
              : ""}
          </span>
          {syncInterval(device.syncIntervalMs) && (
            <span>同步 {syncInterval(device.syncIntervalMs)}</span>
          )}
          {device.timeZone && <span>{device.timeZone}</span>}
          {device.projectsEnabled !== undefined &&
            device.projectsEnabled !== null && (
              <span>
                项目统计{device.projectsEnabled ? "已开启" : "已关闭"}
              </span>
            )}
          {device.historyAvailable !== undefined &&
            device.historyAvailable !== null && (
              <span>
                {device.historyAvailable ? "包含历史数据" : "暂无历史数据"}
              </span>
            )}
        </div>
        <div className="sv-device-tools" aria-label="客户端与运行状态">
          {(device.clientHealth || []).map((client) => (
            <MetricTooltip
              key={client.name}
              title={`${device.name} · ${clientName(client.name)}`}
              rows={[
                {
                  label: "客户端版本",
                  value: client.version
                    ? `v${client.version.replace(/^v/, "")}`
                    : "未提供",
                },
                {
                  label: "运行状态",
                  value:
                    CLIENT_HEALTH_STATE_LABELS[
                      client.state.trim().toLowerCase()
                    ] ||
                    client.state ||
                    "状态未知",
                },
                {
                  label: "检测时间",
                  value: detailDateTime(client.observedAt, data.timeZone),
                },
                {
                  label: "最近同步",
                  value: detailDateTime(device.lastSeen, data.timeZone),
                },
              ]}
            >
              <span className="sv-client-health sv-detail-trigger" data-feel-item="row">
                <BrandIcon name={client.name} size={22} />
                <span>
                  {clientName(client.name)}
                  {client.version && (
                    <small>v{client.version.replace(/^v/, "")}</small>
                  )}
                </span>
                <em className={`sv-health-${client.level}`}>
                  {
                    {
                      ok: "正常",
                      warning: "警告",
                      error: "异常",
                      unknown: "未知",
                    }[client.level]
                  }
                </em>
              </span>
            </MetricTooltip>
          ))}
          {device.clients
            .filter(
              (client) =>
                !healthNames.has(client.toLowerCase()) &&
                !healthNames.has(clientName(client).toLowerCase()),
            )
            .map((client) => (
              <span className="sv-client-health" key={client} data-feel-item="row">
                <BrandIcon name={client} size={22} />
                {clientName(client)}
              </span>
            ))}
          {!device.clients.length && !device.clientHealth?.length && (
            <span className="sv-muted">未提供客户端信息</span>
          )}
        </div>
        {(device.clientStatus ||
          (/win/i.test(device.platform) && device.wslStatus)) && (
          <div className="sv-diagnostic-lines">
            {device.clientStatus && <p>{device.clientStatus}</p>}
            {/win/i.test(device.platform) && device.wslStatus && (
              <p>WSL · {device.wslStatus}</p>
            )}
          </div>
        )}
        <div className="sv-device-metrics">
          {(
            [
              ["today", "今日用量"],
              ["month", "本月用量"],
              ["allTime", "累计用量"],
            ] as const
          ).map(([key, label]) => (
            <MetricTooltip
              key={key}
              title={`${device.name} · ${label}`}
              rows={[
                {
                  label: "完整用量",
                  value: key === "allTime" && device.allTimeUnknown
                    ? "未提供"
                    : `${fullNumber(device.periods[key].totalTokens)} 词元`,
                },
                { label: "估算费用", value: usd(device.periods[key].costUsd) },
                {
                  label: "最近同步",
                  value: detailDateTime(device.lastSeen, data.timeZone),
                },
                { label: "设备时区", value: device.timeZone || "未提供" },
              ]}
            >
              <div className="sv-device-stat sv-detail-trigger" data-feel-item="row">
                <span className="sv-metric-label">{label}</span>
                <span className="sv-metric-value">
                  {key === "allTime" && device.allTimeUnknown
                    ? "未提供"
                    : compact(device.periods[key].totalTokens)}
                </span>
              </div>
            </MetricTooltip>
          ))}
          <MetricTooltip
            title={`${device.name} · 估算费用`}
            rows={[
              { label: "今日费用", value: usd(device.periods.today.costUsd) },
              { label: "本月费用", value: usd(device.periods.month.costUsd) },
              { label: "累计费用", value: usd(lifetimeCost) },
            ]}
          >
            <div className="sv-device-stat sv-detail-trigger" data-feel-item="row">
              <span className="sv-metric-label">累计费用</span>
              <span className="sv-metric-value">
                {usd(lifetimeCost)}
              </span>
            </div>
          </MetricTooltip>
        </div>
      </div>
      <div className="sv-device-footer">
        <p>
          今日费用 <strong>{usd(device.periods.today.costUsd)}</strong>
          <span>·</span>本月{" "}
          <strong>{usd(device.periods.month.costUsd)}</strong>
        </p>
        <button
          type="button"
          className="sv-device-toggle"
          aria-expanded={expanded}
          aria-controls={`device-detail-${device.id}`}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "收起详情" : "设备详情"}
          <ChevronDown aria-hidden="true" />
        </button>
      </div>
      {expanded && (
        <div className="sv-device-detail" id={`device-detail-${device.id}`}>
          <dl className="sv-detail-grid">
            <div data-feel-item="row">
              <dt>设备标识</dt>
              <dd>{device.id}</dd>
            </div>
            <div data-feel-item="row">
              <dt>最近同步</dt>
              <dd>{dateLabel(device.lastSeen, data.timeZone, true)}</dd>
            </div>
            <div data-feel-item="row">
              <dt>今日用量占比</dt>
              <dd>{share.toFixed(1)}%</dd>
            </div>
            <div data-feel-item="row">
              <dt>本月完整用量</dt>
              <dd>{fullNumber(device.periods.month.totalTokens)} 词元</dd>
            </div>
          </dl>
        </div>
      )}
    </article>
  );
}

export function DevicesView({ data }: SecondaryProps) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const total = data.devices.reduce(
    (sum, device) => sum + device.periods.today.totalTokens,
    0,
  );
  const online = data.devices.filter(
    (device) => device.status === "online",
  ).length;
  const filtered = data.devices.filter(
    (device) =>
      (status === "all" || device.status === status) &&
      [
        device.name,
        device.platform,
        ...device.clients,
        ...device.clients.map(clientName),
      ].some((value) =>
        value.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
      ),
  );
  return (
    <div className="sv-page sv-dense-page">
      <section className="sv-summary" aria-label="设备概况" data-feel-group>
        <SummaryItem
          icon={<Monitor />}
          label="已连接设备"
          value={data.devices.length}
          unit="台"
          foot="已接入同步的设备"
        />
        <SummaryItem
          icon={<Wifi />}
          label="当前在线"
          value={online}
          unit="台"
          foot={`${data.devices.length - online} 台离线或同步延迟`}
        />
        <SummaryItem
          icon={<Activity />}
          label="今日设备用量"
          value={compact(total)}
          foot="所有设备合计"
        />
      </section>
      <div className="sv-toolbar" data-feel-card>
        <label className="sv-search">
          <Search aria-hidden="true" />
          <input
            type="search"
            aria-label="搜索设备"
            placeholder="搜索设备、系统或客户端…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <div className="sv-toolbar-actions">
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger aria-label="筛选设备状态">
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              <SelectItem value="all">所有状态</SelectItem>
              <SelectItem value="online">在线</SelectItem>
              <SelectItem value="delayed">同步延迟</SelectItem>
              <SelectItem value="offline">离线</SelectItem>
            </SelectContent>
          </Select>
          <span className="sv-result-count" aria-live="polite">
            {filtered.length} 台设备
          </span>
        </div>
      </div>
      {filtered.length > 0 ? (
        <div className="sv-device-grid" data-feel-group>
          {filtered.map((device) => (
            <DeviceCard
              key={device.id}
              device={device}
              total={total}
              data={data}
            />
          ))}
        </div>
      ) : (
        <div className="sv-card" data-feel-card>
          <EmptyState
            icon={<Monitor />}
            title={data.devices.length ? "没有匹配的设备" : "暂无接入设备"}
            text={
              data.devices.length
                ? "请尝试其他关键词或状态筛选。"
                : "设备开启同步后，会在这里显示连接状态与用量。"
            }
          >
            {data.devices.length > 0 && (
              <button
                className="sv-button"
                type="button"
                onClick={() => {
                  setQuery("");
                  setStatus("all");
                }}
              >
                清除筛选
              </button>
            )}
          </EmptyState>
        </div>
      )}
    </div>
  );
}

function quotaGroupStatus(group: Quota[]) {
  if (group.some((quota) => quota.stale))
    return { label: "数据已过期", className: "sv-status-warning" };
  if (group.some((quota) => quota.actionRequired))
    return { label: "需要处理", className: "sv-status-warning" };
  const statusLabel: Record<string, string> = {
    unauthorized: "授权失效",
    error: "读取失败",
    rateLimited: "已达速率限制",
    sourceRateLimited: "查询被限流",
    unavailable: "暂不可用",
  };
  const unavailable = group.find(
    (quota) =>
      quota.sourceStatus &&
      quota.sourceStatus !== "ok" &&
      quota.sourceStatus !== "disabled" &&
      quota.sourceStatus !== "notConfigured",
  );
  if (unavailable)
    return {
      label: statusLabel[unavailable.sourceStatus || ""] || "等待同步",
      className: "sv-status-warning",
    };
  if (
    group.every(
      (quota) =>
        quotaPercent(quota) === null &&
        quota.balanceUsd === null &&
        quota.balance == null &&
        quota.remaining === null &&
        quota.used === null,
    )
  )
    return { label: "待更新", className: "" };
  if (
    group.some(
      (quota) => (quotaPercent(quota) ?? -1) >= 75 || quota.remaining === 0,
    )
  )
    return { label: "额度预警", className: "sv-status-warning" };
  return {
    label: group.some((quota) => quotaPercent(quota) !== null)
      ? "额度充足"
      : "已同步",
    className: "sv-status-active",
  };
}

const grantWindowNames: Record<string, string> = {
  five_hour: "5 小时窗口",
  seven_day: "7 天窗口",
  seven_day_overage_included: "Fable 周额度",
  seven_day_opus: "Opus 周额度",
  seven_day_sonnet: "Sonnet 周额度",
  seven_day_oauth_apps: "已授权应用周额度",
  seven_day_cowork: "Cowork 周额度",
};

function QuotaAccountDetails({ quota, data }: { quota: Quota; data: DashboardData }) {
  const reset = quota.resetCredits;
  const usage = quota.usageSummary;
  const balance = quota.balanceDetails;
  const action = quota.actionRequired === "accountVerification"
    ? `需要在 ${providerName(quota.provider)} 中完成账户验证。`
    : quota.actionRequired === "appSessionEncrypted"
      ? "应用会话已加密，请在原应用中检查登录状态。"
      : quota.actionRequired ? "需要在原服务中处理账户状态。" : "";
  const usageRows: [string, string][] = [];
  if (usage?.period) {
    const periodNames: Record<string, string> = { today: "今日", week: "本周", month: "本月", allTime: "累计" };
    usageRows.push(["统计周期", periodNames[usage.period] || usage.period]);
  }
  const addCount = (label: string, value: number | null | undefined) => {
    if (value !== null && value !== undefined) usageRows.push([label, fullNumber(value)]);
  };
  const summaryMoney = (amount: number) => quota.balanceCurrency
    ? quotaBalance(amount, { balanceCurrency: quota.balanceCurrency })
    : `${fullNumber(amount)}（单位未提供）`;
  if (quota.adapterId)
    usageRows.push(["接口来源", ADAPTER_NAMES[quota.adapterId] ?? quota.adapterId]);
  addCount("请求次数", usage?.requests ?? balance?.requestCount);
  addCount("今日词元", usage?.todayTokens);
  addCount("本周词元", usage?.weekTokens);
  addCount("累计词元", usage?.totalTokens);
  addCount("输入词元", usage?.inputTokens);
  addCount("输出词元", usage?.outputTokens);
  addCount("缓存读取", usage?.cacheReadTokens);
  addCount("缓存写入", usage?.cacheCreationTokens);
  if (usage?.averageDurationMs != null)
    usageRows.push(["平均响应", `${fullNumber(usage.averageDurationMs)} 毫秒`]);
  if (usage?.standardCost != null)
    usageRows.push(["标准估算费用", summaryMoney(usage.standardCost)]);
  if (usage?.actualCost != null)
    usageRows.push(["实际费用", summaryMoney(usage.actualCost)]);
  if (balance?.monthSpend != null)
    usageRows.push(["本月支出", summaryMoney(balance.monthSpend)]);
  if (balance?.allTimeSpend != null)
    usageRows.push(["累计支出", summaryMoney(balance.allTimeSpend)]);
  // Tool fees are shown beside the spend totals, never added into them.
  if (balance?.searchSpend != null)
    usageRows.push(["联网搜索费用", summaryMoney(balance.searchSpend)]);
  if (balance?.fetchSpend != null)
    usageRows.push(["网页抓取费用", summaryMoney(balance.fetchSpend)]);
  if (balance?.quotaGroup) usageRows.push(["额度组", balance.quotaGroup]);
  if (balance?.expiresAt)
    usageRows.push(["账户额度到期", detailDateTime(balance.expiresAt, data.timeZone)]);
  const tranches = quota.balanceTranches || [];
  if (!action && !reset && !usageRows.length && !tranches.length) return null;
  return (
    <div className="sv-quota-extras">
      {action && <p className="sv-quota-action">{action}</p>}
      {reset && (
        <div className="sv-quota-reset">
          <strong>可用重置次数：{reset.availableCount === null ? "未提供" : fullNumber(reset.availableCount)}</strong>
          {reset.nextExpiresAt && <span>最近到期：{dateLabel(reset.nextExpiresAt, data.timeZone, true)}</span>}
          {(reset.grants.length > 0 || reset.expirations.length > 1) && (
            <details>
              <summary>查看重置额度明细</summary>
              {reset.grants.map((grant, index) => (
                <div className="sv-quota-grant" key={index} data-feel-item="row">
                  <strong>{grant.label || `额度 ${index + 1}`}</strong>
                  <span>{grant.resetsLeft === null ? "剩余次数未提供" : `剩余 ${fullNumber(grant.resetsLeft)} 次`}
                    {grant.resetsTotal !== null ? ` / 共 ${fullNumber(grant.resetsTotal)} 次` : ""}</span>
                  {grant.endsAt && <span>到期：{detailDateTime(grant.endsAt, data.timeZone)}</span>}
                  {grant.clears.length > 0 && <span>可重置：{grant.clears.map((id) => grantWindowNames[id] || id.replaceAll("_", " ")).join("、")}</span>}
                  {grant.paused === true && <span>当前暂停使用</span>}
                  {grant.useRequiresLimit === true && <span>达到额度上限后可用</span>}
                  {grant.usableNow === false && grant.paused !== true && <span>当前不可使用</span>}
                </div>
              ))}
              {reset.grants.length === 0 && reset.expirations.map((date, index) => (
                <div className="sv-quota-grant" key={date} data-feel-item="row">第 {index + 1} 次到期：{detailDateTime(date, data.timeZone)}</div>
              ))}
            </details>
          )}
        </div>
      )}
      {tranches.length > 0 && (
        <details>
          <summary>查看预付额度明细（{tranches.length} 笔）</summary>
          {tranches.map((grant, index) => (
            <div className="sv-quota-grant" key={index} data-feel-item="row">
              {quotaBalance(grant.amount, { balanceCurrency: grant.currency })} · {grant.expiresAt ? `到期 ${detailDateTime(grant.expiresAt, data.timeZone)}` : "到期时间未提供"}
            </div>
          ))}
        </details>
      )}
      {usageRows.length > 0 && (
        <details>
          <summary>{quota.provider === "thirdparty" ? "第三方接口使用摘要" : "服务使用摘要"}</summary>
          <dl className="sv-quota-summary">
            {usageRows.map(([label, value]) => <div key={label} data-feel-item="row"><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
        </details>
      )}
    </div>
  );
}

function QuotaWindow({ quota, data, showProduct = false }: { quota: Quota; data: DashboardData; showProduct?: boolean }) {
  const percent = quotaPercent(quota);
  const product = quota.productId ? quotaProductName(quota.provider, quota.productId) : "";
  const color =
    percent !== null && percent >= 90
      ? "sv-progress-danger"
      : percent !== null && percent >= 75
        ? "sv-progress-warning"
        : "";
  const expired =
    quota.resetsAt !== null &&
    new Date(quota.resetsAt).getTime() < new Date(data.generatedAt).getTime();
  const isBalance = quota.metric === "balance";
  const headline = quotaHeadline(quota);
  const boundary = quotaBoundaryLabel(quota.boundaryKind);
  const detailRows: { label: string; value: string }[] = [
    { label: "服务", value: providerName(quota.provider) },
    { label: "账户", value: quota.account || "未提供" },
  ];
  if (product) detailRows.push({ label: "产品", value: product });
  if (percent !== null)
    detailRows.push(
      { label: "已用比例", value: `${fullNumber(percent)}%` },
      { label: "剩余比例", value: `${fullNumber(100 - percent)}%` },
    );
  if (quota.used !== null)
    detailRows.push({
      label: "已用额度",
      value: quotaAmount(quota.used, quota),
    });
  if (quota.remaining !== null)
    detailRows.push({
      label: "剩余额度",
      value: quotaAmount(quota.remaining, quota),
    });
  if (quota.limit !== null)
    detailRows.push({
      label: "额度上限",
      value: quotaAmount(quota.limit, quota),
    });
  if (quota.balanceUsd !== null || quota.balance != null)
    detailRows.push({
      label: "账户余额",
      value:
        quota.balanceUsd !== null
          ? usd(quota.balanceUsd)
          : quotaBalance(quota.balance!, quota),
    });
  if (
    percent === null &&
    quota.used === null &&
    quota.remaining === null &&
    !isBalance
  )
    detailRows.push({ label: "使用情况", value: "未提供" });
  detailRows.push(
    { label: quota.resetsAt ? `${boundary}时间` : "期限", value: detailDateTime(quota.resetsAt, data.timeZone) },
    { label: "来源设备", value: quota.sourceDevice || "未提供" },
    {
      label: "同步状态",
      value: quota.stale
        ? "数据已过期"
        : (
            {
              ok: "已同步",
              unauthorized: "授权失效",
              error: "读取失败",
              rateLimited: "已达速率限制",
              sourceRateLimited: "查询被限流",
              unavailable: "暂不可用",
              disabled: "已禁用",
              notConfigured: "未配置",
              unknown: "状态未知",
            } as Record<string, string>
          )[quota.sourceStatus || "unknown"] ||
          quota.sourceStatus ||
          "状态未知",
    },
    {
      label: "数据时间",
      value: detailDateTime(data.generatedAt, data.timeZone),
    },
  );
  const detailNote = expired ? `${boundary}时间已过，等待更新。` : undefined;
  return (
    <MetricTooltip
      title={`${quota.plan || quota.name} · ${quota.label}`}
      rows={detailRows}
      note={detailNote}
    >
      <div className="sv-quota-window sv-detail-trigger" data-feel-item="row">
        <div className="sv-progress-label">
          <span>{showProduct && product ? `${product} · ` : ""}{quota.label}</span>
          <strong className="sv-quota-value">
            {headline.value}
            {headline.label && <small>{headline.label}</small>}
          </strong>
        </div>
        {!isBalance && quota.showMeter !== false && percent !== null && (
          <div
            className={`sv-progress ${color}`}
            role="progressbar"
            aria-label={`${quota.label}已用额度`}
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <span style={{ width: `${percent}%` }} />
          </div>
        )}
        <div className="sv-quota-window-foot">
          <span>
            {isBalance
              ? quota.balanceCurrency?.toUpperCase() === "CREDITS" ? "账户点数" : "账户余额"
              : quota.limit !== null && quota.metric !== "percentage" && quota.metric !== "credits" && quota.metric !== "spend"
                ? `上限 ${quotaAmount(quota.limit, quota)}`
                : (quota.metric === "credits" || quota.metric === "spend") && quota.limit !== null
                  ? `上限 ${quotaAmount(quota.limit, quota)}${percent !== null ? ` · 已用 ${fullNumber(percent)}%` : ""}`
                  : percent !== null
                    ? `剩余 ${fullNumber(100 - percent)}%`
                    : quota.used !== null
                      ? "已记录使用金额"
                      : quota.remaining !== null
                        ? "已记录剩余额度"
                        : "用量未提供"}
            {quota.used !== null && !isBalance && quota.metric === "percentage" && (
              <> · 已用 {quotaAmount(quota.used, quota)}</>
            )}
          </span>
          <span>
            {quota.resetsAt
              ? `${expired ? `${boundary}时间已过，等待同步` : `${boundary}于`} ${dateLabel(quota.resetsAt, data.timeZone, true)}`
              : quota.resetDescription || (quota.metric === "credits" ? "期限未提供" : `${boundary}时间未提供`)}
          </span>
        </div>
        {quota.detail && (quota.provider === "kimi" || (quota.showMeter === false && headline.value === "未提供")) && (
          <p className="sv-quota-detail">{quota.detail}</p>
        )}
      </div>
    </MetricTooltip>
  );
}

function subscriptionInterval(subscription: Subscription) {
  if (subscription.kind === "topup") return "一次性";
  const label =
    (
      {
        day: "天",
        daily: "天",
        week: "周",
        weekly: "周",
        month: "月",
        monthly: "月",
        year: "年",
        yearly: "年",
        annual: "年",
      } as Record<string, string>
    )[subscription.interval] ||
    subscription.interval ||
    "周期";
  return subscription.intervalCount > 1
    ? `${subscription.intervalCount} ${label}`
    : label;
}

function fullDate(value?: string | null): string {
  return value &&
    /^\d{4}-\d{2}-\d{2}/.test(value) &&
    Number.isFinite(Date.parse(value))
    ? value.slice(0, 10)
    : "未提供";
}

function SubscriptionRow({ subscription }: { subscription: Subscription }) {
  const isTopUp = subscription.kind === "topup";
  const records = subscription.topUps || [];
  return (
    <article className="sv-card sv-subscription" data-feel-card>
      <div className="sv-subscription-top">
        <span className="sv-subscription-provider">
          <BrandIcon
            name={subscription.provider || subscription.name}
            size={25}
          />
          {providerName(subscription.provider)}
        </span>
        <span
          className={`sv-status ${!isTopUp && subscription.autoRenew ? "sv-status-active" : ""}`}
        >
          {isTopUp
            ? "按量充值"
            : subscription.autoRenew
              ? "自动续订"
              : "手动续订"}
        </span>
      </div>
      <h3 className="sv-subscription-plan">{subscription.name}</h3>
      <div className="sv-subscription-price" data-feel-item="row">
        {isTopUp && <span className="sv-metric-label">累计充值</span>}
        <strong>
          {money(
            isTopUp ? subscription.topUpTotal : subscription.amount,
            subscription.currency,
          )}
        </strong>
        {!isTopUp && <small> / {subscriptionInterval(subscription)}</small>}
      </div>
      <dl className="sv-subscription-dates">
        <div data-feel-item="row">
          <dt>{isTopUp ? "充值次数" : "开始日期"}</dt>
          <dd>
            {isTopUp
              ? subscription.topUps == null
                ? "未提供"
                : `${records.length} 次`
              : fullDate(subscription.startDate)}
          </dd>
        </div>
        <div data-feel-item="row">
          <dt>{isTopUp ? "最近充值" : "下次续订"}</dt>
          <dd>
            {fullDate(
              isTopUp ? subscription.latestTopUpAt : subscription.renewsAt,
            )}
          </dd>
        </div>
        {subscription.endDate && (
          <div data-feel-item="row">
            <dt>结束日期</dt>
            <dd>{fullDate(subscription.endDate)}</dd>
          </div>
        )}
      </dl>
      {subscription.binding && (
        <p className="sv-binding">
          <MetricTooltip
            title={`${subscription.name} · 绑定账户`}
            rows={[
              { label: "服务", value: providerName(subscription.provider) },
              { label: "绑定账户", value: subscription.binding },
            ]}
          >
            <span className="sv-inline-detail">
              绑定 {subscription.binding}
            </span>
          </MetricTooltip>
        </p>
      )}
      {!!records.length && (
        <div className="sv-subscription-records">
          <span className="sv-records-label">
            {isTopUp ? "充值记录" : "加购记录"} · {records.length} 笔
          </span>
          <ul>
            {records.map((top, index) => (
              <li key={`${top.id}-${index}`} data-feel-item="row">
                <span>
                  {top.label}
                  <time>{fullDate(top.date)}</time>
                </span>
                <strong>{money(top.amount, subscription.currency)}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}
      {subscription.note && (
        <p className="sv-subscription-note">备注 · {subscription.note}</p>
      )}
    </article>
  );
}

export function QuotaView({ data }: SecondaryProps) {
  const groups = useMemo(() => {
    const result = new Map<string, Quota[]>();
    for (const quota of data.quotas) {
      const key =
        quota.groupId ||
        `${quota.provider}\u0000${quota.name}\u0000${quota.plan}\u0000${quota.account}`;
      result.set(key, [...(result.get(key) || []), quota]);
    }
    return [...result.values()];
  }, [data.quotas]);
  const warnings = data.quotas.filter(
    (quota) => (quotaPercent(quota) ?? -1) >= 75,
  ).length;
  return (
    <div className="sv-page sv-dense-page">
      <section className="sv-summary" aria-label="配额与订阅概况" data-feel-group>
        <SummaryItem
          icon={<Database />}
          label="已连接服务"
          value={new Set(data.quotas.map((quota) => quota.provider)).size}
          unit="个"
          foot={`${data.quotas.length} 个额度窗口`}
        />
        <SummaryItem
          icon={<Activity />}
          label="额度预警"
          value={warnings}
          unit="个"
          foot="已用达 75% 及以上"
        />
        <SummaryItem
          icon={<CreditCard />}
          label="订阅与充值"
          value={data.subscriptions.length}
          unit="项"
          foot="已记录的固定订阅与充值"
        />
      </section>
      <section aria-label="使用额度">
        {groups.length ? (
          <div className="sv-quota-grid" data-feel-group>
            {groups.map((group) => {
              const first = group[0];
              const status = quotaGroupStatus(group);
              return (
                <article
                  className="sv-card sv-card-padding sv-quota-card" data-feel-card
                  key={first.id}
                >
                  <div className="sv-quota-identity">
                    <div className="sv-quota-topline">
                      <div className="sv-provider-heading">
                        <div className="sv-provider-icon">
                          <BrandIcon
                            name={first.adapterId === "sub2api" ? "sub2api" : first.provider || first.name}
                            size={34}
                          />
                        </div>
                        <div>
                          <h3>{first.plan || first.name}</h3>
                          {Boolean(
                            first.plan &&
                              first.plan !== providerName(first.provider),
                          ) && <p>{providerName(first.provider)}</p>}
                        </div>
                      </div>
                      {(first.balanceUsd !== null || first.balance != null) &&
                        !group.some((quota) => quota.metric === "balance") && (
                          <div className="sv-quota-balance">
                            <span>{first.balanceCurrency?.toUpperCase() === "CREDITS" ? "账户点数" : "账户余额"}</span>
                            <strong>
                              {first.balanceUsd !== null
                                ? usd(first.balanceUsd)
                                : quotaBalance(first.balance!, first)}
                            </strong>
                          </div>
                        )}
                    </div>
                    {first.account && (
                      <p className="sv-binding">
                        <MetricTooltip
                          title={`${first.plan || first.name} · 账户`}
                          rows={[
                            { label: "账户", value: first.account },
                            {
                              label: "服务",
                              value: providerName(first.provider),
                            },
                          ]}
                        >
                          <span className="sv-inline-detail">
                            {first.account}
                          </span>
                        </MetricTooltip>
                      </p>
                    )}
                    <div className="sv-quota-source">
                      <span className={`sv-status ${status.className}`}>
                        {status.label}
                      </span>
                      {first.sourceDevice && (
                        <MetricTooltip
                          title="配额来源"
                          rows={[
                            { label: "来源设备", value: first.sourceDevice },
                            {
                              label: "服务",
                              value: providerName(first.provider),
                            },
                            { label: "套餐", value: first.plan || "未提供" },
                          ]}
                        >
                          <span className="sv-inline-detail">
                            <Monitor size={12} aria-hidden="true" />
                            {first.sourceDevice}
                          </span>
                        </MetricTooltip>
                      )}
                    </div>
                  </div>
                  <div className="sv-quota-windows">
                    {group.map((quota) => (
                      <QuotaWindow key={quota.id} quota={quota} data={data}
                        // One account can hold several products (OpenCode Go
                        // and Zen); name them only when the card mixes them.
                        showProduct={new Set(group.map((item) => item.productId || "")).size > 1} />
                    ))}
                  </div>
                  <QuotaAccountDetails quota={first} data={data} />
                </article>
              );
            })}
          </div>
        ) : (
          <div className="sv-card" data-feel-card>
            <EmptyState
              icon={<Database />}
              title="暂无配额数据"
              text="接入支持配额同步的服务后，这里会显示剩余额度与重置时间。"
            />
          </div>
        )}
      </section>
      <section
        className="sv-subscriptions-section"
        aria-labelledby="sv-subscription-title"
      >
        <div className="sv-section-head" data-feel-card>
          <div>
            <h2 id="sv-subscription-title">订阅与账单</h2>
            {data.subscriptionsUpdatedAt && (
              <p className="sv-muted">
                更新于 <span className="sync-time">{fullDate(data.subscriptionsUpdatedAt)}</span>
              </p>
            )}
          </div>
          <span className="sv-result-count">
            {data.subscriptions.length} 项
          </span>
        </div>
        {data.subscriptions.length ? (
          <div className="sv-subscription-grid" data-feel-group>
            {data.subscriptions.map((subscription) => (
              <SubscriptionRow
                key={subscription.id}
                subscription={subscription}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<CreditCard />}
            title="暂无订阅记录"
            text="添加订阅或充值记录后将在此显示。"
          />
        )}
      </section>
    </div>
  );
}

/** Quote every cell and neutralize formula prefixes before spreadsheet export. */
export function sessionsToCsv(sessions: Session[]): string {
  return rowsToCsv([
    [
      "会话",
      "项目",
      "客户端",
      "设备",
      "模型",
      "Token 用量",
      "估算费用 USD",
      "开始时间",
      "最后活动时间",
    ],
    ...sessions.map((session) => [
      session.name,
      session.project,
      session.client,
      session.device,
      session.models.join(" / "),
      session.totalTokens,
      session.costUsd,
      session.startedAt,
      session.lastUsedAt,
    ]),
  ]);
}

export function HistoryView({ data }: SecondaryProps) {
  const [query, setQuery] = useState("");
  const [client, setClient] = useState("all");
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [exported, setExported] = useState(false);
  const activityReference = useActivityReference(data.generatedAt);
  const clients = [
    ...new Set(data.sessions.map((session) => session.client)),
  ].sort();
  const pageSize = 8;
  const filtered = useMemo(
    () =>
      data.sessions
        .filter(
          (session) =>
            (client === "all" || session.client === client) &&
            (!selectedDay ||
              dateKey(
                session.lastUsedAt || session.startedAt,
                data.timeZone,
              ) === selectedDay) &&
            [
              session.name,
              session.project,
              session.client,
              // The table shows the product name, so search finds it too.
              clientName(session.client),
              session.device,
              ...session.models,
            ].some((value) =>
              value
                .toLocaleLowerCase()
                .includes(query.trim().toLocaleLowerCase()),
            ),
        )
        .sort(
          (a, b) =>
            (Date.parse(b.lastUsedAt || b.startedAt || "") || 0) -
            (Date.parse(a.lastUsedAt || a.startedAt || "") || 0),
        ),
    [data.sessions, data.timeZone, client, selectedDay, query],
  );
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const activePage = Math.min(page, pages);
  const displayed = filtered.slice(
    (activePage - 1) * pageSize,
    activePage * pageSize,
  );
  const activeDays = data.activity.filter((day) => day.totalTokens > 0).length;
  const activityTotal = data.activity.reduce(
    (sum, day) => sum + day.totalTokens,
    0,
  );
  // The official History counts across every device and, once each of them
  // reports its whole calendar, across all time.
  const lifetime = data.calendar?.summary;
  const lifetimeSpan = data.calendar?.complete ? "全部历史" : "最近 12 个月";
  function exportCsv() {
    downloadCsv(
      `cloud-monitor-sessions-${selectedDay || dateKey(data.generatedAt, data.timeZone) || "export"}.csv`,
      sessionsToCsv(filtered),
    );
    setExported(true);
  }
  function changeDay(day: string | null) {
    setSelectedDay(day);
    setPage(1);
    setExported(false);
  }
  function clearFilters() {
    setQuery("");
    setClient("all");
    setSelectedDay(null);
    setPage(1);
    setExported(false);
  }
  return (
    <div className="sv-page sv-history-page">
      <section className="sv-summary" aria-label="历史活动概况" data-feel-group>
        <SummaryItem
          icon={<CalendarDays />}
          label="活跃天数"
          value={lifetime?.activeDays ?? activeDays}
          unit="天"
          foot={lifetime?.activeDays == null
            ? `共记录 ${data.activity.length} 天`
            : `${lifetimeSpan}${lifetime.longestStreak ? ` · 最长连续 ${fullNumber(lifetime.longestStreak)} 天` : ""}`}
        />
        <SummaryItem
          icon={<Activity />}
          label="历史总用量"
          value={compact(lifetime?.totalTokens ?? activityTotal)}
          foot={lifetime?.totalTokens == null
            ? "所有已记录日期合计"
            : lifetime.totalCostUsd == null ? "各设备历史记录合计" : `各设备历史记录合计 · ${usd(lifetime.totalCostUsd)}`}
        />
        <SummaryItem
          icon={<Database />}
          label="近期会话"
          value={data.sessions.length}
          unit="次"
          foot="当前同步的会话记录"
        />
      </section>
      <div className="sv-history-layout" data-feel-group>
        <ActivityPanel
          data={data}
          selected={selectedDay}
          onSelect={changeDay}
        />
        <section
          className="sv-card sv-history-sessions" data-feel-card
          aria-labelledby="sv-sessions-title"
        >
          <div className="sv-section-head">
            <div>
              <h2 id="sv-sessions-title">会话记录</h2>
            </div>
            <div className="sv-session-actions">
              <span
                className={exported ? "sv-download-note" : "sv-result-count"}
                aria-live="polite"
              >
                {exported
                  ? `已导出 ${filtered.length} 条记录`
                  : `${filtered.length} 条记录`}
              </span>
              <button
                type="button"
                className="sv-button"
                onClick={exportCsv}
                disabled={!filtered.length}
              >
                <ArrowDownToLine aria-hidden="true" />
                导出会话
              </button>
            </div>
          </div>
          <div className="sv-toolbar sv-history-filters">
            <label className="sv-search">
              <Search aria-hidden="true" />
              <input
                type="search"
                aria-label="搜索会话"
                placeholder="搜索会话、项目或模型…"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                  setExported(false);
                }}
              />
            </label>
            <div className="sv-toolbar-actions">
              {selectedDay && (
                <span className="sv-date-filter">
                  <CalendarDays size={12} aria-hidden="true" />
                  {selectedDay}
                  <button
                    type="button"
                    aria-label="清除日期筛选"
                    onClick={() => changeDay(null)}
                  >
                    <X aria-hidden="true" />
                  </button>
                </span>
              )}
              <Select
                value={client}
                onValueChange={(value) => {
                  setClient(value);
                  setPage(1);
                  setExported(false);
                }}
              >
                <SelectTrigger aria-label="筛选会话客户端">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent align="end">
                  <SelectItem value="all">所有客户端</SelectItem>
                  {/* An item needs a non-empty value; a nameless client is
                      still listed under 所有客户端. */}
                  {clients.filter(Boolean).map((name) => (
                    <SelectItem key={name} value={name}>
                      {clientName(name)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {displayed.length ? (
            <div className="sv-table-wrap">
              <table className="sv-session-table">
                <thead>
                  <tr>
                    <th scope="col">会话</th>
                    <th scope="col">客户端</th>
                    <th scope="col">最后活动</th>
                    <th scope="col" className="sv-number">
                      用量
                    </th>
                    <th scope="col" className="sv-number">
                      估算费用
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {displayed.map((session) => {
                    const activity = sessionActivity(session, activityReference);
                    return <Fragment key={session.id}>
                      <tr data-feel-item="row">
                        <td data-label="会话">
                          <button
                            className="sv-session-toggle"
                            type="button"
                            aria-expanded={expanded === session.id}
                            aria-controls={`session-detail-${session.id}`}
                            onClick={() =>
                              setExpanded(
                                expanded === session.id ? null : session.id,
                              )
                            }
                          >
                            <strong>
                              {session.name || "未命名会话"}
                              <ChevronRight aria-hidden="true" />
                            </strong>
                            <small>
                              {session.project || "项目未提供"} ·{" "}
                              <span
                                className={`sv-session-activity${activity === "等待输入" ? " sv-session-activity-waiting" : ""}`}
                              >
                                {activity}
                              </span>
                              {session.archived === true ? " · 已归档" : ""}
                            </small>
                          </button>
                        </td>
                        <td data-label="客户端">
                          <span className="sv-session-source">
                            <BrandIcon name={session.client} size={26} />
                            {session.client ? clientName(session.client) : "未提供"}
                          </span>
                        </td>
                        <td data-label="最后活动">
                          {dateLabel(session.lastUsedAt, data.timeZone, true)}
                        </td>
                        <td data-label="用量" className="sv-number">
                          <MetricTooltip
                            title={`${session.name || "未命名会话"} · 用量`}
                            rows={[
                              {
                                label: "完整词元用量",
                                value: fullNumber(session.totalTokens),
                              },
                              {
                                label: "估算费用",
                                value: usd(session.costUsd),
                              },
                              {
                                label: "客户端",
                                value: session.client ? clientName(session.client) : "未提供",
                              },
                              {
                                label: "来源设备",
                                value: session.device || "未提供",
                              },
                            ]}
                          >
                            <span className="sv-inline-detail">
                              {compact(session.totalTokens)}
                            </span>
                          </MetricTooltip>
                        </td>
                        <td data-label="估算费用" className="sv-number">
                          {usd(session.costUsd)}
                        </td>
                      </tr>
                      {expanded === session.id && (
                        <tr
                          className="sv-session-detail"
                          id={`session-detail-${session.id}`}
                        >
                          <td colSpan={5}>
                            <SessionDetails session={session} generatedAt={activityReference} timeZone={data.timeZone} />
                          </td>
                        </tr>
                      )}
                    </Fragment>;
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={<Search />}
              title={data.sessions.length ? "没有匹配的会话" : "暂无会话记录"}
              text={
                selectedDay
                  ? `${selectedDay} 没有匹配的会话记录。`
                  : data.sessions.length
                    ? "请尝试其他关键词或客户端筛选。"
                    : "客户端同步会话记录后，将在此显示每次会话的用量与费用。"
              }
            >
              {data.sessions.length > 0 && (
                <button
                  className="sv-button"
                  type="button"
                  onClick={clearFilters}
                >
                  清除筛选
                </button>
              )}
            </EmptyState>
          )}
          <div className="sv-table-footer">
            <span>
              {filtered.length
                ? `${(activePage - 1) * pageSize + 1}–${Math.min(activePage * pageSize, filtered.length)} / ${filtered.length} 条记录`
                : "0 条记录"}{" "}
              · {data.timeZone}
            </span>
            <div className="sv-pagination">
              <button
                type="button"
                className="sv-button"
                aria-label="上一页会话"
                disabled={activePage === 1}
                onClick={() => setPage(activePage - 1)}
              >
                <ChevronLeft aria-hidden="true" />
              </button>
              <span>
                {activePage} / {pages}
              </span>
              <button
                type="button"
                className="sv-button"
                aria-label="下一页会话"
                disabled={activePage >= pages}
                onClick={() => setPage(activePage + 1)}
              >
                <ChevronRight aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
