import { useId, useMemo, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Info, X } from "lucide-react";
import { MetricTooltip } from "./MetricTooltip";
import { compact, full } from "./lib/format";
import { DAY_MS, dayKeyZoned, formatZoned } from "./lib/datetime";
import { useSlidingIndicator } from "./lib/hooks/use-sliding-indicator";
import type { ActivityCoverage, ActivityMetadata, DashboardData } from "./data";
import "./ActivityPanel.css";

type ActivityView = "day" | "week" | "month" | "year";
type Cell = { day: string; label: string; total: number | null; future?: boolean; hour?: number };
const BASE_VIEWS: ActivityView[] = ["day", "week", "month"];
const VIEW_LABELS = { day: "日", week: "周", month: "月", year: "年" };
// Without every device's whole calendar the History reaches back 370 days.
const ROLLING_DAYS = 370;
const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];
const DAY = DAY_MS;
const addDay = (day: string, offset: number) =>
  new Date(Date.parse(`${day}T12:00:00Z`) + offset * DAY).toISOString().slice(0, 10);
const mondayIndex = (day: string) => (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;

function fallbackMetadata(data: DashboardData): ActivityMetadata {
  const today = dayKeyZoned(new Date(data.generatedAt), data.timeZone);
  return {
    timeZone: data.timeZone, today, month: today?.slice(0, 7) || null,
    hourlyDay: today, hourlyStatus: data.hourly.length ? "ready" : "unavailable",
    dailyBasis: null, dailyMixedBasis: null, archiveCutoverDay: null, coverage: null,
  };
}

function samplingMode(value: string | null) {
  return ({
    delta: "按增量统计", "delta-low-coverage": "记录不完整",
    "delta-with-reset": "含计数重置", none: "无有效记录",
  } as Record<string, string>)[value || ""] || value || "统计方式未提供";
}

function stamp(value: string | null, timeZone: string) {
  if (!value) return "未提供";
  return formatZoned(new Date(value), timeZone, {
    month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    hour12: false,
  }) ?? "未提供";
}

function CoverageDetails({ coverage, metadata, data }: {
  coverage: ActivityCoverage; metadata: ActivityMetadata; data: DashboardData;
}) {
  const names = new Map(data.devices.map((device) => [device.id, device.name]));
  const low = coverage.attributionMode === "delta-low-coverage" ||
    (coverage.observedBuckets !== 0 && coverage.coveragePercent !== null && coverage.coveragePercent < 60);
  return (
    <div className="cm-activity-coverage">
      {low && <p className="cm-activity-warning"><Info size={13} aria-hidden="true" />
        小时用量按同步增量统计，可能集中在首次同步时段。
      </p>}
      <details>
        <summary>
          <span>同步覆盖率 <strong>{coverage.coveragePercent === null ? "未提供" : `${coverage.coveragePercent.toFixed(1)}%`}</strong></span>
          <span>覆盖详情 <ChevronDown size={13} aria-hidden="true" /></span>
        </summary>
        <dl className="cm-activity-sampling-grid">
          <div data-feel-item="row"><dt>实际 / 预期时段</dt><dd>{full(coverage.observedBuckets)} / {full(coverage.expectedBuckets)}</dd></div>
          <div data-feel-item="row"><dt>统计方式</dt><dd>{samplingMode(coverage.attributionMode)}</dd></div>
          <div data-feel-item="row"><dt>首次记录</dt><dd>{stamp(coverage.firstSampleAt, metadata.timeZone)}</dd></div>
          <div data-feel-item="row"><dt>最近记录</dt><dd>{stamp(coverage.lastSampleAt, metadata.timeZone)}</dd></div>
          {(coverage.gapCount !== null || coverage.resetCount !== null) && <>
            <div data-feel-item="row"><dt>中断次数</dt><dd>{full(coverage.gapCount)}</dd></div>
            <div data-feel-item="row"><dt>计数重置</dt><dd>{full(coverage.resetCount)}</dd></div>
          </>}
        </dl>
        {coverage.devices.length > 0 && <ul className="cm-activity-device-coverage">
          {coverage.devices.map((device, index) => <li key={`${device.deviceId}-${index}`} data-feel-item="row">
            <strong>{names.get(device.deviceId) || device.deviceId || "未知设备"}</strong>
            <span>时段 {full(device.observedBuckets)} / {full(device.expectedBuckets)}</span>
            <span>中断 {full(device.gapCount)} · 重置 {full(device.resetCount)}</span>
            {(device.firstSampleAt || device.lastSampleAt) && <small>
              {stamp(device.firstSampleAt, metadata.timeZone)} — {stamp(device.lastSampleAt, metadata.timeZone)}
            </small>}
          </li>)}
        </ul>}
      </details>
    </div>
  );
}

export function ActivityPanel({ data, selected, onSelect }: {
  data: DashboardData; selected: string | null; onSelect(day: string | null): void;
}) {
  const [chosenView, setView] = useState<ActivityView>("month");
  const [chosenYear, setYear] = useState<number | null>(null);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  // The year view needs the History calendar; an older server has none.
  const calendar = data.calendar ?? null;
  const VIEWS = useMemo<ActivityView[]>(() => (calendar ? [...BASE_VIEWS, "year"] : BASE_VIEWS), [calendar]);
  const view: ActivityView = chosenView === "year" && !calendar ? "month" : chosenView;
  const uid = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const tabList = useSlidingIndicator<HTMLDivElement>('[aria-selected="true"]');
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const metadata = data.activityMetadata || fallbackMetadata(data);
  const today = metadata.today;
  const dayMap = useMemo(() => new Map(data.activity.map((day) => [day.day, day.totalTokens])), [data.activity]);
  const hourMap = useMemo(() => new Map(data.hourly.map((hour) => [hour.hour, hour.totalTokens])), [data.hourly]);
  const calendarMap = useMemo(() => new Map((calendar?.days ?? []).map((day) => [day.day, day.totalTokens])), [calendar]);
  const thisYear = today ? Number(today.slice(0, 4)) : null;
  // A partial calendar starts where the rolling window does, whatever stray
  // older rows it may hold; a complete one starts at its first recorded day.
  const calendarStart = !calendar || !today ? null
    : calendar.complete ? calendar.days[0]?.day ?? today : addDay(today, 1 - ROLLING_DAYS);
  const firstYear = calendarStart ? Number(calendarStart.slice(0, 4)) : thisYear;
  const year = thisYear === null || firstYear === null ? null
    : Math.min(thisYear, Math.max(firstYear, chosenYear ?? thisYear));
  const yearMonths = useMemo(() => {
    if (year === null) return [];
    let start = 0;
    return Array.from({ length: 12 }, (_, index) => {
      const length = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();
      const first = `${year}-${String(index + 1).padStart(2, "0")}-01`;
      const month = { month: index + 1, start, length, leading: mondayIndex(first) };
      start += length;
      return month;
    });
  }, [year]);
  const cells: Cell[] = useMemo(() => {
    if (!today) return [];
    if (view === "year") return yearMonths.flatMap(({ month, length }) => Array.from({ length }, (_, index) => {
      const day = `${year}-${String(month).padStart(2, "0")}-${String(index + 1).padStart(2, "0")}`;
      // History lists only days with usage, so a day inside its range without a
      // row had none. Before the range nothing is known.
      const total = dayMap.get(day) ?? calendarMap.get(day)
        ?? (calendar && !calendar.complete && calendarStart !== null && day < calendarStart ? null : 0);
      return { day, label: "", total, future: day > today };
    }));
    if (view === "day") return Array.from({ length: 24 }, (_, hour) => ({
      day: metadata.hourlyDay || today,
      label: String(hour).padStart(2, "0"),
      total: metadata.hourlyStatus === "ready" ? hourMap.get(hour) ?? null : null,
      hour,
    }));
    if (view === "week") {
      const start = addDay(today, -mondayIndex(today) - 7 * 11);
      return Array.from({ length: 84 }, (_, index) => {
        const day = addDay(start, index);
        return { day, label: "", total: dayMap.get(day) ?? null, future: day > today };
      });
    }
    if (!metadata.month) return [];
    // Not `year`: that name is the year view's, read earlier in this callback.
    const [monthYear, monthNumber] = metadata.month.split("-").map(Number);
    const days = new Date(Date.UTC(monthYear, monthNumber, 0)).getUTCDate();
    return Array.from({ length: days }, (_, index) => {
      const day = `${metadata.month}-${String(index + 1).padStart(2, "0")}`;
      return { day, label: String(index + 1), total: dayMap.get(day) ?? null, future: day > today };
    });
  }, [view, today, metadata.month, metadata.hourlyDay, metadata.hourlyStatus, dayMap, hourMap, calendarMap, calendar, calendarStart, year, yearMonths]);
  const leading = view === "month" && metadata.month ? mondayIndex(`${metadata.month}-01`) : 0;
  const reported = cells.filter((cell) => !cell.future && cell.total !== null);
  const maximum = Math.max(1, ...reported.map((cell) => cell.total || 0));
  const total = reported.reduce((sum, cell) => sum + (cell.total || 0), 0);
  const peak = reported.reduce((most, cell) => Math.max(most, cell.total || 0), 0);
  const active = reported.filter((cell) => (cell.total || 0) > 0).length;
  const missing = cells.filter((cell) => !cell.future && cell.total === null).length;
  // One cell in the grid takes Tab; arrow keys move within it (roving focus).
  const cellKey = (cell: (typeof cells)[number]) => `${cell.day}|${cell.hour ?? ""}`;
  const lastPast = cells.reduce((latest, cell, index) => (cell.future ? latest : index), -1);
  const focusedIndex = cells.findIndex((cell) => !cell.future && cellKey(cell) === focusKey);
  const selectedIndex = cells.findIndex((cell) => !cell.future && cell.hour === undefined && cell.day === selected);
  const tabIndexAt = focusedIndex >= 0 ? focusedIndex : selectedIndex >= 0 ? selectedIndex : lastPast;
  const monthLabel = metadata.month ? `${Number(metadata.month.slice(0, 4))} 年 ${Number(metadata.month.slice(5))} 月` : "日期未提供";
  const subtitle = view === "day" ? `${metadata.hourlyDay || today || "日期未提供"} · 24 小时`
    : view === "week" ? "最近 12 周" : view === "year" ? (calendar?.complete ? "全部历史" : "最近 12 个月") : monthLabel;
  // Which devices hold the calendar back, when the server names them.
  const calendarBlockers = calendar && !calendar.complete ? calendar.incompleteDevices : null;
  const blockerReasons = { "no-history": "没有历史记录", "no-calendar": "历史日历不完整", "calendar-omitted": "单次上报过大，日历被省略" };
  const blockerNames = (calendarBlockers ?? []).slice(0, 5)
    .map((device) => `${device.name}（${device.version ? `${device.version}，` : ""}${blockerReasons[device.reason]}）`).join("、");
  const lifetime = calendar?.summary;
  const lifetimeFacts: [string, string][] = !lifetime ? [] : ([
    ["活跃天数", lifetime.activeDays === null ? null : `${full(lifetime.activeDays)} 天`],
    ["当前连续", lifetime.currentStreak === null ? null : `${full(lifetime.currentStreak)} 天`],
    ["最长连续", lifetime.longestStreak === null ? null : `${full(lifetime.longestStreak)} 天`],
    ["单日最高", lifetime.peakDayTokens === null ? null : `${compact(lifetime.peakDayTokens)} 词元`],
    // Two facts do not follow the calendar. The core sums active time from the
    // monthly tier, so it is always lifetime; it picks the favourite model from
    // the rolling daily tier, so it is always the last 370 days. Each says so
    // when the heading above would claim otherwise.
    [calendar?.complete ? "活跃时长" : "累计活跃时长", lifetime.activeTimeMs ? `${full(Math.round(lifetime.activeTimeMs / 3_600_000))} 小时` : null],
    [calendar?.complete ? "近 12 个月最常用模型" : "最常用模型", lifetime.favoriteModel],
  ] as [string, string | null][]).filter((fact): fact is [string, string] => fact[1] !== null);
  const hourlyMessage = {
    disabled: "服务尚未启用小时分布。",
    unavailable: "当前数据未提供小时分布。",
    "date-mismatch": "小时记录与当前数据的日期不一致，已暂不展示。",
    ready: "",
  }[metadata.hourlyStatus];
  const dailyBasis = metadata.dailyMixedBasis === true || metadata.dailyBasis === "hybrid-dashboard-and-device-local"
    ? `${metadata.archiveCutoverDay ? `${metadata.archiveCutoverDay} 及之前的` : "部分"}历史活动按各设备本地日期统计，跨时区设备不可视为同一日期。`
    : metadata.dailyBasis === "device-local" ? "按各设备本地日期统计。" : "";

  function switchByKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === "ArrowRight" ? (index + 1) % VIEWS.length
      : event.key === "ArrowLeft" ? (index + VIEWS.length - 1) % VIEWS.length
      : event.key === "Home" ? 0 : event.key === "End" ? VIEWS.length - 1 : null;
    if (next === null) return;
    event.preventDefault(); setView(VIEWS[next]); tabs.current[next]?.focus();
  }
  function moveCell(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    // The year is twelve small month grids; arrows step a day or a week
    // through the whole year, so they cross from one month into the next.
    const delta = view === "week"
      ? ({ ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 } as Record<string, number>)
      : { ArrowUp: view === "day" ? -6 : -7, ArrowDown: view === "day" ? 6 : 7, ArrowLeft: -1, ArrowRight: 1 } as Record<string, number>;
    // Alt/Cmd + arrow belongs to the browser (history), not the grid.
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    if (delta[event.key] === undefined && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const next = event.key === "Home" ? 0 : event.key === "End" ? lastPast : index + delta[event.key];
    // At an edge the focus stays put instead of jumping to the first or last day.
    if (next >= 0 && next <= lastPast) buttons.current[next]?.focus();
  }

  function renderCell(cell: Cell, index: number, delay: number, feelItem = true) {
    const entrance = { "--cell-delay": `${delay}ms` } as CSSProperties;
    const level = cell.total === null ? "unknown" : cell.total === 0 ? "0"
      : String(Math.min(4, Math.max(1, Math.ceil(cell.total / maximum * 4))));
    const label = cell.hour === undefined ? cell.day
      : `${cell.day} ${cell.label}:00–${String((cell.hour + 1) % 24).padStart(2, "0")}:00`;
    if (cell.future) return <span className="cm-activity-cell is-future" data-feel-item={feelItem ? "cell" : undefined} key={cell.day} style={entrance}
      aria-label={`${cell.day}，尚未到来`}>{cell.label}</span>;
    return <MetricTooltip key={cell.hour ?? cell.day} title={label}
      preserveAction={cell.hour === undefined}
      focusable={cell.hour !== undefined}
      rows={[{ label: "词元用量", value: cell.total === null ? "未提供" : full(cell.total) }]}
      note={cell.hour === undefined ? "点击日期筛选会话" : undefined}>
      <button type="button" className={`cm-activity-cell${selected === cell.day && view !== "day" ? " is-selected" : ""}`}
        data-feel-item={feelItem ? "cell" : undefined}
        data-level={level} data-day={cell.day} data-hour={cell.hour} style={entrance}
        aria-pressed={cell.hour === undefined ? selected === cell.day : undefined}
        tabIndex={index === tabIndexAt ? 0 : -1}
        onFocus={() => setFocusKey(cellKey(cell))}
        aria-label={`${label}，${cell.total === null ? "未提供用量" : `${full(cell.total)} 词元`}${cell.hour === undefined ? "，点击筛选会话" : ""}`}
        ref={(element) => { buttons.current[index] = element; }}
        onClick={cell.hour === undefined ? () => onSelect(selected === cell.day ? null : cell.day) : undefined}
        onKeyDown={(event) => moveCell(event, index)}>{cell.label}</button>
    </MetricTooltip>;
  }

  return <section className="sv-card sv-history-activity cm-activity-panel" data-feel-card aria-labelledby="sv-activity-title">
    <header className="cm-activity-head">
      <div><h2 id="sv-activity-title">活动一览</h2><p>{subtitle}</p></div>
      <div className="cm-activity-tabs" role="tablist" aria-label="活动时间范围" ref={tabList}>
        <span data-sliding-indicator aria-hidden="true" />
        {VIEWS.map((option, index) => <button key={option} type="button" role="tab"
          id={`${uid}-${option}-tab`} aria-selected={view === option}
          aria-controls={`${uid}-panel`} tabIndex={view === option ? 0 : -1}
          ref={(element) => { tabs.current[index] = element; }}
          onClick={() => setView(option)} onKeyDown={(event) => switchByKey(event, index)}>
          {VIEW_LABELS[option]}
        </button>)}
      </div>
    </header>
    <div id={`${uid}-panel`} role="tabpanel" aria-labelledby={`${uid}-${view}-tab`} className="cm-activity-body">
      {!cells.length ? <p className="cm-activity-empty">暂无活动日期记录。</p> : <>
        {view === "day" && hourlyMessage && <p className="cm-activity-empty">{hourlyMessage}</p>}
        {view === "month" && <div className="cm-activity-weekdays" aria-hidden="true">{WEEKDAYS.map((day) => <span key={day}>{day}</span>)}</div>}
        {view === "year" && year !== null && firstYear !== null && thisYear !== null && <>
          <div className="cm-activity-year-nav">
            <button type="button" className="sv-button" aria-label="上一年" disabled={year <= firstYear}
              onClick={() => setYear(year - 1)}><ChevronLeft aria-hidden="true" /></button>
            <strong aria-live="polite">{year} 年</strong>
            <button type="button" className="sv-button" aria-label="下一年" disabled={year >= thisYear}
              onClick={() => setYear(year + 1)}><ChevronRight aria-hidden="true" /></button>
          </div>
          <div className="cm-activity-year" key={year} role="group" aria-label={`${year} 年每日活动；方向键移动，回车筛选日期`}>
            {yearMonths.map(({ month, start, length, leading: blanks }) => <div className="cm-activity-year-month" key={month}>
              <span aria-hidden="true">{month} 月</span>
              <div className="cm-activity-grid cm-activity-grid-year">
                {Array.from({ length: blanks }, (_, index) => <span key={`space-${index}`} aria-hidden="true" />)}
                {/* 365 cells: they pop in month by month, and stay out of the
                    per-cell response to the floating menu, which is sized for
                    the few dozen cells of the other views. */}
                {cells.slice(start, start + length).map((cell, offset) => renderCell(cell, start + offset, (month - 1) * 16, false))}
              </div>
            </div>)}
          </div>
        </>}
        {view !== "year" && <div className={`cm-activity-grid cm-activity-grid-${view}`} key={view} role="group"
          aria-label={view === "day" ? "小时用量；方向键移动，回车打开说明" : "每日活动；方向键移动，回车筛选日期"}>
          {view === "month" && Array.from({ length: leading }, (_, index) => <span key={`space-${index}`} aria-hidden="true" data-feel-item="cell" />)}
          {cells.map((cell, index) => {
            const at = view === "month" ? index + leading : index;
            const [column, row] = view === "week" ? [Math.floor(at / 7), at % 7]
              : view === "day" ? [at % 6, Math.floor(at / 6)] : [at % 7, Math.floor(at / 7)];
            return renderCell(cell, index, (column + row) * 14);
          })}
        </div>}
        <div className="cm-activity-range"><span>{metadata.timeZone}</span><span className="cm-activity-legend" aria-label="颜色越浓，用量越多">少{[0, 1, 2, 3, 4].map((level) => <i key={level} data-level={level} />)}多</span></div>
        <div className="cm-activity-summary">
          <MetricTooltip title="区间用量合计" rows={[{ label: "词元用量", value: reported.length ? full(total) : "未提供" }]}>
            <span data-feel-item="row"><small>区间合计</small><strong>{reported.length ? compact(total) : "未提供"}</strong></span>
          </MetricTooltip>
          <span data-feel-item="row"><small>活跃{view === "day" ? "时段" : "天数"}</small><strong>{reported.length ? `${active} ${view === "day" ? "小时" : "天"}` : "未提供"}</strong></span>
          {view === "year"
            ? <span data-feel-item="row"><small>单日最高</small><strong>{reported.length ? compact(peak) : "未提供"}</strong></span>
            : <span data-feel-item="row"><small>已记录{view === "day" ? "时段" : "天数"}</small><strong>{reported.length} / {cells.filter((cell) => !cell.future).length}</strong></span>}
        </div>
        {view === "year" && lifetimeFacts.length > 0 && <section className="cm-activity-lifetime" aria-label={calendar?.complete ? "全部历史" : "最近 12 个月"}>
          <h3>{calendar?.complete ? "全部历史" : "最近 12 个月"}</h3>
          <dl className="cm-activity-sampling-grid">
            {lifetimeFacts.map(([label, value]) => <div key={label} data-feel-item="row"><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
        </section>}
        {view === "year" && calendar && !calendar.complete && <p className="cm-activity-warning"><Info size={13} aria-hidden="true" /><span>
          {calendarBlockers?.length
            ? `这里先显示最近 12 个月，因为这些设备还没有上报完整的历史日历：${blockerNames}${calendarBlockers.length > 5 ? ` 等 ${calendarBlockers.length} 台` : ""}。`
            : "有设备还没有上报完整的历史日历，这里先显示最近 12 个月。"}
          把设备上的 Token Monitor 升到 v0.90 或更新的版本并开启历史记录，就会补上更早的日期；不再使用的设备从 Hub 里删除后也不再影响这里。
        </span></p>}
        {missing > 0 && <p className="cm-activity-missing">斜线格表示未记录{view === "year" ? "的日期" : "时段"}。</p>}
      </>}
      <label className="sv-mobile-date-picker">
        <span>按日期筛选会话</span>
        <input type="date" aria-label="按日期筛选会话" value={selected || ""}
          max={today || undefined} onChange={(event) => onSelect(event.target.value || null)} />
      </label>
      {selected && <button type="button" className="cm-activity-selection" onClick={() => onSelect(null)} aria-label="取消活动日期选择">
        已选 {selected}<X size={12} aria-hidden="true" />
      </button>}
      {view !== "day" && dailyBasis && <p className="cm-activity-warning"><Info size={13} aria-hidden="true" />{dailyBasis}</p>}
    </div>
    {metadata.coverage ? <CoverageDetails coverage={metadata.coverage} metadata={metadata} data={data} />
      : <p className="cm-activity-coverage-missing">暂无同步覆盖信息。</p>}
  </section>;
}
