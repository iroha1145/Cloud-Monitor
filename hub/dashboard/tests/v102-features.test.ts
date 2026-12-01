import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { loadDashboard, isAuthFailure } from "../src/api.ts";
import { createDemoData, normalizeCalendar, normalizeOverview } from "../src/data.ts";
import { sessionActivity } from "../src/session-presentation.ts";
import { quotaProductName } from "../src/vendors.ts";

const require = createRequire(import.meta.url);
const fixture = require("./fixtures/overview.json");
const original = globalThis.fetch;
const calendarBody = {
  schema_version: 1, day_basis: "device-local", complete: true, coverage: "all-time",
  summary: { activeDays: 2, longestStreak: 1, totalTokens: 12, totalCostUsd: 0.5, favoriteModel: "opus-4.5" },
  days: [{ day: "2026-03-02", tokens: 7, costUsd: 0.3 }, { day: "2024-11-30", tokens: 5, activeTimeMs: 60000 }],
};

test("v0.88–v0.102 fields reach the dashboard model", () => {
  const data = normalizeOverview({
    totals: {},
    devices: [
      { deviceId: "a", hostname: "A", allTimeTokensUnavailable: true, allTime: { totalTokens: 0 } },
      { deviceId: "b", hostname: "B", allTime: { totalTokens: 9 } },
    ],
    sessions: [
      { deviceId: "a", client: "codex", sessionId: "s1", tokens: 10, latestModel: "gpt-5.2" },
      { deviceId: "a", client: "codex", sessionId: "s2", tokens: 10, latestModel: null },
    ],
    limits: [{
      provider: "deepseek", status: "ok",
      balance: { amount: 12, currency: "CNY", monthSpend: 3, searchSpend: 0.4, fetchSpend: 0.1 },
      windows: [
        { label: "Weekly", kind: "weekly", usedPercent: 10, productId: "go" },
        { label: "Daily", kind: "daily", usedPercent: 10 },
      ],
    }],
  });
  assert.deepEqual(data.devices.map((device) => device.allTimeUnknown), [true, false]);
  assert.deepEqual(data.sessions.map((session) => session.latestModel), ["gpt-5.2", null]);
  assert.deepEqual(data.quotas.map((quota) => quota.productId), ["go", null]);
  assert.equal(data.quotas[0].balanceDetails?.searchSpend, 0.4);
  assert.equal(data.quotas[0].balanceDetails?.fetchSpend, 0.1);
  // No calendar was read: the year view stays off rather than showing an empty one.
  assert.equal(data.calendar, null);
});

test("the calendar keeps valid days in order and marks a partial one", () => {
  const calendar = normalizeCalendar(calendarBody);
  assert.ok(calendar);
  assert.equal(calendar.complete, true);
  assert.deepEqual(calendar.days, [
    { day: "2024-11-30", totalTokens: 5, costUsd: null, activeTimeMs: 60000 },
    { day: "2026-03-02", totalTokens: 7, costUsd: 0.3, activeTimeMs: null },
  ]);
  assert.equal(calendar.summary.activeDays, 2);
  // The server named no devices: unknown, which is not the same as none.
  assert.equal(calendar.incompleteDevices, null);
  assert.equal(calendar.summary.currentStreak, null);
  assert.equal(calendar.summary.favoriteModel, "opus-4.5");

  const partial = normalizeCalendar({
    complete: "yes",
    days: [{ day: "2026-02-30", tokens: 1 }, { day: "2026-02-01", tokens: -1 }, "junk",
      { day: "2026-02-02", tokens: 3 }, { day: "2026-02-02", tokens: 4 }],
  });
  assert.equal(partial?.complete, false);
  assert.deepEqual(normalizeCalendar({ days: [], incomplete_devices: [
    { deviceId: "abcdef0123456789", device: "Old box", agentVersion: "0.87.0", reason: "no-history" },
    { deviceId: "abcdef0123456789", reason: "something-new" }, "junk",
  ] })?.incompleteDevices, [
    { name: "Old box", version: "0.87.0", reason: "no-history" },
    { name: "abcdef01", version: null, reason: "no-calendar" },
    { name: "未命名设备", version: null, reason: "no-calendar" },
  ]);
  assert.deepEqual(partial?.days.map((row) => [row.day, row.totalTokens]), [["2026-02-02", 4]]);
  assert.equal(normalizeCalendar({ complete: true }), null);
  assert.equal(normalizeCalendar(undefined), null);
});

