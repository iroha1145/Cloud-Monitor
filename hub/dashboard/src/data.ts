/**
 * Cloud Monitor preview data boundary.
 * All demo records are synthetic. The live adapter consumes the existing v2
 * /api/v1/tm/overview contract without changing aggregation or fetching secrets.
 */
import { DAY_MS, browserTimeZone, dayKeyZoned, isValidTimeZone } from "./lib/datetime";
import { clientName, providerFor, providerName, quotaProviderName } from "./vendors";

export type PeriodKey = "today" | "month" | "allTime";
export const PERIOD_LABELS: Record<PeriodKey, string> = {
  today: "今日",
  month: "本月",
  allTime: "累计",
};
export const API_ENDPOINTS = {
  overview: "/api/v1/tm/overview",
  subscriptions: "/api/v1/tm/subscriptions",
  providers: "/api/v1/tm/provider-status",
  history: "/api/v1/tm/history/daily",
  calendar: "/api/v1/tm/history/calendar",
} as const;

export interface UsageComponents {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  unclassified: number;
  known: boolean;
  /** Arithmetic closure, independent of whether classification is partial. */
  complete: boolean;
  partial: boolean;
  inputKnown: boolean;
  outputKnown: boolean;
  cacheReadKnown: boolean;
  cacheWriteKnown: boolean;
  /** 0..1; null means unavailable. Label partial values as 已识别缓存占比. */
  cacheRate: number | null;
}

export interface ThroughputCounters {
  timedTokens: number | null;
  timedOutputTokens: number | null;
  timedDurationMs: number | null;
}

export interface SessionPeriodDetails {
  period: PeriodKey;
  availability: "available" | "partial" | "unavailable";
  reason: string | null;
  total: number | null;
  returned: number;
  omitted: number | null;
  dashboardOmitted: number | null;
  callDetailsAvailable: false;
  messageContentAvailable: false;
  toolEventsAvailable: false;
}

export interface UsageEntity {
  id: string;
  name: string;
  provider: string;
  totalTokens: number;
  costUsd: number | null;
  components: UsageComponents;
  unpricedTokens?: number | null;
}

export interface PeriodUsage {
  throughput?: ThroughputCounters;
  modelThroughput?: Record<string, ThroughputCounters>;
  /** Set when modelThroughput comes from the gateway's partial table: per
   * model, the current devices that used it without reporting timing. */
  modelThroughputMissing?: Record<string, number>;
  totalTokens: number;
  costUsd: number | null;
  components: UsageComponents;
  models: UsageEntity[];
  clients: UsageEntity[];
  /** Absent when the source did not report a client × model matrix. */
  clientModels?: Record<string, Record<string, number>>;
  clientModelCosts?: Record<string, Record<string, number>>;
}

export interface TrendPoint {
  day: string;
  totalTokens: number;
  /** Raw total is exactly zero with no contradictory component counters. */
  zeroUsageConfirmed?: boolean;
  costUsd: number | null;
  /** Auxiliary history failed; cost was kept from the last success. */
  costStale?: boolean;
  /** Auxiliary history failed; token components were kept from the last success. */
  componentsStale?: boolean;
  models: Record<string, number>;
  /** Daily components only. Never borrow today's or a whole period's cache mix. */
  components: UsageComponents | null;
}

export interface TrendSummary {
  tokenTotal: number;
  hasCost: boolean;
  allCosts: boolean;
  costTotal: number | null;
  /** Days with valid cache data, including confirmed zero-usage days. */
  cacheDays: number;
  cacheSkippedDays: number;
  /** Denominator from the same days that contribute to cacheTotal. */
  cacheTokenTotal: number;
  cacheTotal: number | null;
  cacheRate: number | null;
  partialCache: boolean;
}

export interface Device {
  id: string;
  name: string;
  platform: string;
  version: string;
  osVersion?: string;
  runtime?: string;
  syncIntervalMs?: number | null;
  timeZone?: string;
  projectsEnabled?: boolean | null;
  historyAvailable?: boolean | null;
  /** The device never reported a lifetime total: unknown, not zero. */
  allTimeUnknown?: boolean;
  clientHealth?: ClientHealth[];
  clientStatus?: string;
  wslStatus?: string;
  status: "online" | "delayed" | "offline";
  lastSeen: string | null;
  clients: string[];
  periods: Record<PeriodKey, { totalTokens: number; costUsd: number | null }>;
}

export interface ClientHealth {
  name: string;
  version: string;
  state: string;
  level: "ok" | "warning" | "error" | "unknown";
  observedAt: string | null;
}

export interface Quota {
  id: string;
  /** Preserve each official account entry even when display labels coincide. */
  groupId?: string;
  provider: string;
  name: string;
  plan: string;
  account: string;
  label: string;
  kind?: string;
  metric: string;
  limitId?: string | null;
  /** The provider's own name for the entitlement a window belongs to, such as
   * OpenCode `go` and `zen`; absent on older devices. */
  productId?: string | null;
  additional?: boolean;
  boundaryKind?: "reset" | "expiry" | "mixed" | null;
  resetDescription?: string | null;
  detail?: string | null;
  usedPercent: number | null;
  used: number | null;
  remaining: number | null;
  limit: number | null;
  balanceUsd: number | null;
  balance?: number | null;
  balanceCurrency?: string | null;
  balanceTranches?: { amount: number; currency: string | null; expiresAt: string | null }[];
  balanceDetails?: {
    requestCount: number | null;
    quotaGroup: string | null;
    monthSpend: number | null;
    allTimeSpend: number | null;
    /** This month's web-search and page-fetch charges (DeepSeek). */
    searchSpend: number | null;
    fetchSpend: number | null;
    expiresAt: string | null;
  };
  resetCredits?: {
    availableCount: number | null;
    nextExpiresAt: string | null;
    expirations: string[];
    grants: {
      label: string;
      resetsLeft: number | null;
      resetsTotal: number | null;
      startsAt: string | null;
      endsAt: string | null;
      clears: string[];
      usableNow: boolean | null;
      useRequiresLimit: boolean | null;
      paused: boolean | null;
    }[];
  } | null;
  adapterId?: string | null;
  usageSummary?: {
    period: string;
    requests: number | null;
    todayTokens: number | null;
    weekTokens: number | null;
    totalTokens: number | null;
    inputTokens: number | null;
    outputTokens: number | null;
    cacheReadTokens: number | null;
    cacheCreationTokens: number | null;
    standardCost: number | null;
    actualCost: number | null;
    averageDurationMs: number | null;
  } | null;
  actionRequired?: string | null;
  sourceDevice?: string;
  resetsAt: string | null;
  currency?: string | null;
  showMeter?: boolean;
  sourceStatus?: string;
  stale?: boolean;
}

export interface Subscription {
  id: string;
  provider: string;
  name: string;
  kind: "subscription" | "topup";
  amount: number | null;
  currency: string;
  interval: string;
  intervalCount: number;
  autoRenew: boolean;
  renewsAt: string | null;
  startDate: string | null;
  topUpTotal: number | null;
  latestTopUpAt?: string | null;
  binding?: string;
  topUps?:
    | {
        id: string;
        label: string;
        date: string | null;
        amount: number | null;
      }[]
    | null;
  endDate?: string | null;
  note?: string;
}

export interface Session {
  id: string;
  /** Canonical title accepted by the official hub's existing consent policy. */
  title?: string | null;
  /** Upstream-normalized zeros have no original field-presence evidence. */
  zeroValuesUnconfirmed?: boolean;
  hasUnconfirmedZeros?: boolean;
  sessionId?: string;
  nativeSessionId?: string | null;
  t3ThreadId?: string | null;
  modelTokens?: Record<string, number>;
  modelCosts?: Record<string, number>;
  providers?: Record<string, number>;
  projectId?: string | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  cacheReadTokens?: number | null;
  cacheWriteTokens?: number | null;
  /** Informational subset of outputTokens, never an additive component. */
  reasoningTokens?: number | null;
  messageCount?: number | null;
  name: string;
  project: string;
  client: string;
  deviceId: string;
  device: string;
  models: string[];
  totalTokens: number;
  costUsd: number | null;
  startedAt: string | null;
  lastUsedAt: string | null;
  contextTokens?: number | null;
  contextWindow?: number | null;
  turnEnded?: boolean | null;
  waitingForInput?: boolean | null;
  liveActivity?: {
    state: "running" | "waiting" | "idle" | "unknown";
    observedAt: string;
  } | null;
  promptCache?: {
    observedAt: string;
    ttlSeconds: number;
  } | null;
  unpricedTokens?: number | null;
  timedOutputTokens?: number | null;
  timedDurationMs?: number | null;
  parentSessionId?: string | null;
  parentClient?: string | null;
  usageSource?: string | null;
  usageCoverage?: string | null;
  archived?: boolean | null;
  sessionKind?: string | null;
  reasoningEffort?: string | null;
  /** The main-session model seen most recently; null when it is not known. */
  latestModel?: string | null;
  deviceStale?: boolean | null;
}

export interface Provider {
  id: string;
  name: string;
  status: "operational" | "degraded" | "maintenance" | "outage" | "unknown";
  description: string;
  checkedAt: string | null;
  stale: boolean;
  url: string | null;
}

export interface DashboardFeatures {
  trend_models?: boolean;
  activity_hourly?: boolean;
  subscriptions?: boolean;
  provider_status?: boolean;
  history_daily?: boolean;
  history_calendar?: boolean;
  [name: string]: boolean | undefined;
}

export interface ActivityDeviceCoverage {
  deviceId: string;
  firstSampleAt: string | null;
  lastSampleAt: string | null;
  expectedBuckets: number | null;
  observedBuckets: number | null;
  gapCount: number | null;
  resetCount: number | null;
}

export interface ActivityCoverage {
  firstSampleAt: string | null;
  lastSampleAt: string | null;
  expectedBuckets: number | null;
  observedBuckets: number | null;
  coveragePercent: number | null;
  attributionMode: string | null;
  gapCount: number | null;
  resetCount: number | null;
  devices: ActivityDeviceCoverage[];
}

export interface ActivityMetadata {
  timeZone: string;
  today: string | null;
  month: string | null;
  hourlyDay: string | null;
  hourlyStatus: "ready" | "unavailable" | "date-mismatch" | "disabled";
  dailyBasis: string | null;
  dailyMixedBasis: boolean | null;
  archiveCutoverDay: string | null;
  coverage: ActivityCoverage | null;
}

export interface CalendarDay {
  day: string;
  totalTokens: number;
  costUsd: number | null;
  activeTimeMs: number | null;
}

/** Daily totals and lifetime counts from the official History. When some
 * device has not reported its whole calendar, `complete` is false: the days
 * then reach back only about a year and the counts are not lifetime counts. */
export interface HistoryCalendar {
  complete: boolean;
  /** The devices that keep the calendar from being complete; null when the
   * server did not say. */
  incompleteDevices: {
    name: string;
    version: string | null;
    reason: "no-history" | "no-calendar" | "calendar-omitted";
  }[] | null;
  days: CalendarDay[];
  summary: {
    totalTokens: number | null;
    totalCostUsd: number | null;
    activeDays: number | null;
    currentStreak: number | null;
    longestStreak: number | null;
    peakDayTokens: number | null;
    activeTimeMs: number | null;
    favoriteModel: string | null;
  };
}

