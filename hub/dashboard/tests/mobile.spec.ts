import { test, expect, type Page } from "@playwright/test";

const destinations = [
  ["总览", "overview"],
  ["模型分析", "models"],
  ["设备", "devices"],
  ["配额与订阅", "quota"],
  ["历史记录", "history"],
] as const;

async function openDemo(page: Page, view = "overview") {
  await page.goto(`/demo.html#${view}`);
  await expect(page.locator(".feel-nav-peek")).toBeVisible();
}

for (const viewport of [
  { width: 320, height: 740 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 844, height: 390 },
]) {
  test.describe(`mobile ${viewport.width} × ${viewport.height}`, () => {
    test.use({ viewport, isMobile: true, hasTouch: true });
    test("all five destinations fit, remain reachable and keep chart cells undistorted", async ({
      page,
    }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await openDemo(page);
      for (const [name, id] of destinations) {
        await page.locator(".feel-nav-peek").tap();
        const nav = page.getByRole("dialog", { name: "导航", exact: true }).getByRole("navigation", { name: "页面导航" });
        await expect(nav.locator(`a.nav-item[href="#${id}"]`)).toHaveAccessibleName(new RegExp(`^${name}(?:\\s+\\d+)?$`));
        await nav.locator(`a.nav-item[href="#${id}"]`).tap();
        await expect(page).toHaveURL(new RegExp(`#${id}$`));
        await expect(page.getByRole("dialog", { name: "导航", exact: true })).toBeHidden();
        await page.locator(".feel-nav-peek").tap();
        await expect(
          nav.locator(`a.nav-item[href="#${id}"]`),
        ).toHaveAttribute("aria-current", "page");
        const controls = await nav.locator("a.nav-item").evaluateAll(nodes => nodes.map(node => {
          const rect = node.getBoundingClientRect(); return { width: rect.width, height: rect.height };
        }));
        expect(controls).toHaveLength(5);
        expect(controls.every(item => item.width >= 44 && item.height >= 44)).toBe(true);
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog", { name: "导航", exact: true })).toBeHidden();
        await expect(page.locator(".feel-nav-drawer")).toHaveAttribute("data-drawer-stop", "closed");
        // Measure the lazily loaded charts only once they are on the page.
        if (id === "models") await expect(page.locator(".matrix-cell").first()).toBeVisible();
        if (id === "history") await expect(page.locator(".cm-activity-cell").first()).toBeVisible();
        const dimensions = await page.evaluate(() => ({
          viewport: innerWidth,
          document: document.documentElement.scrollWidth,
          // The grip is a full-width 28px drag strip; the tab bar's links
          // and its 更多 button are the 44px tap targets.
          grip: [...document.querySelectorAll(".feel-nav-peek")].map(
            (node) => {
              const rect = node.getBoundingClientRect();
              return { width: rect.width, height: rect.height };
            },
          ),
          controls: [...document.querySelectorAll('nav[aria-label="常用页面"] > a, nav[aria-label="常用页面"] > button.feel-more')].map(
            (node) => {
              const rect = node.getBoundingClientRect();
              return { width: rect.width, height: rect.height };
            },
          ),
          squares: [...document.querySelectorAll(".cm-activity-cell, .matrix-cell")].map(
            (node) => {
              const rect = node.getBoundingClientRect();
              return Math.abs(rect.width - rect.height);
            },
          ),
          // Matrix cells are fixed-size tiles: every one the same shape.
          tiles: [...document.querySelectorAll(".matrix-cell")].map((node) => {
            const rect = node.getBoundingClientRect();
            return `${Math.round(rect.width)}x${Math.round(rect.height)}`;
          }),
        }));
        expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport);
        expect(dimensions.grip).toHaveLength(1);
        expect(dimensions.grip[0].width).toBeGreaterThanOrEqual(44);
        expect(dimensions.grip[0].height).toBeGreaterThanOrEqual(24);
        expect(dimensions.controls).toHaveLength(4);
        expect(
          dimensions.controls.every(
            (item) => item.width >= 44 && item.height >= 44,
          ),
        ).toBe(true);
        expect(dimensions.squares.every((difference) => difference < 0.5)).toBe(
          true,
        );
        expect(new Set(dimensions.tiles).size).toBeLessThanOrEqual(1);
      }
      expect(errors).toEqual([]);
    });
  });
}

