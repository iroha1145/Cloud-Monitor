import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { finishAnimations, scrollIntoViewAndReveal, waitForReveal } from "./motion-helpers";
const require = createRequire(import.meta.url);
const fixture = JSON.parse(readFileSync(new URL("./fixtures/overview.json", import.meta.url), "utf8"));

async function loadActivity(page: Page, mobile = false, mismatch = false, calendar?: unknown) {
  const payload = structuredClone(fixture);
  payload.features = { ...payload.features, subscriptions: false, provider_status: false, history_daily: false, ...(calendar ? { history_calendar: true } : {}) };
  payload.activity.daily = [{ day: "2026-08-22", total: 0 }, { day: "2026-08-23", total: null }, { day: "2026-08-24", total: 400 }, { day: "2026-08-25", total: 1000 }];
  payload.activity.hourly_today = { day: mismatch ? "2026-08-24" : "2026-08-25", buckets: [{ hour: 0, total: 0 }, { hour: 1, total: null }, { hour: 2, total: 500 }, { hour: 3, total: 500 }] };
  payload.activity.hourly = [];
  payload.activity.hourly_day = mismatch ? "2026-08-24" : "2026-08-25";
  payload.activity.daily_day_basis = "hybrid-dashboard-and-device-local";
  payload.activity.daily_mixed_basis = true;
  payload.activity.daily_archive_cutover_day = "2026-08-24";
  payload.activity.coverage = { first_sample_at: "2026-08-25T00:00:00Z", last_sample_at: "2026-08-25T01:00:00Z", expected_buckets: 100, observed_buckets: 33, coverage_percent: 32.8, attribution_mode: "delta-low-coverage", gap_count: 2, reset_count: 0, devices: [{ device_id: "desktop-qa", expected_buckets: 100, observed_buckets: 33, gap_count: 2, reset_count: 0 }] };
  await page.route("**/api/**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(route.request().url().endsWith("/overview") ? payload : route.request().url().includes("/history/calendar") ? calendar : { items: [] }) }));
  await page.goto("/");
  if (mobile) {
    await page.getByRole("button", { name: "打开导航", exact: true }).click();
    await page.getByRole("button", { name: "工作区设置", exact: true }).click();
  } else await page.getByRole("button", { name: "打开工作区设置", exact: true }).click();
  await page.getByLabel("访问密钥", { exact: true }).fill("activity-local-fixture");
  await page.getByRole("button", { name: "连接并查看真实用量" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  if (mobile) await page.locator(".feel-nav-peek").click();
  await (mobile ? page.getByRole("dialog", { name: "导航", exact: true }) : page.locator(".feel-navigation")).getByRole("link", { name: "历史记录", exact: true }).click();
  await expect(page.getByRole("heading", { name: "活动一览", exact: true })).toBeVisible();
}

test("activity restores day/week/month, source coverage, keyboard filtering and continuous tooltip movement", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await loadActivity(page);
  const panel = page.locator(".cm-activity-panel");
  await expect(panel.getByRole("tab", { name: "月", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(panel.locator(".cm-activity-grid-month > *")).toHaveCount(36);
  const zero = panel.locator('[data-day="2026-08-22"]');
  const unknown = panel.locator('[data-day="2026-08-23"]');
  await expect(zero).toHaveAttribute("data-level", "0");
  await expect(unknown).toHaveAttribute("data-level", "unknown");
  await expect(panel).toContainText("3 / 25");
  await expect(panel).toContainText("跨时区设备不可视为同一日期");
  await expect(panel).toContainText("32.8%");
  await panel.locator("summary").click();
  await expect(panel).toContainText("33 / 100");
  await expect(panel).toContainText("中断 2 · 重置 0");
  await panel.locator("summary").click();
  await panel.locator('[data-day="2026-08-01"]').focus();
  await page.keyboard.press("End");
  await expect(panel.locator('[data-day="2026-08-25"]')).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(panel.locator('[data-day="2026-08-25"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "清除日期筛选" })).toBeVisible();
  await panel.getByRole("button", { name: "取消活动日期选择" }).click();
  const anchor = panel.locator('[data-day="2026-08-11"]');
  await scrollIntoViewAndReveal(anchor);
  const rect = (await anchor.boundingBox())!;
  await page.mouse.move(rect.x + 10, rect.y + 10);
  const tooltip = page.locator('.metric-tooltip-card[data-input="mouse"]');
  await expect(tooltip).toBeVisible();
  const before = (await tooltip.boundingBox())!;
  await page.mouse.move(rect.x + 22, rect.y + 15);
  await expect.poll(async () => Math.round((await tooltip.boundingBox())!.x - before.x)).toBe(12);
  await expect.poll(async () => Math.round((await tooltip.boundingBox())!.y - before.y)).toBe(5);
  expect(await tooltip.locator('svg, [data-slot="tooltip-arrow"]').count()).toBe(0);
  await page.keyboard.press("Escape");
  await panel.getByRole("tab", { name: "月", exact: true }).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(panel.getByRole("tab", { name: "周", exact: true })).toBeFocused();
  await expect(panel.locator(".cm-activity-grid-week > *")).toHaveCount(84);
  await page.keyboard.press("Home");
  await expect(panel.locator(".cm-activity-grid-day button")).toHaveCount(24);
  await expect(panel.locator('[data-hour="0"]')).toHaveAttribute("data-level", "0");
  await expect(panel.locator('[data-hour="1"]')).toHaveAttribute("data-level", "unknown");
  await expect(panel).toContainText("3 / 24");
  await panel.screenshot({ path: "evidence/activity-live-desktop-day.png" });
  expect(errors).toEqual([]);
});

test("stale hourly data stays undisplayed with an explicit explanation", async ({ page }) => {
  await loadActivity(page, false, true);
  const panel = page.locator(".cm-activity-panel");
  await panel.getByRole("tab", { name: "日", exact: true }).click();
  await expect(panel).toContainText("小时记录与当前数据的日期不一致");
  await expect(panel.locator('.cm-activity-grid-day [data-level="unknown"]')).toHaveCount(24);
  await expect(panel).toContainText("0 / 24");
});

for (const width of [320, 390]) {
  test(`mobile activity is square, readable, keyboard accessible and contained at ${width}px`, async ({ browser }) => {
    const context = await browser.newContext({ baseURL: String(test.info().project.use.baseURL), viewport: { width, height: 844 }, isMobile: true, hasTouch: true, colorScheme: width === 390 ? "dark" : "light" });
    const page = await context.newPage();
    await loadActivity(page, true);
    const panel = page.locator(".cm-activity-panel");
    for (const name of ["月", "周", "日"]) {
      await panel.getByRole("tab", { name, exact: true }).tap();
      const size = await panel.locator(".cm-activity-grid").evaluate((node) => ({ width: node.clientWidth, scroll: node.scrollWidth }));
      expect(size.scroll).toBeLessThanOrEqual(size.width + 1);
      const box = (await panel.locator(".cm-activity-grid button").first().boundingBox())!;
      expect(Math.abs(box.width - box.height)).toBeLessThan(1);
      const tab = (await panel.getByRole("tab", { name, exact: true }).boundingBox())!;
      expect(tab.width).toBeGreaterThanOrEqual(44);
      expect(tab.height).toBeGreaterThanOrEqual(44);
    }
    await panel.getByRole("tab", { name: "月", exact: true }).tap();
    const picker = panel.getByLabel("按日期筛选会话", { exact: true });
    await picker.fill("2026-08-25");
    await expect(panel.locator('[data-day="2026-08-25"]')).toHaveAttribute("aria-pressed", "true");
    expect(await picker.evaluate((element) => getComputedStyle(element).fontSize)).toBe("16px");
    await panel.getByRole("button", { name: "取消活动日期选择" }).tap();
    if (width === 390) {
      const target = panel.locator('[data-day="2026-08-13"]');
      await scrollIntoViewAndReveal(target);
      const box = (await target.boundingBox())!;
      const cdp = await context.newCDPSession(page);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] });
      const tooltip = page.locator('.metric-tooltip-card[data-input="touch"]');
      await expect(tooltip).toBeVisible();
      const before = (await tooltip.boundingBox())!;
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: box.x + box.width / 2 + 10, y: box.y + box.height / 2 + 4 }] });
      await expect.poll(async () => Math.round((await tooltip.boundingBox())!.x - before.x)).toBe(10);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await expect(target).toHaveAttribute("aria-pressed", "false");
      await page.keyboard.press("Escape");
    }
    // Audit the settled colours: cells enter with a staggered fade and scale,
    // and a card below the fold rises in, so both must finish first.
    await waitForReveal(panel);
    await finishAnimations(panel);
    await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
    const audit = await page.evaluate(async () => (window as any).axe.run(document.querySelector(".cm-activity-panel"), { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }));
    expect(audit.violations.map((item: any) => ({ id: item.id, nodes: item.nodes.map((node: any) => node.target) }))).toEqual([]);
    await panel.screenshot({ path: `evidence/activity-live-mobile-${width}.png` });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await context.close();
  });
}