/** One project's synchronized usage in a period. Model and client parts may
 * add up to less than the total: older clients and sessions without model
 * detail count only towards totalTokens. */
export interface ProjectUsage {
  id: string;
  name: string;
  totalTokens: number;
  costUsd: number | null;
  unpricedTokens: number | null;
  clients: Record<string, number>;
  models: Record<string, number>;
  devices: string[];
}

export interface ProjectPeriodUsage {
  /** False when the server sent no list for this period (an older gateway). */
  reported: boolean;
  /** Upstream's rule: some device left project detail out of this period. */
  incomplete: boolean;
  projects: ProjectUsage[];
}

export interface DashboardData {
  mode: "demo" | "live";
  generatedAt: string;
  timeZone: string;
  periods: Record<PeriodKey, PeriodUsage>;
  trend: TrendPoint[];
  activity: { day: string; totalTokens: number }[];
  hourly: { hour: number; totalTokens: number }[];
  /** Original backend capability flags; absent does not mean disabled. */
  features?: DashboardFeatures;
  /** Source dates and coverage stay separate from token totals. */
  activityMetadata?: ActivityMetadata;
  /** Null when the server has no calendar endpoint or it could not be read. */
  calendar?: HistoryCalendar | null;
  devices: Device[];
  quotas: Quota[];
  subscriptions: Subscription[];
  subscriptionsUpdatedAt?: string | null;
  sessions: Session[];
  sessionsByPeriod?: Record<PeriodKey, Session[]>;
  sessionDetailsByPeriod?: Record<PeriodKey, SessionPeriodDetails>;
  projectsByPeriod?: Record<PeriodKey, ProjectPeriodUsage>;
  providers: Provider[];
  notices: string[];
}

type JsonRecord = Record<string, unknown>;
const isRecord = (value: unknown): value is JsonRecord =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const record = (value: unknown): JsonRecord => (isRecord(value) ? value : {});
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown, fallback = ""): string =>
  typeof value === "string" ? value : fallback;
const validCounter = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;
const count = (value: unknown): number => (validCounter(value) ? value : 0);
const counterMap = (value: unknown): Record<string, number> | undefined =>
  isRecord(value) ? Object.fromEntries(Object.entries(value).filter(([, amount]) => validCounter(amount))) as Record<string, number> : undefined;
const moneyMap = (value: unknown): Record<string, number> | undefined =>
  isRecord(value) ? Object.fromEntries(Object.entries(value).filter(([, amount]) => typeof amount === "number" && Number.isFinite(amount))) as Record<string, number> : undefined;
const throughputCounters = (value: unknown): ThroughputCounters => {
  const source = record(value);
  return {
    timedTokens: validCounter(source.timedTokens) ? source.timedTokens : null,
    timedOutputTokens: validCounter(source.timedOutputTokens) ? source.timedOutputTokens : null,
    timedDurationMs: validCounter(source.timedDurationMs) ? source.timedDurationMs : null,
  };
};
// Amounts and balances may legitimately be negative; token counters may not.
const optionalNumber = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;
const optionalText = (value: unknown): string | null =>
  typeof value === "string" && value.length > 0 ? value : null;
const optionalBoolean = (value: unknown): boolean | null =>
  typeof value === "boolean" ? value : null;

function quotaResetCredits(value: unknown): Quota["resetCredits"] {
  const source = record(value);
  const count = optionalNumber(source.availableCount);
  const expirations = list(source.expirations)
    .map(optionalText)
    .filter((date): date is string => date !== null);
  const grants = list(source.grants).map((value) => {
    const grant = record(value);
    return {
      label: text(grant.label),
      resetsLeft: optionalNumber(grant.resetsLeft),
      resetsTotal: optionalNumber(grant.resetsTotal),
      startsAt: optionalText(grant.startsAt),
      endsAt: optionalText(grant.endsAt),
      clears: list(grant.clears).map(optionalText).filter((item): item is string => item !== null),
      usableNow: optionalBoolean(grant.usableNow),
      useRequiresLimit: optionalBoolean(grant.useRequiresLimit),
      paused: optionalBoolean(grant.paused),
    };
  });
  const nextExpiresAt = optionalText(source.nextExpiresAt);
  return count === null && !nextExpiresAt && !expirations.length && !grants.length
    ? null
    : { availableCount: count, nextExpiresAt, expirations, grants };
}

function quotaUsageSummary(value: unknown): Quota["usageSummary"] {
  if (!isRecord(value)) return null;
  const fields = [
    "requests", "todayTokens", "weekTokens", "totalTokens", "inputTokens",
    "outputTokens", "cacheReadTokens", "cacheCreationTokens", "standardCost",
    "actualCost", "averageDurationMs",
  ] as const;
  const numbers = Object.fromEntries(fields.map((key) => [key, optionalNumber(value[key])])) as
    Record<(typeof fields)[number], number | null>;
  if (!text(value.period) && Object.values(numbers).every((number) => number === null)) return null;
  return { period: text(value.period), ...numbers };
}

function maskedEmail(value: unknown): string {
  const email = text(value);
  const at = email.indexOf("@");
  return at > 0
    ? `${email.slice(0, Math.min(2, at))}***${email.slice(at)}`
    : email;
}

function displayBinding(value: unknown): string {
  if (typeof value === "string")
    return value.replace(/[^\s@]+@[^\s@]+/g, maskedEmail);
  const binding = record(value);
  const key = text(binding.accountKey);
  const shortKey = key
    ? `${key.slice(0, key.length > 6 ? 6 : Math.max(1, key.length - 1))}…`
    : "";
  return [
    text(binding.profileName),
    maskedEmail(binding.accountEmail),
    shortKey,
  ]
    .filter(Boolean)
    .join(" · ");
}

const DIAGNOSTIC_LIMIT = 200;
function clipDiagnostic(text: string): string {
  return text.length > DIAGNOSTIC_LIMIT
    ? `${text.slice(0, DIAGNOSTIC_LIMIT)}…`
    : text;
}
function diagnosticText(value: unknown): string {
  if (typeof value === "string") return clipDiagnostic(value);
  return clipDiagnostic(
    Object.entries(record(value))
      .slice(0, 4)
      .map(
        ([key, entry]) =>
          `${key}: ${typeof entry === "object" && entry !== null ? JSON.stringify(entry) : String(entry)}`,
      )
      .join(" · "),
  );
}

function normalizeClientHealth(diagnostic: JsonRecord): ClientHealth[] {
  const health = diagnostic.clientHealth;
  const envelope = record(health);
  const entries: [string, unknown][] = Array.isArray(health)
    ? health.map((value) => [
        text(record(value).client) ||
          text(record(value).name) ||
          text(record(value).id),
        value,
      ])
    : Object.entries(
        isRecord(envelope.clients) ? envelope.clients : envelope,
      ).filter(
        ([name]) => !["version", "observedAt", "clients"].includes(name),
      );
  const levels: Record<string, ClientHealth["level"]> = {
    active: "ok",
    direct: "ok",
    detected: "ok",
    healthy: "ok",
    operational: "ok",
    ok: "ok",
    ready: "ok",
    normal: "ok",
    waiting: "warning",
    attention: "warning",
    warning: "warning",
    stale: "warning",
    degraded: "warning",
    partial: "warning",
    "no-data": "warning",
    unavailable: "error",
    missing: "error",
    error: "error",
    failed: "error",
    unhealthy: "error",
    critical: "error",
    "not-running": "error",
    stopped: "error",
    crashed: "error",
  };
  return entries
    .filter(([name]) => name)
    .map(([name, value]) => {
      const item = record(value);
      const override = text(record(diagnostic.clientStatus)[name]);
      const state =
        override ||
        [
          item.overall,
          item.status,
          item.health,
          item.state,
          record(item.source).state === "missing" ? "missing" : "",
          record(item.collection).state,
          record(item.source).state,
          record(item.data).state,
        ]
          .map((entry) => text(entry).trim())
          .find(Boolean) ||
        (typeof value === "string"
          ? value
          : item.healthy === true
            ? "healthy"
            : item.healthy === false
              ? "unhealthy"
              : "unknown");
      return {
        name,
        version: text(item.version) || text(item.agentVersion) || text(item.v),
        state,
        level: levels[state.trim().toLowerCase()] || "unknown",
        observedAt:
          optionalText(item.observedAt) || optionalText(envelope.observedAt),
      };
    });
}
const periods: PeriodKey[] = ["today", "month", "allTime"];

/** Mirrors the shipped cache-preservation contract, including legacy gaps. */
export function normalizeComponents(
  source: unknown,
  entityType?: "model" | "client",
  entityId?: string,
  options: { preserveExplicitCacheZero?: boolean } = {},
): UsageComponents {
  const period = record(source);
  const id = entityId || "";
  const base = entityType || "";
  const rawTotal = entityType
    ? record(period[base + "s"])[id]
    : period.totalTokens;
  const total = count(rawTotal);
  const capable = record(period.capabilities).tokenComponents === true ||
    (!entityType && period.tokenComponentsAvailable === true);
  const raw = entityType
    ? {
        output: record(period[base + "Outputs"])[id],
        cacheRead: record(period[base + "CacheReads"])[id],
        cacheWrite: record(period[base + "CacheWrites"])[id],
        unclassified: record(period[base + "UnclassifiedTokens"])[id],
      }
    : {
        output: period.outputTokens,
        cacheRead: period.cacheReadTokens,
        cacheWrite: period.cacheWriteTokens,
        unclassified: period.unclassifiedTokens,
      };
  const unknown: UsageComponents = {
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
    unclassified: total,
    known: false,
    complete: false,
    partial: total > 0,
    inputKnown: false,
    outputKnown: false,
    cacheReadKnown: false,
    cacheWriteKnown: false,
    cacheRate: null,
  };
  // An explicit zero day has known counts, but its 0/0 rate is undefined.
  // Missing totals/components must not acquire that zero-day evidence.
  if (rawTotal === 0 && Object.values(raw).every((value) => value === 0)) {
    return {
      ...unknown,
      known: true,
      complete: true,
      partial: !entityType && period.componentsPartial === true,
      inputKnown: true,
      outputKnown: true,
      cacheReadKnown: true,
      cacheWriteKnown: true,
    };
  }
  if (total <= 0 || !Object.values(raw).some(validCounter)) return unknown;
  const coverageKnown = entityType
    ? isRecord(period[base + "UnclassifiedTokens"]) &&
      (raw.unclassified === undefined || validCounter(raw.unclassified))
    : validCounter(raw.unclassified);
  const output = count(raw.output);
  const cacheRead = count(raw.cacheRead);
  const cacheWrite = count(raw.cacheWrite);
  const classified = output + cacheRead + cacheWrite;
  const remainder = Math.max(0, total - classified);
  const canInferInput = capable || coverageKnown;
  const unclassified = canInferInput
    ? count(raw.unclassified)
    : Math.max(count(raw.unclassified), remainder);
  const input = canInferInput ? Math.max(0, remainder - unclassified) : 0;
  // Daily archives distinguish a recorded zero from legacy missing counters.
  // A proven cache zero remains useful even if all other usage is unclassified.
  // Period/entity defaults retain the stricter rule unless this is opted into.
  const explicitCacheZero = !entityType && options.preserveExplicitCacheZero === true &&
    raw.cacheRead === 0;
  if (classified + input <= 0 && !explicitCacheZero) return unknown;
  const complete =
    Math.abs(input + classified + unclassified - total) <=
    Math.max(1, total * 0.01);
  const partial = unclassified > 0 || !canInferInput || !complete ||
    (!entityType && period.componentsPartial === true);
  const outputKnown = validCounter(raw.output) || Boolean(
    entityType && !partial && isRecord(period[base + "Outputs"]) && raw.output === undefined,
  );
  // A positive remainder is an identified input count. With unknown components,
  // a zero remainder does not establish that the source had no uncached input.
  const inputKnown = canInferInput && (input > 0 || !partial);
  const cacheReadKnown =
    validCounter(raw.cacheRead) ||
    Boolean(
      entityType &&
      !partial &&
      isRecord(period[base + "CacheReads"]) &&
      raw.cacheRead === undefined,
    );
  const cacheWriteKnown =
    validCounter(raw.cacheWrite) ||
    Boolean(
      entityType &&
      !partial &&
      isRecord(period[base + "CacheWrites"]) &&
      raw.cacheWrite === undefined,
    );
  return {
    input,
    output,
    cacheRead,
    cacheWrite,
    unclassified,
    known: true,
    complete,
    partial,
    inputKnown,
    outputKnown,
    cacheReadKnown,
    cacheWriteKnown,
    cacheRate:
      cacheReadKnown && complete && cacheRead <= total
        ? cacheRead / total
        : null,
  };
}