test.describe("mobile reading and actions", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });

  test("model summaries retain cost, cache and details without horizontal scrolling", async ({
    page,
  }) => {
    await openDemo(page, "models");
    const table = page.locator(".model-table");
    await expect(table.locator("tbody tr")).toHaveCount(7);
    const first = table.locator("tbody tr").first();
    await expect(first.locator(".money-cell")).toContainText("$");
    await expect(first.locator(".model-read-cell")).toContainText("万");
    await expect(first.locator(".model-cache-cell")).toContainText("94.0%");
    await page
      .getByRole("textbox", { name: "搜索模型", exact: true })
      .fill("claude");
    await expect(table.locator("tbody tr")).toHaveCount(2);
    await page
      .getByRole("textbox", { name: "搜索模型", exact: true })
      .fill("unmatched-model");
    await expect(page.getByText("没有找到匹配的模型")).toBeVisible();
    await page.getByRole("textbox", { name: "搜索模型", exact: true }).fill("");
    const cacheBar = first.locator(".cache-track");
    await cacheBar.scrollIntoViewIfNeeded();
    // Filtering moves this row below the viewport. Finish the browser's smooth
    // scroll before tapping: real scrolling intentionally dismisses the tooltip.
    const settledFrames = await cacheBar.evaluate(async element => {
      let previous = [scrollX, scrollY, element.getBoundingClientRect().top];
      let settled = 0;
      for (let frame = 0; frame < 120 && settled < 4; frame += 1) {
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        const current = [scrollX, scrollY, element.getBoundingClientRect().top];
        settled = current.every((value, index) => Math.abs(value - previous[index]) < .1) ? settled + 1 : 0;
        previous = current;
      }
      return settled;
    });
    expect(settledFrames).toBe(4);
    await cacheBar.tap();
    const tooltip = page.locator(".metric-tooltip-card");
    await expect(tooltip).toContainText("32,856,386");
    const popup = await tooltip.boundingBox();
    expect(popup!.x).toBeGreaterThanOrEqual(12);
    expect(popup!.x + popup!.width).toBeLessThanOrEqual(378);
    expect(popup!.y).toBeGreaterThanOrEqual(12);
    expect(popup!.y + popup!.height).toBeLessThanOrEqual(832);
    const layers = await page.evaluate(() => ({
      tooltip: Number(
        getComputedStyle(document.querySelector(".metric-tooltip-card")!)
          .zIndex,
      ),
      navigation: Number(
        getComputedStyle(document.querySelector(".feel-nav-drawer")!).zIndex,
      ),
    }));
    expect(layers.tooltip).toBeGreaterThan(layers.navigation);
    await page.touchscreen.tap(5, 5);
    await expect(tooltip).toBeHidden();
    await first.locator(".model-open").tap();
    const dialog = page.locator(".model-dialog");
    await expect(
      dialog.getByRole("heading", { name: "gpt-6-astra", exact: true }),
    ).toBeVisible();
    const modalLayers = await page.evaluate(() => ({
      dialog: Number(getComputedStyle(document.querySelector(".model-dialog")!).zIndex),
      navigation: Number(getComputedStyle(document.querySelector(".feel-nav-drawer")!).zIndex),
    }));
    expect(modalLayers.dialog).toBeGreaterThan(modalLayers.navigation);
    await expect(dialog.locator(".composition-panel").getByText("缓存读取", { exact: true })).toBeVisible();
    await expect
      .poll(async () => {
        const rect = await dialog.boundingBox();
        return rect && rect.y >= 0 && rect.y + rect.height <= 844;
      })
      .toBe(true);
    await dialog.getByRole("button", { name: "关闭", exact: true }).tap();
    await expect(dialog).toBeHidden();
  });

  test("native date selection and calendar taps feed the existing session filters", async ({
    page,
  }) => {
    // The first cell is the first of the month, which must not be today: the
    // demo's sessions are all today's, and the filter below expects none.
    await page.clock.setFixedTime(new Date("2026-08-15T12:00:00"));
    await openDemo(page, "history");
    const date = page.getByLabel("按日期筛选会话", { exact: true });
    const firstDay = await page
      .locator("button.cm-activity-cell[data-day]")
      .first()
      .getAttribute("data-day");
    await date.fill(firstDay!);
    await expect(
      page.getByRole("heading", { name: "没有匹配的会话" }),
    ).toBeVisible();
    await expect(
      page.locator(".cm-activity-cell[aria-pressed=true]"),
    ).toHaveCount(1);
    await page.getByRole("button", { name: "取消活动日期选择" }).tap();
    await expect(date).toHaveValue("");
    await page.getByRole("searchbox", { name: "搜索会话" }).fill("重构");
    await expect(page.locator(".sv-session-toggle")).toHaveCount(1);
    await page.getByRole("combobox", { name: "筛选会话客户端" }).tap();
    await page.getByRole("option", { name: "Claude Code", exact: true }).tap();
    await expect(
      page.getByRole("heading", { name: "没有匹配的会话" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "清除筛选", exact: true }).tap();
    await page.locator(".sv-session-toggle").first().tap();
    await expect(page.locator(".sv-session-detail")).toContainText(
      "MacBook Pro",
    );
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "导出会话", exact: true }).tap();
    expect((await download).suggestedFilename()).toMatch(
      /^cloud-monitor-sessions-\d{4}-\d{2}-\d{2}\.csv$/,
    );
    await page.locator("button.cm-activity-cell[data-day]").first().tap();
    await expect(date).toHaveValue(firstDay!);
    await expect(
      page.getByRole("heading", { name: "没有匹配的会话" }),
    ).toBeVisible();
  });

  test("the drawer keeps settings available and refresh feedback clears the bottom bar", async ({
    page,
  }) => {
    await openDemo(page);
    await page.getByRole("button", { name: "打开导航", exact: true }).tap();
    const drawer = page.getByRole("dialog", { name: "导航", exact: true });
    await expect(drawer).toBeVisible();
    await drawer.getByRole("button", { name: "工作区设置", exact: true }).tap();
    await expect(page.locator(".settings-dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "刷新数据", exact: true }).tap();
    await expect(page.locator(".app-toast")).toBeVisible();
    const toast = await page.locator(".app-toast").boundingBox();
    const nav = await page.locator(".feel-nav-peek").boundingBox();
    expect(toast!.y + toast!.height).toBeLessThanOrEqual(nav!.y);
  });
});
