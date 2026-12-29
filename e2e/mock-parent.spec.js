import { test, expect } from "@playwright/test";

const appFrame = (page) => page.frameLocator("#app");

test("mock parent drives lobby gating, spectator, paused, over and stale resync", async ({
  page,
}) => {
  await page.goto("/e2e/mock-parent.html");

  const app = appFrame(page);
  await expect(app.locator(".lobby-title")).toHaveText("Bubble Shooter");
  await expect(app.getByRole("button", { name: "START" })).toHaveCount(0);
  await expect(app.locator(".spectator-note")).toBeVisible();

  await page.evaluate(() => window.__mock.send("live"));
  await expect(app.locator("canvas")).toBeVisible();
  await expect(app.locator(".hud-player").first().locator("small")).toHaveText(
    "P1",
  );
  await expect(app.locator(".hud-player").nth(1).locator("small")).toHaveText(
    "P2",
  );

  const score = async () =>
    Number((await app.locator(".hud-player").first().locator("span").textContent()) ?? 0);
  const before = await score();
  for (let index = 0; index < 3; index += 1) {
    await app.locator("#wrap").click({ position: { x: 240, y: 320 } });
  }
  await page.waitForTimeout(600);
  expect(await score()).toBe(before);

  await page.evaluate(() => window.__mock.send("paused"));
  await expect(app.locator(".overlay-paused")).toBeVisible();

  await page.evaluate(() => window.__mock.send("over"));
  await expect(app.locator(".overlay-over")).toBeVisible();
  await expect(app.getByText("P1 WINS")).toBeVisible();
  await expect(app.getByText("Waiting for the host")).toBeVisible();
  await expect(app.getByRole("button", { name: "REMATCH" })).toHaveCount(0);

  await page.evaluate(() => window.__mock.send("stale"));
  await page.evaluate(() => window.__mock.send("duplicate"));
  await expect(app.getByText("P1 WINS")).toBeVisible();
  await expect(app.locator(".result-row").first().locator("span").nth(1)).toHaveText(
    "30",
  );
  await expect(app.locator(".result-row").nth(1).locator("span").nth(1)).toHaveText(
    "10",
  );

});