/** Cache metrics skip missing or invalid days from both sums. Token and cost
 * totals retain the full range; cache coverage describes its smaller sample. */
export function summarizeTrend(series: readonly TrendPoint[]): TrendSummary {
  const tokenTotal = series.reduce((sum, point) => sum + point.totalTokens, 0);
  const hasCost = series.some(
    (point) => optionalNumber(point.costUsd) !== null,
  );
  const allCosts =
    series.length > 0 &&
    series.every((point) => optionalNumber(point.costUsd) !== null);
  const costTotal = hasCost
    ? optionalNumber(
        series.reduce(
          (sum, point) => sum + (optionalNumber(point.costUsd) ?? 0),
          0,
        ),
      )
    : null;
  const cacheSeries = series.filter((point) => {
    // A proven zero total contributes nothing even when legacy component
    // fields were not recorded. Keep that day's detail availability intact.
    if (point.totalTokens === 0 && point.zeroUsageConfirmed === true)
      return true;
    const parts = point.components;
    if (
      !validCounter(point.totalTokens) ||
      !parts?.known ||
      !parts.cacheReadKnown ||
      !parts.complete ||
      !validCounter(parts.cacheRead) ||
      parts.cacheRead > point.totalTokens
    )
      return false;
    if (point.totalTokens === 0)
      return [
        parts.input,
        parts.output,
        parts.cacheRead,
        parts.cacheWrite,
        parts.unclassified,
      ].every((value) => value === 0);
    // Daily validation can reject a ratio even when arithmetic closure is
    // within its tolerance. Do not bypass that decision for the range.
    return (
      parts.cacheRate !== null &&
      Number.isFinite(parts.cacheRate) &&
      parts.cacheRate >= 0 &&
      parts.cacheRate <= 1
    );
  });
  const cacheTokenTotal = cacheSeries.reduce(
    (sum, point) => sum + point.totalTokens,
    0,
  );
  const sum =
    cacheSeries.length > 0
      ? cacheSeries.reduce(
          (total, point) =>
            total + (point.totalTokens === 0 ? 0 : point.components!.cacheRead),
          0,
        )
      : null;
  const cacheTotal =
    sum !== null &&
    validCounter(sum) &&
    validCounter(cacheTokenTotal) &&
    sum <= cacheTokenTotal
      ? sum
      : null;
  return {
    tokenTotal,
    hasCost,
    allCosts,
    costTotal,
    cacheDays: cacheSeries.length,
    cacheSkippedDays: series.length - cacheSeries.length,
    cacheTokenTotal,
    cacheTotal,
    cacheRate:
      cacheTotal !== null && cacheTokenTotal > 0
        ? cacheTotal / cacheTokenTotal
        : null,
    partialCache: cacheSeries.some((point) => point.components?.partial),
  };
}

export function normalizePeriod(source: unknown): PeriodUsage {
  const period = record(source);
  const matrix = (
    value: unknown,
    money = false,
  ): Record<string, Record<string, number>> | undefined => {
    if (!isRecord(value)) return undefined;
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, row]) => isRecord(row))
        .map(([client, row]) => [
          client,
          Object.fromEntries(
            Object.entries(record(row))
              .filter(([, amount]) =>
                money ? optionalNumber(amount) !== null : validCounter(amount),
              )
              .map(([model, amount]) => [model, amount as number]),
          ),
        ]),
    );
  };
  const entities = (kind: "model" | "client"): UsageEntity[] =>
    Object.entries(record(period[kind + "s"]))
      .filter(([, value]) => validCounter(value) && value > 0)
      .map(([id, value]) => ({
        id,
        name: kind === "client" ? clientName(id) : id,
        provider: providerFor(id),
        totalTokens: count(value),
        costUsd: optionalNumber(record(period[kind + "Costs"])[id]),
        components: normalizeComponents(period, kind, id),
        unpricedTokens: validCounter(record(period[kind + "UnpricedTokens"])[id]) ? record(period[kind + "UnpricedTokens"])[id] as number : null,
      }))
      .sort((a, b) => b.totalTokens - a.totalTokens);
  return {
    totalTokens: count(period.totalTokens),
    costUsd: optionalNumber(period.costUsd),
    components: normalizeComponents(period),
    models: entities("model"),
    clients: entities("client"),
    throughput: throughputCounters(period),
    modelThroughput: isRecord(period.modelThroughput) ? Object.fromEntries(Object.entries(period.modelThroughput).filter(([, value]) => isRecord(value)).map(([id, value]) => [id, throughputCounters(value)])) : undefined,
    clientModels: matrix(period.clientModels),
    clientModelCosts: matrix(period.clientModelCosts, true),
  };
}

export interface OverviewExtras {
  subscriptions?: unknown;
  providers?: unknown;
  /** Optional /history/daily page, whose device-local dates match overview.trend. */
  history?: unknown;
  /** Optional /history/calendar response. */
  calendar?: unknown;
  /** Explicit reference time makes stale classification deterministic in tests. */
  now?: Date;
  /** Set when auxiliary requests have finished (success or failure). */
  complete?: boolean;
}

const sourceCounter = (value: unknown): number | null =>
  validCounter(value) ? value : null;
const sourceDate = (value: unknown): string | null => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return null;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
    ? value
    : null;
};
const sourceTimestamp = (value: unknown): string | null =>
  typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null;

export function normalizeCalendar(value: unknown): HistoryCalendar | null {
  if (!isRecord(value) || !Array.isArray(value.days)) return null;
  const summary = record(value.summary);
  const byDay = new Map<string, CalendarDay>();
  for (const item of value.days.map(record)) {
    const day = sourceDate(item.day);
    if (day === null || !validCounter(item.tokens)) continue;
    byDay.set(day, {
      day,
      totalTokens: item.tokens,
      costUsd: sourceCounter(item.costUsd),
      activeTimeMs: sourceCounter(item.activeTimeMs),
    });
  }
  const reasons = ["no-history", "no-calendar", "calendar-omitted"] as const;
  return {
    complete: value.complete === true,
    incompleteDevices: Array.isArray(value.incomplete_devices)
      ? value.incomplete_devices.map(record).map((item) => ({
          name: text(item.device) || text(item.deviceId).slice(0, 8) || "未命名设备",
          version: optionalText(item.agentVersion),
          reason: reasons.find((reason) => reason === item.reason) ?? "no-calendar",
        }))
      : null,
    days: [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day)),
    summary: {
      totalTokens: sourceCounter(summary.totalTokens),
      totalCostUsd: sourceCounter(summary.totalCostUsd),
      activeDays: sourceCounter(summary.activeDays),
      currentStreak: sourceCounter(summary.currentStreak),
      longestStreak: sourceCounter(summary.longestStreak),
      peakDayTokens: sourceCounter(summary.peakDayTokens),
      activeTimeMs: sourceCounter(summary.activeTimeMs),
      favoriteModel: optionalText(summary.favoriteModel),
    },
  };
}
const sourceDateKey = (value: unknown, timeZone: string): string | null => {
  const stamp = sourceTimestamp(value);
  if (!stamp) return null;
  return dayKeyZoned(new Date(stamp), timeZone);
};

function normalizeActivity(root: JsonRecord, features: DashboardFeatures) {
  const activity = record(root.activity);
  const dashboardPeriod = record(root.dashboard_period);
  const timeZone = safeTimeZone(
    text(activity.time_zone) || text(root.dashboard_time_zone, "UTC"),
  );
  const today =
    sourceDate(record(dashboardPeriod.today).key) ||
    sourceDateKey(root.generated_at, timeZone);
  const monthKey = text(record(dashboardPeriod.month).key);
  const month = sourceDate(`${monthKey}-01`) ? monthKey : today?.slice(0, 7) || null;
  const daily = new Map<string, number>();
  for (const value of list(activity.daily)) {
    const item = record(value);
    const day = sourceDate(item.day);
    if (day && validCounter(item.total)) daily.set(day, item.total);
  }

  const hourlyToday = record(activity.hourly_today);
  const expectedDay = today;
  const newDay = sourceDate(hourlyToday.day);
  const legacyDay = sourceDate(activity.hourly_day);
  let buckets: unknown[] = [];
  let hourlyDay: string | null = null;
  let hourlyStatus: ActivityMetadata["hourlyStatus"] = "unavailable";
  if (features.activity_hourly === false) {
    hourlyStatus = "disabled";
  } else if (
    Array.isArray(hourlyToday.buckets) &&
    newDay !== null && (!expectedDay || newDay === expectedDay)
  ) {
    buckets = hourlyToday.buckets;
    hourlyDay = newDay || today;
  } else if (
    Array.isArray(activity.hourly) &&
    (!expectedDay || activity.hourly_day == null || legacyDay === expectedDay)
  ) {
    buckets = activity.hourly;
    hourlyDay = legacyDay || today;
  } else if (Array.isArray(hourlyToday.buckets) || Array.isArray(activity.hourly)) {
    hourlyStatus = "date-mismatch";
  }
  const hourly = new Map<number, number>();
  for (const value of buckets) {
    const item = record(value);
    if (
      typeof item.hour === "number" && Number.isInteger(item.hour) &&
      item.hour >= 0 && item.hour < 24 && validCounter(item.total)
    ) hourly.set(item.hour, item.total);
  }
  if (hourly.size) hourlyStatus = "ready";

  const rawCoverage = record(activity.coverage);
  const percent = optionalNumber(rawCoverage.coverage_percent);
  const coverage: ActivityCoverage | null = isRecord(activity.coverage)
    ? {
        firstSampleAt: sourceTimestamp(rawCoverage.first_sample_at),
        lastSampleAt: sourceTimestamp(rawCoverage.last_sample_at),
        expectedBuckets: sourceCounter(rawCoverage.expected_buckets),
        observedBuckets: sourceCounter(rawCoverage.observed_buckets),
        coveragePercent: percent !== null && percent >= 0 && percent <= 100 ? percent : null,
        attributionMode: optionalText(rawCoverage.attribution_mode),
        gapCount: sourceCounter(rawCoverage.gap_count),
        resetCount: sourceCounter(rawCoverage.reset_count),
        devices: list(rawCoverage.devices).filter(isRecord).map((device) => ({
          deviceId: text(device.device_id),
          firstSampleAt: sourceTimestamp(device.first_sample_at),
          lastSampleAt: sourceTimestamp(device.last_sample_at),
          expectedBuckets: sourceCounter(device.expected_buckets),
          observedBuckets: sourceCounter(device.observed_buckets),
          gapCount: sourceCounter(device.gap_count),
          resetCount: sourceCounter(device.reset_count),
        })),
      }
    : null;
  const metadata: ActivityMetadata = {
    timeZone,
    today,
    month,
    hourlyDay,
    hourlyStatus,
    dailyBasis: optionalText(activity.daily_day_basis),
    dailyMixedBasis: typeof activity.daily_mixed_basis === "boolean"
      ? activity.daily_mixed_basis : null,
    archiveCutoverDay: sourceDate(activity.daily_archive_cutover_day),
    coverage,
  };
  return {
    activity: [...daily].sort(([a], [b]) => a.localeCompare(b))
      .map(([day, totalTokens]) => ({ day, totalTokens })),
    hourly: [...hourly].sort(([a], [b]) => a - b)
      .map(([hour, totalTokens]) => ({ hour, totalTokens })),
    metadata,
  };
}