test("the activity grid is one Tab stop and arrow keys carry it between days", async ({ page }) => {
  await loadActivity(page);
  const panel = page.locator(".cm-activity-panel");
  const cells = panel.locator("button.cm-activity-cell");
  await expect(panel.getByRole("tab", { name: "月", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(cells.and(page.locator('[tabindex="0"]'))).toHaveCount(1);
  // With nothing selected the latest past day takes the stop.
  await expect(panel.locator('[data-day="2026-08-25"]')).toHaveAttribute("tabindex", "0");
  await panel.getByRole("tab", { name: "月", exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(panel.locator('[data-day="2026-08-25"]')).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(panel.locator('[data-day="2026-08-24"]')).toBeFocused();
  await expect(panel.locator('[data-day="2026-08-24"]')).toHaveAttribute("tabindex", "0");
  await expect(cells.and(page.locator('[tabindex="0"]'))).toHaveCount(1);
  // A week below is still to come, so the focus stays instead of jumping to the last day.
  await page.keyboard.press("ArrowDown");
  await expect(panel.locator('[data-day="2026-08-24"]')).toBeFocused();
  // Leaving the grid takes a single Tab, not one per day.
  await page.keyboard.press("Tab");
  await expect(cells.and(page.locator(":focus"))).toHaveCount(0);
});

test("a server without the History calendar keeps the three views", async ({ page }) => {
  await loadActivity(page);
  const panel = page.locator(".cm-activity-panel");
  await expect(panel.getByRole("tab")).toHaveText(["日", "周", "月"]);
  await panel.getByRole("tab", { name: "月", exact: true }).focus();
  await page.keyboard.press("End");
  await expect(panel.getByRole("tab", { name: "月", exact: true })).toBeFocused();
});

test("a partial History calendar shows the last twelve months and says why", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // The fixture's today is 2026-08-25, so the rolling window starts 2025-08-21.
  await loadActivity(page, false, false, {
    schema_version: 1, day_basis: "device-local", complete: false, coverage: "rolling-370-days",
    summary: { activeDays: 3, longestStreak: 2, currentStreak: 1, peakDayTokens: 900, totalTokens: 2100, totalCostUsd: 4.5,
      activeTimeMs: 7_200_000, favoriteModel: "opus-4.5" },
    days: [{ day: "2024-02-02", tokens: 5 }, { day: "2025-09-10", tokens: 600 }, { day: "2025-09-11", tokens: 900 }, { day: "2026-08-20", tokens: 600 }],
    incomplete_devices: [{ deviceId: "old-linux", device: "Old Linux box", agentVersion: "0.87.0", reason: "no-history" },
      { deviceId: "big-mac", device: "Studio", agentVersion: null, reason: "calendar-omitted" }],
  });
  const panel = page.locator(".cm-activity-panel");
  await expect(panel.getByRole("tab")).toHaveText(["日", "周", "月", "年"]);
  await expect(page.getByRole("region", { name: "历史活动概况" })).toContainText("最近 12 个月 · 最长连续 2 天");
  await panel.getByRole("tab", { name: "年", exact: true }).click();
  await expect(panel.locator(".cm-activity-head p")).toHaveText("最近 12 个月");
  await expect(panel.locator(".cm-activity-year-nav strong")).toHaveText("2026 年");
  await expect(panel.locator(".cm-activity-year-month")).toHaveCount(12);
  await expect(panel.locator(".cm-activity-grid-year .cm-activity-cell")).toHaveCount(365);
  // Inside the window a day without a row had no usage; the overview's own
  // recent days win over the calendar's.
  await expect(panel.locator('[data-day="2026-08-20"]')).toHaveAttribute("data-level", "3");
  await expect(panel.locator('[data-day="2026-08-25"]')).toHaveAttribute("data-level", "4");
  await expect(panel.locator('[data-day="2026-03-03"]')).toHaveAttribute("data-level", "0");
  await expect(panel.locator(".cm-activity-grid-year .cm-activity-cell.is-future")).toHaveCount(128);
  await expect(panel).toContainText("先显示最近 12 个月");
  await expect(panel).toContainText("Old Linux box（0.87.0，没有历史记录）、Studio（单次上报过大，日历被省略）。");
  await expect(panel.locator(".cm-activity-lifetime")).toContainText("最近 12 个月");
  await expect(panel.locator(".cm-activity-lifetime")).toContainText("最长连续2 天");
  // Active time comes from the monthly tier and stays lifetime, so under this
  // heading it has to say so; the favourite model is a twelve-month figure anyway.
  await expect(panel.locator(".cm-activity-lifetime dt")).toHaveText(
    ["活跃天数", "当前连续", "最长连续", "单日最高", "累计活跃时长", "最常用模型"]);

  const previous = panel.getByRole("button", { name: "上一年", exact: true });
  await previous.click();
  await expect(panel.locator(".cm-activity-year-nav strong")).toHaveText("2025 年");
  // Nothing is known before the window: hatched, and no year further back
  // even though the response carried a stray 2024 row.
  await expect(previous).toBeDisabled();
  await expect(panel.locator('.cm-activity-grid-year [data-level="unknown"]')).toHaveCount(232);
  await expect(panel.locator('[data-day="2025-08-20"]')).toHaveAttribute("data-level", "unknown");
  await expect(panel.locator('[data-day="2025-08-21"]')).toHaveAttribute("data-level", "0");
  await expect(panel.locator('[data-day="2025-09-11"]')).toHaveAttribute("data-level", "4");
  await expect(panel).toContainText("斜线格表示未记录的日期");

  // Arrow keys walk the whole year, across the month grids.
  await panel.locator('[data-day="2025-09-30"]').focus();
  await page.keyboard.press("ArrowRight");
  await expect(panel.locator('[data-day="2025-10-01"]')).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(panel.locator('[data-day="2025-10-08"]')).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(panel.locator('[data-day="2025-10-08"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "清除日期筛选" })).toBeVisible();
  await expect(panel.locator('.cm-activity-grid-year .cm-activity-cell[tabindex="0"]')).toHaveCount(1);
  await panel.getByRole("button", { name: "取消活动日期选择" }).click();

  await panel.getByRole("button", { name: "下一年", exact: true }).click();
  await expect(panel.locator(".cm-activity-year-nav strong")).toHaveText("2026 年");
  await expect(panel.getByRole("button", { name: "下一年", exact: true })).toBeDisabled();
  await panel.getByRole("tab", { name: "月", exact: true }).focus();
  await page.keyboard.press("End");
  await expect(panel.getByRole("tab", { name: "年", exact: true })).toBeFocused();
  expect(errors).toEqual([]);
});

test("the demo calendar is complete: every year back to the first day, with lifetime counts", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.clock.setFixedTime(new Date("2026-08-15T12:00:00"));
  await page.goto("/");
  await page.locator(".feel-navigation").getByRole("link", { name: "历史记录", exact: true }).click();
  const panel = page.locator(".cm-activity-panel");
  await expect(page.getByRole("region", { name: "历史活动概况" })).toContainText("全部历史");
  await panel.getByRole("tab", { name: "年", exact: true }).click();
  await expect(panel.locator(".cm-activity-head p")).toHaveText("全部历史");
  await expect(panel.locator(".cm-activity-grid-year .cm-activity-cell.is-future")).toHaveCount(138);
  await expect(panel.locator('.cm-activity-grid-year [data-level="unknown"]')).toHaveCount(0);
  const previous = panel.getByRole("button", { name: "上一年", exact: true });
  await previous.click();
  await previous.click();
  await expect(panel.locator(".cm-activity-year-nav strong")).toHaveText("2024 年");
  await expect(previous).toBeDisabled();
  // A leap year, and the days before the first recorded one are plain empty days.
  await expect(panel.locator(".cm-activity-grid-year .cm-activity-cell")).toHaveCount(366);
  await expect(panel.locator('[data-day="2024-01-01"]')).toHaveAttribute("data-level", "0");
  await expect(panel.locator('.cm-activity-grid-year [data-level="unknown"]')).toHaveCount(0);
  await expect(panel).not.toContainText("先显示最近 12 个月");
  await expect(panel.locator(".cm-activity-lifetime dl > div")).toHaveCount(6);
  // The core picks the favourite model from the last 370 days even when the
  // calendar is complete, so it is the one fact here that names its own range.
  await expect(panel.locator(".cm-activity-lifetime dt")).toHaveText(
    ["活跃天数", "当前连续", "最长连续", "单日最高", "活跃时长", "近 12 个月最常用模型"]);
  // The year's cells do not join the per-cell response to the floating menu.
  await expect(panel.locator(".cm-activity-grid-year [data-feel-item]")).toHaveCount(0);
  // The year view passes the same accessibility audit as the rest, in both themes.
  await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
  const audit = () => page.evaluate(async () => {
    const result = await (window as any).axe.run(document.querySelector(".cm-activity-panel"), {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
    });
    return result.violations.map((violation: any) => ({ id: violation.id, nodes: violation.nodes.slice(0, 3).map((node: any) => node.target) }));
  });
  await finishAnimations(panel);
  expect(await audit()).toEqual([]);
  await page.getByRole("combobox", { name: "外观设置" }).click();
  await page.getByRole("option", { name: "深色", exact: true }).click();
  await expect(page.locator("html")).toHaveClass("dark");
  await expect(page.locator("html")).not.toHaveAttribute("data-theme-switching");
  await finishAnimations(panel);
  expect(await audit()).toEqual([]);
  expect(errors).toEqual([]);
});

test("quota windows name their product only where an account mixes them, and sessions show the latest model", async ({ page }) => {
  await page.goto("/");
  await page.locator(".feel-navigation").getByRole("link", { name: "配额与订阅", exact: true }).click();
  const opencode = page.locator(".sv-quota-card").filter({ hasText: "OpenCode" });
  await expect(opencode.locator(".sv-progress-label > span")).toHaveText(["Go · 7 天窗口", "Zen · 余额"]);
  const codex = page.locator(".sv-quota-card").filter({ hasText: "Codex Pro" });
  await expect(codex.locator(".sv-progress-label > span")).toHaveText(["5 小时窗口", "7 天窗口"]);
  await page.locator(".feel-navigation").getByRole("link", { name: "历史记录", exact: true }).click();
  const sessions = page.locator(".sv-history-sessions");
  await expect(sessions.locator(".sv-session-source").first()).toHaveText("Codex");
  await sessions.locator(".sv-session-toggle").first().click();
  const fact = sessions.locator(".sv-session-detail .session-facts > div").filter({ hasText: "最近使用的模型" });
  await expect(fact).toContainText("gpt-6-astra");
});