test("the calendar is requested only from a server that announces it", async () => {
  const calls: string[] = [];
  globalThis.fetch = async (input) => {
    const path = String(input);
    calls.push(path);
    if (path.endsWith("/overview")) return Response.json(fixture);
    return Response.json({});
  };
  try {
    const data = await loadDashboard("fixture");
    assert.ok(!calls.some((path) => path.includes("/history/calendar")));
    assert.equal(data.calendar, null);
    assert.ok(!data.notices.some((notice) => notice.includes("活动日历")));
  } finally { globalThis.fetch = original; }
});

test("a failed calendar read keeps the one on screen, and an expired key signs out", async () => {
  const announced = { ...fixture, features: { ...fixture.features, history_calendar: true } };
  let calendarStatus = 200;
  globalThis.fetch = async (input) => {
    const path = String(input);
    if (path.endsWith("/overview")) return Response.json(announced);
    if (path.includes("/history/calendar"))
      return calendarStatus === 200 ? Response.json(calendarBody) : Response.json({}, { status: calendarStatus });
    return Response.json({});
  };
  try {
    const first = await loadDashboard("fixture");
    assert.equal(first.calendar?.days.length, 2);
    calendarStatus = 502;
    let early: unknown;
    const second = await loadDashboard("fixture", undefined, (value) => { early = value.calendar; }, first);
    // Before and after the auxiliary requests settle, the earlier calendar stays.
    assert.deepEqual(early, first.calendar);
    assert.deepEqual(second.calendar, first.calendar);
    assert.ok(second.notices.some((notice) => notice.includes("活动日历暂时未能加载")));
    calendarStatus = 401;
    await assert.rejects(() => loadDashboard("fixture", undefined, undefined, first), (error) => isAuthFailure(error));
  } finally { globalThis.fetch = original; }
});

test("product ids are named per provider and unknown ones are shown as sent", () => {
  assert.equal(quotaProductName("opencode", "go"), "Go");
  assert.equal(quotaProductName("OpenCode", "zen"), "Zen");
  assert.equal(quotaProductName("minimax", "mcode"), "MiniMax Code");
  assert.equal(quotaProductName("alibaba", "token-plan-team"), "Token Plan 团队版");
  // The same id under another provider is not that provider's product.
  assert.equal(quotaProductName("cursor", "go"), "go");
  assert.equal(quotaProductName("opencode", "next-thing"), "next-thing");
});

test("Antigravity sessions show their reported turn state", () => {
  const generatedAt = "2026-12-01T10:00:00.000Z";
  const session = {
    ...createDemoData(new Date(generatedAt)).sessions[0],
    client: "antigravity", deviceStale: false, archived: false,
    lastUsedAt: "2026-12-01T09:59:00.000Z", turnEnded: null,
    liveActivity: { state: "waiting" as const, observedAt: "2026-12-01T09:59:50.000Z" },
  };
  assert.equal(sessionActivity(session, generatedAt), "等待输入");
  // A client without live reporting falls back to what its timestamps allow.
  assert.equal(sessionActivity({ ...session, client: "gemini" }, generatedAt), "状态未提供");
});

test("the demo calendar spans several years and its counts match its days", () => {
  const data = createDemoData(new Date("2026-12-01T10:00:00.000Z"), 0, "Asia/Tokyo");
  const calendar = data.calendar;
  assert.ok(calendar?.complete);
  assert.equal(data.features?.history_calendar, true);
  const years = new Set(calendar.days.map((row) => row.day.slice(0, 4)));
  assert.ok(years.size >= 2, [...years].join());
  assert.equal(calendar.summary.activeDays, calendar.days.length);
  assert.ok(calendar.days.every((row) => row.totalTokens > 0));
  assert.deepEqual(calendar.days.map((row) => row.day), [...calendar.days.map((row) => row.day)].sort());
  // The recent days are the same ones the 90-day activity list shows.
  const recent = new Map(data.activity.map((row) => [row.day, row.totalTokens]));
  for (const row of calendar.days.slice(-30)) assert.equal(row.totalTokens, recent.get(row.day), row.day);
  assert.ok((calendar.summary.longestStreak ?? 0) >= (calendar.summary.currentStreak ?? 0));
  assert.ok(data.quotas.filter((quota) => quota.provider === "opencode").map((quota) => quota.productId).join() === "go,zen");
  assert.ok(data.sessions.some((session) => session.latestModel));
});