/** Pass API JSON, never credentials. Missing auxiliary data remains unavailable. */
function safeTimeZone(raw: string): string {
  return isValidTimeZone(raw) ? raw : "UTC";
}

const LIMIT_STATUS_NOTICE: Record<string, string | null> = {
  ok: null,
  disabled: null,
  notConfigured: null,
  unauthorized: "额度来源授权失效",
  rateLimited: "已达速率限制",
  sourceRateLimited: "额度查询被限流",
  unavailable: "额度来源暂不可用",
  error: "额度来源读取失败",
};

const PARTIAL_ERROR_NOTICE: Record<string, string> = {
  overview_stale: "数据源暂时不可用，正在显示上次总览。",
  history_unavailable: "官方历史记录暂时不可用，趋势可能不完整。",
  devices_badges_unavailable: "设备徽章暂时不可用。",
  activity_unavailable: "活动时间数据暂时不可用。",
  clients_json_corrupt: "日归档的客户端明细损坏。",
  models_json_corrupt: "日归档的模型明细损坏。",
};

function localDay(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function renewalParts(value: string | null | undefined) {
  const head = String(value ?? "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(head)) return null;
  const [year, month, day] = head.split("-").map(Number);
  const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (month < 1 || month > 12 || day < 1 || day > length) return null;
  return { year, month, day };
}

function renewalText(parts: { year: number; month: number; day: number }): string {
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

function addRenewalMonths(
  anchor: { year: number; month: number; day: number },
  monthsToAdd: number,
) {
  const total = anchor.year * 12 + (anchor.month - 1) + monthsToAdd;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { year, month, day: Math.min(anchor.day, length) };
}

/** Same schedule as hub/tm-core subscriptionDisplay.nextRenewalDate. */
export function nextRenewalDate(
  subscription: {
    kind?: string | null;
    autoRenew?: boolean | null;
    nextRenewalOverride?: string | null;
    startDate?: string | null;
    interval?: string | null;
    intervalCount?: number | null;
  },
  today = localDay(new Date()),
): string | null {
  if (String(subscription.kind || "").toLowerCase() === "topup") return null;
  if (subscription.autoRenew === false) return null;
  const override = renewalParts(subscription.nextRenewalOverride);
  const overrideText = override ? renewalText(override) : "";
  if (overrideText && overrideText >= today) return overrideText;
  const anchor = renewalParts(subscription.startDate);
  const todayParts = renewalParts(today);
  if (!anchor || !todayParts) return null;
  const interval = String(subscription.interval || "").trim().toLowerCase();
  const rawCount = Number(subscription.intervalCount);
  const count = Number.isFinite(rawCount)
    ? Math.max(1, Math.min(24, Math.round(rawCount)))
    : 1;
  const step = (interval === "year" ? 12 : 1) * count;
  const monthsElapsed =
    (todayParts.year - anchor.year) * 12 + (todayParts.month - anchor.month);
  let periods = Math.max(0, Math.floor(monthsElapsed / step));
  let candidate = renewalText(addRenewalMonths(anchor, periods * step));
  while (candidate < today) {
    periods += 1;
    candidate = renewalText(addRenewalMonths(anchor, periods * step));
  }
  while (periods > 0) {
    const previous = renewalText(addRenewalMonths(anchor, (periods - 1) * step));
    if (previous < today) break;
    periods -= 1;
    candidate = previous;
  }
  return candidate;
}

export function normalizeOverview(
  payload: unknown,
  extras: OverviewExtras = {},
): DashboardData {
  const extrasProvided = extras.complete === true;
  const root = record(payload);
  if (!isRecord(root.totals))
    throw new Error("服务器返回的用量格式无法识别，请检查服务版本。");
  const now = extras.now || new Date();
  const generatedAt = text(root.generated_at, now.toISOString());
  const features = Object.fromEntries(
    Object.entries(record(root.features)).filter(([, value]) => typeof value === "boolean"),
  ) as DashboardFeatures;
  const totals = record(root.totals);
  const normalizedPeriods = Object.fromEntries(
    periods.map((key) => [key, normalizePeriod(totals[key])]),
  ) as Record<PeriodKey, PeriodUsage>;
  // The official aggregate drops a period's whole modelThroughput once one
  // current device lacks it; the gateway rebuilds it from the devices that do
  // report timing and counts, per model, the devices that do not.
  const partialThroughput = record(root.model_throughput_partial);
  for (const key of periods) {
    const partial = record(partialThroughput[key]);
    if (normalizedPeriods[key].modelThroughput || !isRecord(partial.models)) continue;
    normalizedPeriods[key].modelThroughput = Object.fromEntries(Object.entries(partial.models)
      .filter(([, value]) => isRecord(value)).map(([id, value]) => [id, throughputCounters(value)]));
    normalizedPeriods[key].modelThroughputMissing = counterMap(partial.missingDevices) ?? {};
  }
  const trendModels = new Map(
    list(root.trend_models).map((value) => {
      const item = record(value);
      return [text(item.day), record(item.models)];
    }),
  );
  const dailyHistory = new Map(
    list(record(extras.history).items).map((value) => {
      const item = record(value);
      return [text(item.day), item];
    }),
  );
  const trend = list(root.trend)
    .map((value) => {
      const item = record(value);
      const totalTokens = count(item.total);
      const archive = dailyHistory.get(text(item.day));
      // Do not combine two different snapshots of the same day. The auxiliary
      // request may land after a new upload and must not alter overview totals.
      const matchingArchive =
        archive &&
        validCounter(item.total) &&
        validCounter(archive.tokens) &&
        archive.tokens === totalTokens
          ? archive
          : {};
      const models = Object.fromEntries(
        Object.entries(
          trendModels.get(text(item.day)) || record(matchingArchive.perModel),
        ).filter(([, amount]) => validCounter(amount)),
      ) as Record<string, number>;
      const daily: JsonRecord = { ...matchingArchive, ...item, totalTokens: item.total };
      const dailyCounters = [
        daily.outputTokens,
        daily.cacheReadTokens,
        daily.cacheWriteTokens,
        daily.unclassifiedTokens,
      ];
      const hasDailyComponents = dailyCounters.some(validCounter);
      // Reject explicit malformed counters before normalization can replace
      // them with zeros. Absent counters still allow recognized partial data.
      const validDailyComponents = dailyCounters.every(
        (value) => value === null || value === undefined || validCounter(value),
      );
      return {
        day: text(item.day),
        totalTokens,
        // count() also maps invalid/missing totals to zero, so retain evidence
        // from the source before normalization can erase the distinction.
        zeroUsageConfirmed: item.total === 0 && dailyCounters.every(
          (value) => value === 0 || value === null || value === undefined,
        ),
        costUsd:
          optionalNumber(item.costUsd) ??
          optionalNumber(matchingArchive.costUsd),
        models,
        components: hasDailyComponents && validDailyComponents
          ? normalizeComponents(daily, undefined, undefined, { preserveExplicitCacheZero: true })
          : null,
      };
    })
    .filter((point) => sourceDate(point.day) !== null)
    .sort((a, b) => a.day.localeCompare(b.day));
  const devices: Device[] = list(root.devices).map((value, index) => {
    const item = record(value);
    const diagnostic = record(
      list(root.diagnostics).find(
        (entry) => record(entry).deviceId === item.deviceId,
      ),
    );
    const lastSeen =
      optionalText(item.receivedAt) || optionalText(item.updatedAt);
    const parsed = lastSeen ? Date.parse(lastSeen) : NaN;
    const age = validCounter(item.ageMs)
      ? item.ageMs
      : Number.isFinite(parsed)
        ? Math.max(0, now.getTime() - parsed)
        : Infinity;
    const staleAfter = count(root.staleAfterMs) || 600_000;
    // Official stale already incorporates each device's upload interval.
    // In particular, a 30-minute uploader can remain fresh for 60 minutes.
    const uploadInterval = [600_000, 1_200_000, 1_800_000].includes(
      count(item.syncUploadIntervalMs),
    )
      ? count(item.syncUploadIntervalMs)
      : 0;
    const deviceStaleAfter = Math.max(staleAfter, uploadInterval * 2);
    const status: Device["status"] =
      typeof item.stale === "boolean"
        ? item.stale
          ? "offline"
          : "online"
        : age > Math.max(3_600_000, deviceStaleAfter)
          ? "offline"
          : age > deviceStaleAfter
            ? "delayed"
            : "online";
    return {
      id: text(item.deviceId, `device-${index}`),
      name: text(item.hostname, "未命名设备"),
      platform:
        text(item.osName) ||
        (
          { darwin: "macOS", win32: "Windows", linux: "Linux" } as Record<
            string,
            string
          >
        )[text(item.platform)] ||
        text(item.platform, "未知系统"),
      version: text(item.agentVersion, "未知版本"),
      osVersion: text(item.osVersion),
      runtime: text(item.agentRuntime),
      syncIntervalMs: optionalNumber(item.syncUploadIntervalMs),
      timeZone: text(
        record(record(root.period_windows_by_device)[text(item.deviceId)])
          .timeZone,
      ),
      projectsEnabled:
        typeof item.projectsEnabled === "boolean" ? item.projectsEnabled : null,
      historyAvailable:
        typeof item.historyAvailable === "boolean"
          ? item.historyAvailable
          : null,
      allTimeUnknown: item.allTimeTokensUnavailable === true,
      clientHealth: normalizeClientHealth(diagnostic),
      clientStatus: diagnosticText(diagnostic.clientStatus),
      wslStatus: diagnosticText(diagnostic.wslStatus),
      status,
      lastSeen,
      clients: list(item.trackedClients).filter(
        (entry): entry is string => typeof entry === "string",
      ),
      periods: Object.fromEntries(
        periods.map((key) => {
          const p = record(item[key]);
          return [
            key,
            {
              totalTokens: count(p.totalTokens),
              costUsd: optionalNumber(p.costUsd),
            },
          ];
        }),
      ) as Device["periods"],
    };
  });
  const quotas = list(root.limits).flatMap((value, index) => {
    const item = record(value);
    const balanceObject = record(item.balance);
    const balanceTranches = list(balanceObject.tranches).flatMap((value) => {
      const tranche = record(value);
      const amount = optionalNumber(tranche.amount);
      return amount === null ? [] : [{
        amount,
        currency: optionalText(tranche.currency),
        expiresAt: optionalText(tranche.expiresAt),
      }];
    });
    const balance =
      optionalNumber(item.balance) ??
      optionalNumber(balanceObject.remaining) ??
      optionalNumber(balanceObject.total) ??
      optionalNumber(balanceObject.value) ??
      optionalNumber(balanceObject.amount);
    const windows = [...list(item.windows)];
    if (
      !windows.length &&
      (optionalNumber(item.balanceUsd) !== null || balance !== null)
    )
      windows.push({ label: "账户余额", metric: "balance" });
    // An unavailable or unauthorized provider is still a connected source,
    // not an absent account. Retain a visibly unknown quota row.
    if (!windows.length) windows.push({ label: "使用额度", showMeter: false });
    return windows.map((window, wi): Quota => {
      const w = record(window);
      return {
        id: `${index}-${wi}`,
        groupId: `quota-account-${index}`,
        provider: text(item.provider, "other"),
        name: quotaProviderName(text(item.provider, "other"), text(item.source)),
        plan: text(item.planLabel),
        account: [
          ...new Set(
            [
              text(item.accountLabel),
              text(item.accountName),
              maskedEmail(item.accountEmail),
            ].filter(Boolean),
          ),
        ].join(" · "),
        label:
          text(w.label) ||
          text(w.name) ||
          text(w.window) ||
          text(w.kind, "使用额度"),
        kind: text(w.kind),
        metric: text(w.metric, "percentage"),
        limitId: optionalText(w.limitId),
        productId: optionalText(w.productId),
        additional: w.additional === true,
        boundaryKind: ["reset", "expiry", "mixed"].includes(text(w.boundaryKind))
          ? text(w.boundaryKind) as Quota["boundaryKind"]
          : null,
        resetDescription: optionalText(w.resetDescription),
        detail: optionalText(w.detail),
        usedPercent: validCounter(w.usedPercent)
          ? Math.min(100, w.usedPercent)
          : null,
        used: optionalNumber(w.used),
        remaining: optionalNumber(w.remaining),
        limit: optionalNumber(w.limit),
        balanceUsd: optionalNumber(item.balanceUsd),
        balance,
        balanceCurrency: optionalText(balanceObject.currency),
        balanceTranches,
        balanceDetails: {
          requestCount: optionalNumber(balanceObject.requestCount),
          quotaGroup: optionalText(balanceObject.quotaGroup),
          monthSpend: optionalNumber(balanceObject.monthSpend),
          allTimeSpend: optionalNumber(balanceObject.allTimeSpend),
          searchSpend: optionalNumber(balanceObject.searchSpend),
          fetchSpend: optionalNumber(balanceObject.fetchSpend),
          expiresAt: optionalText(balanceObject.expiresAt),
        },
        resetCredits: quotaResetCredits(item.resetCredits),
        adapterId: optionalText(item.adapterId),
        usageSummary: quotaUsageSummary(item.usageSummary),
        actionRequired: optionalText(item.actionRequired),
        sourceDevice:
          text(item.device) ||
          devices.find((device) => device.id === text(item.sourceDeviceId))
            ?.name ||
          "",
        resetsAt: optionalText(w.resetsAt),
        currency: optionalText(w.currency),
        showMeter: w.showMeter !== false,
        sourceStatus: text(item.status, "unknown"),
        stale: item.stale === true,
      };
    });
  });
  const subscriptions: Subscription[] = list(
    record(extras.subscriptions).subscriptions,
  ).map((value, index) => {
    const item = record(value);
    const topUps = list(item.topUps);
    const dates = topUps
      .map(
        (top) =>
          optionalText(record(top).date) ||
          optionalText(record(top).at) ||
          optionalText(record(top).createdAt),
      )
      .filter((date): date is string => date !== null)
      .sort();
    const amountMinor = optionalNumber(item.amountMinor);
    return {
      id: text(item.id, `subscription-${index}`),
      provider: text(item.provider, "other"),
      name: text(item.planName, "未命名订阅"),
      kind: item.kind === "topup" ? "topup" : "subscription",
      amount: amountMinor !== null ? amountMinor / 100 : null,
      currency: text(item.currency, "USD"),
      interval: text(item.interval, "month"),
      intervalCount: count(item.intervalCount) || 1,
      autoRenew: item.autoRenew !== false,
      renewsAt: nextRenewalDate(
        {
          kind: item.kind === "topup" ? "topup" : "subscription",
          autoRenew: item.autoRenew !== false,
          nextRenewalOverride: optionalText(item.nextRenewalOverride),
          startDate: optionalText(item.startDate),
          interval: text(item.interval, "month"),
          intervalCount: count(item.intervalCount) || 1,
        },
        localDay(now),
      ),
      startDate: optionalText(item.startDate),
      topUpTotal:
        Array.isArray(item.topUps) &&
        topUps.every((top) => optionalNumber(record(top).amountMinor) !== null)
          ? topUps.reduce<number>(
              (sum, top) => sum + (optionalNumber(record(top).amountMinor) ?? 0),
              0,
            ) / 100
          : null,
      latestTopUpAt: dates.at(-1) || null,
      binding: displayBinding(item.binding),
      topUps: Array.isArray(item.topUps)
        ? topUps.map((top, topIndex) => {
            const entry = record(top);
            const topAmount = optionalNumber(entry.amountMinor);
            return {
              id: text(entry.id, `topup-${topIndex}`),
              label:
                text(entry.label) ||
                text(entry.name) ||
                text(entry.title) ||
                (item.kind === "topup" ? "充值" : "加购"),
              date:
                optionalText(entry.date) ||
                optionalText(entry.at) ||
                optionalText(entry.createdAt),
              amount: topAmount !== null ? topAmount / 100 : null,
            };
          })
        : null,
      endDate: optionalText(item.endDate),
      note: text(item.note),
    };
  });
  const normalizeSessions = (source: unknown): Session[] => list(source).map((value, index) => {
    const item = record(value);
    const deviceId = text(item.deviceId);
    const client = text(item.client);
    const stableId =
      text(item.key) ||
      `${deviceId}:${client}:${text(item.sessionId, String(index))}`;
    const rawLive = record(item.liveActivity);
    const liveState = text(rawLive.state);
    const liveObservedAt = sourceTimestamp(rawLive.observedAt);
    const liveActivity: Session["liveActivity"] =
      ["running", "waiting", "idle", "unknown"].includes(liveState) &&
      liveObservedAt !== null
        ? {
            state: liveState as NonNullable<Session["liveActivity"]>["state"],
            observedAt: liveObservedAt,
          }
        : null;
    const rawCache = record(item.promptCache);
    const cacheObservedAt = sourceTimestamp(rawCache.observedAt);
    const cacheTtl = sourceCounter(rawCache.ttlSeconds);
    const promptCache: Session["promptCache"] =
      cacheObservedAt !== null &&
      cacheTtl !== null &&
      [300, 1800, 3600].includes(cacheTtl)
        ? { observedAt: cacheObservedAt, ttlSeconds: cacheTtl }
        : null;
    const zeroValuesUnconfirmed = item.zeroValuesUnconfirmed !== false;
    const title = typeof item.title === "string" && item.title.trim()
      ? Array.from(item.title.trim()).slice(0, 160).join("") : null;
    const sessionCounter = (value: unknown) => zeroValuesUnconfirmed && value === 0 ? null : sourceCounter(value);
    const sessionMoney = (value: unknown) => zeroValuesUnconfirmed && value === 0 ? null : optionalNumber(value);
    const reportedModelCosts = moneyMap(item.modelCosts);
    const modelCosts = reportedModelCosts && Object.fromEntries(Object.entries(reportedModelCosts).filter(([, value]) => !zeroValuesUnconfirmed || value !== 0));
    const hasUnconfirmedZeros = zeroValuesUnconfirmed && ([
      item.inputTokens, item.outputTokens, item.cacheReadTokens, item.cacheWriteTokens,
      item.reasoningTokens, item.messageCount, item.costUsd, item.contextTokens,
      item.contextWindow, item.timedOutputTokens, item.timedDurationMs, item.unpricedTokens,
      ...Object.values(reportedModelCosts ?? {}),
    ].some(value => value === 0));
    return {
      id: stableId,
      title,
      zeroValuesUnconfirmed,
      hasUnconfirmedZeros,
      sessionId: text(item.sessionId),
      nativeSessionId: optionalText(item.nativeSessionId),
      t3ThreadId: optionalText(item.t3ThreadId),
      modelTokens: counterMap(item.models),
      modelCosts,
      providers: counterMap(item.providers),
      projectId: optionalText(item.projectId),
      inputTokens: sessionCounter(item.inputTokens),
      outputTokens: sessionCounter(item.outputTokens),
      cacheReadTokens: sessionCounter(item.cacheReadTokens),
      cacheWriteTokens: sessionCounter(item.cacheWriteTokens),
      reasoningTokens: sessionCounter(item.reasoningTokens),
      messageCount: sessionCounter(item.messageCount),
      name:
        text(item.project) ||
        text(item.sessionId, "未命名会话"),
      project: text(item.project, "未归属项目"),
      client,
      deviceId,
      device:
        text(item.device) ||
        devices.find((device) => device.id === deviceId)?.name ||
        "未知设备",
      models: Object.keys(record(item.models)),
      totalTokens: count(item.tokens),
      costUsd: sessionMoney(item.costUsd),
      startedAt: optionalText(item.startedAt),
      lastUsedAt: optionalText(item.lastUsedAt),
      contextTokens: sessionCounter(item.contextTokens),
      contextWindow: sessionCounter(item.contextWindow),
      turnEnded: optionalBoolean(item.turnEnded),
      waitingForInput: optionalBoolean(item.waitingForInput),
      liveActivity,
      promptCache,
      unpricedTokens: sessionCounter(item.unpricedTokens),
      timedOutputTokens: sessionCounter(item.timedOutputTokens),
      timedDurationMs: sessionCounter(item.timedDurationMs),
      parentSessionId: optionalText(item.parentSessionId),
      parentClient: optionalText(item.parentClient),
      usageSource: optionalText(item.usageSource),
      usageCoverage: optionalText(item.usageCoverage),
      archived: optionalBoolean(item.archived),
      sessionKind: optionalText(item.sessionKind),
      reasoningEffort: optionalText(item.reasoningEffort),
      latestModel: optionalText(item.latestModel),
      deviceStale: optionalBoolean(item.deviceStale),
    };
  });
  const sessions = normalizeSessions(root.sessions);
  const sessionSource = record(root.sessions_by_period);
  const detailsSource = record(root.sessions_meta_by_period);
  const sessionsByPeriod = {
    today: Array.isArray(sessionSource.today) ? normalizeSessions(sessionSource.today) : sessions,
    month: Array.isArray(sessionSource.month) ? normalizeSessions(sessionSource.month) : [],
    allTime: [],
  };
  const sessionDetailsByPeriod = Object.fromEntries(periods.map((period) => {
    const meta = record(detailsSource[period]);
    const rows = sessionsByPeriod[period];
    const availability = period === "allTime" ? "unavailable" : ["available", "partial", "unavailable"].includes(text(meta.availability))
      ? meta.availability : rows.length ? "available" : "unavailable";
    return [period, {
      period, availability,
      reason: period === "allTime" ? "not-synced" : optionalText(meta.reason) || (rows.length ? null : "not-reported"),
      total: sourceCounter(meta.sessions_total), returned: rows.length,
      omitted: sourceCounter(meta.sessions_omitted_count),
      dashboardOmitted: sourceCounter(meta.dashboard_omitted_count),
      callDetailsAvailable: false, messageContentAvailable: false, toolEventsAvailable: false,
    }];
  })) as Record<PeriodKey, SessionPeriodDetails>;
  // An older gateway sends only the all-time list as `projects`; its today and
  // month are unreported, not empty.
  const projectSource = record(root.projects_by_period);
  const projectMeta = record(root.projects_meta_by_period);
  const projectsByPeriod = Object.fromEntries(periods.map((period) => {
    const rows = Array.isArray(projectSource[period]) ? projectSource[period]
      : period === "allTime" && Array.isArray(root.projects) ? root.projects : null;
    // Keyed by label, so a refresh that reorders projects keeps each row mounted.
    const seen = new Map<string, number>();
    const projects = list(rows).map(record).filter((item) => text(item.label))
      .map((item): ProjectUsage => {
        const name = text(item.label);
        const repeat = seen.get(name) ?? 0;
        seen.set(name, repeat + 1);
        return {
          id: repeat ? `${name}#${repeat}` : name,
          name,
          totalTokens: count(item.tokens),
          costUsd: optionalNumber(item.costUsd),
          unpricedTokens: validCounter(item.unpricedTokens) ? item.unpricedTokens : null,
          clients: counterMap(item.clients) ?? {},
          models: counterMap(item.models) ?? {},
          devices: list(item.devices).filter((device): device is string => typeof device === "string" && device.length > 0),
        };
      })
      .sort((a, b) => b.totalTokens - a.totalTokens);
    return [period, {
      reported: rows !== null,
      incomplete: record(projectMeta[period]).incomplete === true,
      projects,
    }];
  })) as Record<PeriodKey, ProjectPeriodUsage>;
  const providers: Provider[] = list(record(extras.providers).providers).map(
    (value) => {
      const item = record(value);
      const status = [
        "operational",
        "degraded",
        "maintenance",
        "outage",
      ].includes(text(item.status))
        ? (text(item.status) as Provider["status"])
        : "unknown";
      return {
        id: text(item.provider),
        name: text(item.name) || providerName(text(item.provider)),
        status,
        description: text(item.description),
        checkedAt: optionalText(item.checked_at),
        stale: item.stale === true,
        url: optionalText(item.url),
      };
    },
  );
  const activityData = normalizeActivity(root, features);
  const notices: string[] = [];
  let hasSpecificPartialNotice = false;
  if (Array.isArray(root.partial_errors)) {
    for (const item of root.partial_errors) {
      const code =
        typeof item === "string" ? item : text(record(item).code);
      if (code && PARTIAL_ERROR_NOTICE[code]) {
        notices.push(PARTIAL_ERROR_NOTICE[code]);
        hasSpecificPartialNotice = true;
      }
    }
  }
  if (root.partial === true && !hasSpecificPartialNotice)
    notices.push("部分辅助数据暂不可用，用量总计仍来自设备上报。");
  if (root.snapshot_degraded === true)
    notices.push("历史快照同步延迟，趋势可能尚未更新。");
  const forwarding = count(root.forwarding_outbox);
  const pendingSnapshots = Math.max(0, count(root.pending_outbox) - forwarding);
  if (forwarding > 0)
    notices.push(`还有 ${forwarding.toLocaleString("zh-CN")} 条上报等待服务恢复后确认，历史记录可能暂未更新。`);
  if (pendingSnapshots > 0)
    notices.push(`还有 ${pendingSnapshots.toLocaleString("zh-CN")} 条快照等待同步，历史记录可能尚未更新。`);
  const expired = count(root.expired_unconfirmed_outbox);
  if (expired > 0)
    notices.push(`有 ${expired.toLocaleString("zh-CN")} 条较早的上报未能完成同步，历史记录可能存在缺口。`);
  if (root.stale === true || root.stale_data === true)
    notices.push("当前显示的是上一次数据，可能已经过期。");
  if (normalizedPeriods.today.components.partial)
    notices.push("已保留可识别的缓存与输出，其余用量列为未分类。");
  if (
    normalizedPeriods.today.components.known &&
    !normalizedPeriods.today.components.complete
  )
    notices.push("今日组件合计与总量不一致，缓存占比暂不显示。");
  if (
    record(root.sessions_meta).session_details_incomplete === true ||
    root.sessions_omitted === true
  )
    notices.push("会话记录不完整，仅展示已捕获的会话明细。");
  for (const item of list(root.limits).map(record)) {
    if (item.stale === true)
      notices.push(
        `${providerName(text(item.provider))} 额度尚未刷新，保留上一次上报。`,
      );
    else if (typeof item.status === "string") {
      const mapped = Object.hasOwn(LIMIT_STATUS_NOTICE, item.status)
        ? LIMIT_STATUS_NOTICE[item.status]
        : "额度状态暂时无法识别，等待同步";
      if (mapped)
        notices.push(`${providerName(text(item.provider))} ${mapped}。`);
    }
  }
  for (const provider of providers) {
    if (provider.stale)
      notices.push(`${provider.name} 服务状态尚未刷新，正在显示上一次查询结果。`);
  }
  if (
    extrasProvided &&
    extras.subscriptions === undefined &&
    features.subscriptions !== false
  )
    notices.push("未载入订阅清单。");
  if (
    extrasProvided &&
    extras.providers === undefined &&
    features.provider_status !== false
  )
    notices.push("未载入服务商状态。");
  return {
    mode: "live",
    generatedAt,
    timeZone: safeTimeZone(text(root.dashboard_time_zone, "UTC")),
    periods: normalizedPeriods,
    trend,
    devices,
    quotas,
    subscriptions,
    subscriptionsUpdatedAt: optionalText(
      record(extras.subscriptions).updated_at,
    ),
    sessions,
    sessionsByPeriod,
    sessionDetailsByPeriod,
    projectsByPeriod,
    providers,
    notices,
    features,
    activity: activityData.activity,
    hourly: activityData.hourly,
    activityMetadata: activityData.metadata,
    calendar: normalizeCalendar(extras.calendar),
  };
}

const DAY = DAY_MS;
const cents = (value: number): number => Math.round(value * 100) / 100;
const DEMO_MODELS = [
  {
    id: "gpt-6-astra",
    client: "codex",
    weight: 0.47,
    read: 0.94,
    write: 0,
    output: 0.012,
    unknown: 0,
    rate: 0.65,
  },
  {
    id: "claude-sonnet-4-6",
    client: "claude",
    weight: 0.24,
    read: 0.76,
    write: 0.055,
    output: 0.035,
    unknown: 0,
    rate: 1.25,
  },
  {
    id: "claude-opus-4-6",
    client: "claude",
    weight: 0.13,
    read: 0.72,
    write: 0.07,
    output: 0.05,
    unknown: 0,
    rate: 3.15,
  },
  {
    id: "gemini-2.5-flash",
    client: "cursor",
    weight: 0.07,
    read: 0,
    write: 0,
    output: 0,
    unknown: 1,
    rate: 0.38,
  },
  {
    id: "grok-bot-default",
    client: "cursor",
    weight: 0.04,
    read: 0,
    write: 0,
    output: 0,
    unknown: 1,
    rate: 1.08,
  },
  {
    id: "muse-spark-1",
    client: "cursor",
    weight: 0.03,
    read: 0,
    write: 0,
    output: 0,
    unknown: 1,
    rate: 0.42,
  },
  {
    id: "muse spark",
    client: "cursor",
    weight: 0.02,
    read: 0,
    write: 0,
    output: 0,
    unknown: 1,
    rate: 0.42,
  },
];

/** Synthetic projects: shares of each period and their model mix. The last
 * one comes from an older client, so part of it has no model breakdown. The
 * rest of every period's usage carries no project, like unlabelled sessions. */
const DEMO_PROJECTS = [
  { name: "Cloud Monitor", share: 0.36, devices: [0, 1], models: { "gpt-6-astra": 0.58, "claude-sonnet-4-6": 0.27, "claude-opus-4-6": 0.15 } },
  { name: "Workspace", share: 0.22, devices: [0], models: { "claude-sonnet-4-6": 0.52, "claude-opus-4-6": 0.31, "gpt-6-astra": 0.17 } },
  { name: "Design system", share: 0.13, devices: [1], models: { "gemini-2.5-flash": 0.46, "gpt-6-astra": 0.34, "claude-sonnet-4-6": 0.12, "grok-bot-default": 0.08 } },
  { name: "Release tooling", share: 0.07, devices: [1], models: { "gpt-6-astra": 0.4, "claude-opus-4-6": 0.18 } },
];

function demoProjects(period: PeriodUsage, deviceNames: string[]): ProjectUsage[] {
  return DEMO_PROJECTS.map((project, index) => {
    const totalTokens = Math.round(period.totalTokens * project.share);
    const mix = Object.entries(project.models);
    const covered = mix.reduce((sum, [, share]) => sum + share, 0);
    const models: Record<string, number> = {};
    const clients: Record<string, number> = {};
    for (const [id, share] of mix) {
      models[id] = Math.floor(totalTokens * share);
      // Tools are known for the whole project even where models are not.
      const client = DEMO_MODELS.find((model) => model.id === id)?.client ?? "codex";
      clients[client] = (clients[client] || 0) + Math.floor(totalTokens * share / covered);
    }
    // Rounding leftovers go to the largest part, so only the older client's
    // project has usage without a model.
    const leftover = (parts: Record<string, number>) =>
      totalTokens - Object.values(parts).reduce((sum, value) => sum + value, 0);
    clients[Object.keys(clients)[0]] += leftover(clients);
    if (covered === 1) models[mix[0][0]] += leftover(models);
    return {
      id: `demo-project-${index}`,
      name: project.name,
      totalTokens,
      costUsd: cents((period.costUsd || 0) * project.share),
      unpricedTokens: null,
      clients,
      models,
      devices: project.devices.map((device) => deviceNames[device]),
    };
  });
}

function demoPeriod(total: number): PeriodUsage {
  const raw: JsonRecord = {
    totalTokens: total,
    costUsd: 0,
    capabilities: { tokenComponents: false },
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    unclassifiedTokens: 0,
    clientModels: {},
    clientModelCosts: {},
  };
  for (const kind of ["model", "client"])
    for (const suffix of [
      "s",
      "Costs",
      "Outputs",
      "CacheReads",
      "CacheWrites",
      "UnclassifiedTokens",
    ])
      raw[kind + suffix] = {};
  let remainder = total;
  DEMO_MODELS.forEach((model, index) => {
    const tokens =
      index === DEMO_MODELS.length - 1
        ? remainder
        : Math.round(total * model.weight);
    remainder -= tokens;
    const cost = cents((tokens / 1_000_000) * model.rate);
    for (const [key, value] of [
      ["clientModels", tokens],
      ["clientModelCosts", cost],
    ] as const) {
      const rows = record(raw[key]);
      if (!isRecord(rows[model.client])) rows[model.client] = {};
      record(rows[model.client])[model.id] = value;
    }
    const values = {
      s: tokens,
      Costs: cost,
      Outputs: Math.round(tokens * model.output),
      CacheReads: Math.round(tokens * model.read),
      CacheWrites: Math.round(tokens * model.write),
      UnclassifiedTokens: Math.round(tokens * model.unknown),
    };
    for (const [suffix, value] of Object.entries(values)) {
      record(raw["model" + suffix])[model.id] = value;
      const clients = record(raw["client" + suffix]);
      clients[model.client] =
        suffix === "Costs"
          ? cents(count(clients[model.client]) + value)
          : count(clients[model.client]) + value;
    }
    raw.costUsd = cents(count(raw.costUsd) + cost);
    for (const [target, suffix] of [
      ["outputTokens", "Outputs"],
      ["cacheReadTokens", "CacheReads"],
      ["cacheWriteTokens", "CacheWrites"],
      ["unclassifiedTokens", "UnclassifiedTokens"],
    ])
      raw[target] = count(raw[target]) + values[suffix as keyof typeof values];
  });
  return normalizePeriod(raw);
}

function sumDemoPeriods(items: PeriodUsage[]): PeriodUsage {
  const sum = demoPeriod(0);
  sum.costUsd = 0;
  const mergeEntities = (key: "models" | "clients") => {
    const merged = new Map<string, UsageEntity>();
    for (const period of items)
      for (const entity of period[key]) {
        const existing = merged.get(entity.id);
        if (!existing) merged.set(entity.id, structuredClone(entity));
        else {
          existing.totalTokens += entity.totalTokens;
          existing.costUsd = cents(
            (existing.costUsd || 0) + (entity.costUsd || 0),
          );
          for (const component of [
            "input",
            "output",
            "cacheRead",
            "cacheWrite",
            "unclassified",
          ] as const)
            existing.components[component] += entity.components[component];
          existing.components.cacheRate = existing.components.cacheReadKnown
            ? existing.components.cacheRead / existing.totalTokens
            : null;
        }
      }
    return [...merged.values()].sort((a, b) => b.totalTokens - a.totalTokens);
  };
  sum.models = mergeEntities("models");
  sum.clients = mergeEntities("clients");
  for (const key of ["clientModels", "clientModelCosts"] as const) {
    const merged: Record<string, Record<string, number>> = {};
    for (const period of items)
      for (const [client, row] of Object.entries(period[key] || {})) {
        merged[client] ||= {};
        for (const [model, amount] of Object.entries(row)) {
          const value = (merged[client][model] || 0) + amount;
          merged[client][model] =
            key === "clientModelCosts" ? cents(value) : value;
        }
      }
    sum[key] = merged;
  }
  sum.totalTokens = items.reduce((total, item) => total + item.totalTokens, 0);
  sum.costUsd = cents(
    items.reduce((total, item) => total + (item.costUsd || 0), 0),
  );
  for (const key of [
    "input",
    "output",
    "cacheRead",
    "cacheWrite",
    "unclassified",
  ] as const)
    sum.components[key] = items.reduce(
      (total, item) => total + item.components[key],
      0,
    );
  sum.components.known = sum.totalTokens > 0;
  sum.components.complete = true;
  sum.components.partial = sum.components.unclassified > 0;
  sum.components.cacheReadKnown = true;
  sum.components.cacheWriteKnown = true;
  sum.components.cacheRate =
    sum.totalTokens > 0 ? sum.components.cacheRead / sum.totalTokens : null;
  return sum;
}

/** Deterministic, anonymous sample; dates follow the browser's local day.
 *  This is the single demo source for the web panel.
 *  `refreshes` adds a little usage to today, so each demo refresh shows new numbers. */
/** Demo History: the 90 recent days plus about a year and a half of older
 * ones, with idle days left out the way real History leaves them out. */
function demoCalendar(recent: { day: string; totalTokens: number; costUsd: number | null }[], anchor: Date): HistoryCalendar {
  const older = Array.from({ length: 560 }, (_, index) => {
    const day = new Date(anchor.getTime() - (recent.length + 559 - index) * DAY).toISOString().slice(0, 10);
    const weekend = [0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay());
    const idle = index % 29 < 2 || (weekend && index % 3 === 0);
    const weight = 0.22 + index / 1500 + Math.sin(index * 0.83) * 0.09 + Math.sin(index * 0.19) * 0.12;
    const totalTokens = Math.round(52_000_000 * weight * (weekend ? 0.55 : 1));
    return idle ? null : { day, totalTokens, costUsd: cents((totalTokens / 1_000_000) * 1.9) };
  }).filter((row): row is NonNullable<typeof row> => row !== null);
  const rows = [...older, ...recent].filter((row) => row.totalTokens > 0);
  let run = 0;
  let longestStreak = 0;
  let previous = "";
  for (const row of rows) {
    const follows = previous !== "" && Date.parse(`${row.day}T12:00:00Z`) - Date.parse(`${previous}T12:00:00Z`) === DAY;
    run = follows ? run + 1 : 1;
    longestStreak = Math.max(longestStreak, run);
    previous = row.day;
  }
  const days = rows.map((row) => ({ ...row, activeTimeMs: Math.round(row.totalTokens / 9_500) * 1000 }));
  return {
    complete: true,
    incompleteDevices: null,
    days,
    summary: {
      totalTokens: days.reduce((sum, row) => sum + row.totalTokens, 0),
      totalCostUsd: cents(days.reduce((sum, row) => sum + (row.costUsd ?? 0), 0)),
      activeDays: days.length,
      currentStreak: run,
      longestStreak,
      peakDayTokens: days.reduce((most, row) => Math.max(most, row.totalTokens), 0),
      activeTimeMs: days.reduce((sum, row) => sum + row.activeTimeMs, 0),
      favoriteModel: DEMO_MODELS[0].id,
    },
  };
}

export function createDemoData(now = new Date(), refreshes = 0, timeZone = browserTimeZone()): DashboardData {
  const zone = safeTimeZone(timeZone);
  const today = dayKeyZoned(now, zone) ?? "";
  const calendarDay = new Date(`${today}T12:00:00Z`);
  const history = Array.from({ length: 90 }, (_, index) => {
    const offset = 89 - index;
    const day = new Date(calendarDay.getTime() - offset * DAY).toISOString().slice(0, 10);
    const weekend = [0, 6].includes(new Date(day + "T12:00:00Z").getUTCDay());
    const weight =
      0.52 +
      index / 150 +
      Math.sin(index * 1.17) * 0.14 +
      Math.sin(index * 0.31) * 0.2;
    const tokens =
      offset === 0
        ? 74_369_365 + refreshes * 413_700
        : Math.round(66_000_000 * weight * (weekend ? 0.63 : 1));
    return { day, period: demoPeriod(tokens) };
  });
  const todayPeriod = history[history.length - 1].period;
  const month = sumDemoPeriods(
    history
      .filter((item) => item.day.slice(0, 7) === today.slice(0, 7))
      .map((item) => item.period),
  );
  const allTime = sumDemoPeriods(history.map((item) => item.period));
  const allPeriods = { today: todayPeriod, month, allTime };
  // Synthetic detail fixtures live exclusively inside createDemoData.
  for (const period of Object.values(allPeriods)) {
    period.modelThroughput = Object.fromEntries(period.models.map((model, index) => [model.id, {
      timedTokens: model.totalTokens,
      timedOutputTokens: model.components.output,
      timedDurationMs: Math.round(model.components.output / (42 + index * 9) * 1000),
    }]));
    period.throughput = Object.values(period.modelThroughput).reduce<ThroughputCounters>((sum, value) => ({
      timedTokens: (sum.timedTokens ?? 0) + (value.timedTokens ?? 0),
      timedOutputTokens: (sum.timedOutputTokens ?? 0) + (value.timedOutputTokens ?? 0),
      timedDurationMs: (sum.timedDurationMs ?? 0) + (value.timedDurationMs ?? 0),
    }), {timedTokens: 0, timedOutputTokens: 0, timedDurationMs: 0});
  }
  const deviceDefinitions = [
    {
      id: "demo-mac",
      name: "MacBook Pro",
      platform: "macOS",
      version: "0.54.0",
      status: "online" as const,
      age: 28_000,
      clients: ["Codex", "Claude Code", "Cursor"],
      share: 0.73,
    },
    {
      id: "demo-workstation",
      name: "Studio workstation",
      platform: "Windows 11",
      version: "0.54.0",
      status: "online" as const,
      age: 142_000,
      clients: ["Codex", "Claude Code"],
      share: 0.24,
    },
    {
      id: "demo-linux",
      name: "Build server",
      platform: "Ubuntu",
      version: "0.53.2",
      status: "offline" as const,
      age: 9_660_000,
      clients: ["Codex"],
      share: 0.03,
    },
  ];
  const remaining = structuredClone(allPeriods);
  const devices: Device[] = deviceDefinitions.map((device, index) => ({
    id: device.id,
    name: device.name,
    platform: device.platform,
    version: device.version,
    osVersion: ["15.5", "24H2", "24.04 LTS"][index],
    runtime: index === 2 ? "service" : "desktop",
    syncIntervalMs: index === 2 ? 600_000 : 300_000,
    timeZone: zone,
    projectsEnabled: index !== 2,
    historyAvailable: true,
    clientHealth: device.clients.map((name) => ({
      name,
      version:
        name === "Codex"
          ? "0.88.0"
          : name === "Claude Code"
            ? "2.1.1"
            : "1.5.3",
      state: index === 2 ? "stale" : "healthy",
      level: index === 2 ? ("warning" as const) : ("ok" as const),
      observedAt: new Date(now.getTime() - device.age).toISOString(),
    })),
    wslStatus: index === 1 ? "正常运行 · Ubuntu 24.04" : "",
    status: device.status,
    lastSeen: new Date(now.getTime() - device.age).toISOString(),
    clients: device.clients,
    periods: Object.fromEntries(
      periods.map((key) => {
        const totalTokens =
          index === 2
            ? remaining[key].totalTokens
            : Math.round(allPeriods[key].totalTokens * device.share);
        const costUsd =
          index === 2
            ? cents(remaining[key].costUsd || 0)
            : cents((allPeriods[key].costUsd || 0) * device.share);
        remaining[key].totalTokens -= totalTokens;
        remaining[key].costUsd = cents((remaining[key].costUsd || 0) - costUsd);
        return [key, { totalTokens, costUsd }];
      }),
    ) as Device["periods"],
  }));
  const relative = (ms: number) => new Date(now.getTime() + ms).toISOString();
  const quota = (
    id: string,
    provider: string,
    plan: string,
    label: string,
    usedPercent: number,
    resetsIn: number,
  ): Quota => ({
    id,
    groupId: `demo-account-${provider}`,
    provider,
    name: providerName(provider),
    plan,
    account: "示例个人账户 · de***@example.invalid",
    sourceDevice: provider === "cursor" ? "Studio workstation" : "MacBook Pro",
    label,
    metric: "percentage",
    usedPercent,
    used: null,
    remaining: null,
    limit: null,
    balanceUsd: null,
    resetsAt: relative(resetsIn),
    sourceStatus: "ok",
    stale: false,
    showMeter: true,
  });
  const sessionNames = [
    "重构工作区导航",
    "梳理缓存与用量组成",
    "设备同步检查",
    "优化移动端布局",
    "整理组件规范",
    "回归测试与问题修复",
    "趋势图交互",
    "改进异常提示",
  ];
  const sessions: Session[] = sessionNames.map((name, index) => {
    const model = DEMO_MODELS[index % 3];
    const totalTokens = [
      2_810_400, 1_642_820, 961_730, 824_510, 633_440, 451_680, 328_920,
      217_550,
    ][index];
    return {
      id: `demo-session-${index}`,
      zeroValuesUnconfirmed: false,
      hasUnconfirmedZeros: false,
      sessionId: `demo-session-${index}`,
      modelTokens: { [model.id]: totalTokens },
      title: name,
      name,
      project: ["Cloud Monitor", "Workspace", "Design system"][index % 3],
      client: model.client,
      deviceId: devices[index % 2].id,
      device: devices[index % 2].name,
      models: [model.id],
      totalTokens,
      costUsd: cents((totalTokens / 1_000_000) * model.rate),
      startedAt: relative(-(index * 39 + 45) * 60_000),
      lastUsedAt: relative(-(index * 39 + 3) * 60_000),
    };
  });
  sessions.forEach((session, index) => {
    if (index === 2) return; // Deliberately missing components, context and timing.
    const output = Math.round(session.totalTokens * 0.12);
    const cacheRead = Math.round(session.totalTokens * 0.61);
    const cacheWrite = Math.round(session.totalTokens * 0.04);
    Object.assign(session, {
      inputTokens: session.totalTokens - output - cacheRead - cacheWrite,
      outputTokens: output, cacheReadTokens: cacheRead, cacheWriteTokens: cacheWrite,
      reasoningTokens: index % 3 === 0 ? Math.round(output * 0.45) : 0,
      messageCount: 8 + index * 3, modelCosts: { [session.models[0]]: session.costUsd ?? 0 },
      contextTokens: index === 1 ? 208000 : 146000, contextWindow: 200000,
      timedOutputTokens: output, timedDurationMs: Math.round(output / (48 + index) * 1000),
      turnEnded: index > 1, deviceStale: false, latestModel: session.models[0],
      usageSource: "local-transcript", usageCoverage: "observed-only",
      unpricedTokens: index === 4 ? 1200 : 0,
    });
  });
  const mixed = sessions[1];
  const firstShare = Math.round(mixed.totalTokens * 0.65);
  mixed.models = [DEMO_MODELS[0].id, DEMO_MODELS[1].id];
  mixed.modelTokens = { [mixed.models[0]]: firstShare, [mixed.models[1]]: mixed.totalTokens - firstShare };
  mixed.modelCosts = Object.fromEntries(mixed.models.map((id, index) => [id, cents((mixed.modelTokens?.[id] ?? 0) / 1_000_000 * DEMO_MODELS[index].rate)]));
  mixed.costUsd = cents(Object.values(mixed.modelCosts).reduce((sum, cost) => sum + cost, 0));
  const monthSessions = sessions.map(session => ({
    ...session, totalTokens: session.totalTokens * 3,
    costUsd: session.costUsd === null ? null : cents(session.costUsd * 3),
    modelTokens: session.modelTokens ? Object.fromEntries(Object.entries(session.modelTokens).map(([id, amount]) => [id, amount * 3])) : undefined,
    modelCosts: session.modelCosts ? Object.fromEntries(Object.entries(session.modelCosts).map(([id, amount]) => [id, cents(amount * 3)])) : undefined,
    ...Object.fromEntries((["inputTokens", "outputTokens", "cacheReadTokens", "cacheWriteTokens", "reasoningTokens", "messageCount", "timedOutputTokens", "timedDurationMs", "unpricedTokens"] as const)
      .filter(field => typeof session[field] === "number").map(field => [field, (session[field] as number) * 3])),
  }));
  const sessionsByPeriod = { today: sessions, month: monthSessions, allTime: [] };
  const sessionDetailsByPeriod = Object.fromEntries(periods.map(period => [period, {
    period, availability: period === "allTime" ? "unavailable" : "available",
    reason: period === "allTime" ? "not-synced" : null,
    total: sessionsByPeriod[period].length, returned: sessionsByPeriod[period].length, omitted: 0, dashboardOmitted: 0,
    callDetailsAvailable: false, messageContentAvailable: false, toolEventsAvailable: false,
  }])) as Record<PeriodKey, SessionPeriodDetails>;
  // The build server has project statistics off but all-time usage, which
  // upstream counts as an incomplete all-time breakdown.
  const projectsByPeriod = Object.fromEntries(periods.map(period => [period, {
    reported: true, incomplete: period === "allTime",
    projects: demoProjects(allPeriods[period], devices.map(device => device.name)),
  }])) as Record<PeriodKey, ProjectPeriodUsage>;
  const localHour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(now),
  );
  const hourlyWeights = Array.from({ length: 24 }, (_, hour) =>
    hour <= localHour ? 1 + Math.pow(Math.sin((hour + 1) * 0.47), 2) * 3 : 0,
  );
  const weightTotal = hourlyWeights.reduce((sum, weight) => sum + weight, 0);
  let hourlyRemaining = todayPeriod.totalTokens;
  const hourly = hourlyWeights.map((weight, hour) => {
    const totalTokens =
      hour === localHour
        ? hourlyRemaining
        : Math.round((todayPeriod.totalTokens * weight) / weightTotal);
    hourlyRemaining -= totalTokens;
    return { hour, totalTokens };
  });
  return {
    mode: "demo",
    generatedAt: now.toISOString(),
    timeZone: zone,
    features: {
      trend_models: true,
      activity_hourly: true,
      subscriptions: true,
      provider_status: true,
      history_daily: true,
      history_calendar: true,
    },
    calendar: demoCalendar(history.map(({ day, period }) => ({
      day, totalTokens: period.totalTokens, costUsd: period.costUsd,
    })), calendarDay),
    activityMetadata: {
      timeZone: zone,
      today,
      month: today.slice(0, 7),
      hourlyDay: today,
      hourlyStatus: "ready",
      dailyBasis: "dashboard-time-zone",
      dailyMixedBasis: false,
      archiveCutoverDay: null,
      coverage: null,
    },
    periods: allPeriods,
    devices,
    sessions,
    sessionsByPeriod,
    sessionDetailsByPeriod,
    projectsByPeriod,
    trend: history.slice(-30).map(({ day, period }) => ({
      day,
      totalTokens: period.totalTokens,
      costUsd: period.costUsd,
      components: { ...period.components },
      models: Object.fromEntries(
        period.models.map((model) => [model.id, model.totalTokens]),
      ),
    })),
    activity: history.map(({ day, period }) => ({
      day,
      totalTokens: period.totalTokens,
    })),
    hourly,
    quotas: [
      quota(
        "codex-session",
        "openai",
        "Codex Pro",
        "5 小时窗口",
        38,
        132 * 60_000,
      ),
      quota("codex-week", "openai", "Codex Pro", "7 天窗口", 61, 4 * DAY),
      quota(
        "claude-session",
        "anthropic",
        "Claude Max",
        "5 小时窗口",
        27,
        194 * 60_000,
      ),
      quota("claude-week", "anthropic", "Claude Max", "7 天窗口", 62, 3 * DAY),
      {
        ...quota(
          "cursor-month",
          "cursor",
          "Cursor Pro",
          "月度额度",
          24,
          19 * DAY,
        ),
        balanceUsd: 30.84,
      },
      {
        ...quota(
          "cursor-extra",
          "cursor",
          "Cursor Pro",
          "按量支出",
          0,
          19 * DAY,
        ),
        balanceUsd: 30.84,
        metric: "spend",
        usedPercent: null,
        used: 6.4,
        limit: 50,
        currency: "USD",
        showMeter: false,
      },
      // One account, two products: a weekly Go allowance and a Zen balance.
      { ...quota("opencode-go", "opencode", "OpenCode", "7 天窗口", 44, 5 * DAY), productId: "go" },
      {
        ...quota("opencode-zen", "opencode", "OpenCode", "余额", 0, 0),
        productId: "zen",
        metric: "credits",
        usedPercent: null,
        remaining: 12.4,
        currency: "USD",
        showMeter: false,
        resetsAt: null,
      },
    ],
    subscriptionsUpdatedAt: now.toISOString(),
    subscriptions: [
      {
        id: "demo-sub-codex",
        provider: "openai",
        name: "Codex Pro",
        kind: "subscription",
        amount: 200,
        currency: "USD",
        interval: "month",
        intervalCount: 1,
        autoRenew: true,
        renewsAt: relative(14 * DAY).slice(0, 10),
        startDate: relative(-76 * DAY).slice(0, 10),
        binding: "示例个人账户 · de***@example.invalid · demo-a…",
        topUps: [
          {
            id: "demo-codex-top-1",
            label: "额外额度",
            date: relative(-18 * DAY).slice(0, 10),
            amount: 20,
          },
          {
            id: "demo-codex-top-2",
            label: "补充额度",
            date: relative(-5 * DAY).slice(0, 10),
            amount: 15,
          },
        ],
        latestTopUpAt: relative(-5 * DAY).slice(0, 10),
        topUpTotal: 35,
      },
      {
        id: "demo-sub-claude",
        provider: "anthropic",
        name: "Claude Max",
        kind: "subscription",
        amount: 100,
        currency: "USD",
        interval: "month",
        intervalCount: 1,
        autoRenew: true,
        renewsAt: relative(8 * DAY).slice(0, 10),
        startDate: relative(-82 * DAY).slice(0, 10),
        binding: "示例工作账户 · wo***@example.invalid · demo-b…",
        topUps: [],
        topUpTotal: 0,
      },
      {
        id: "demo-sub-cursor",
        provider: "cursor",
        name: "Cursor Pro",
        kind: "subscription",
        amount: 20,
        currency: "USD",
        interval: "month",
        intervalCount: 1,
        autoRenew: true,
        renewsAt: relative(19 * DAY).slice(0, 10),
        startDate: relative(-71 * DAY).slice(0, 10),
        binding: "示例开发账户 · co***@example.invalid · demo-c…",
        topUps: [
          {
            id: "demo-cursor-top-1",
            label: "按量额度",
            date: relative(-9 * DAY).slice(0, 10),
            amount: 10,
          },
        ],
        latestTopUpAt: relative(-9 * DAY).slice(0, 10),
        topUpTotal: 10,
      },
    ],
    providers: ["openai", "anthropic", "cursor"].map((id) => ({
      id,
      name: providerName(id),
      status: "operational",
      description: "所有系统运行正常 · 示例状态",
      checkedAt: now.toISOString(),
      stale: false,
      url: null,
    })),
    notices: [
      "当前为本地设计预览，所有用量、订阅价格和服务状态均为虚构示例。",
    ],
  };
}
