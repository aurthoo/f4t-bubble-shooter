import { test, expect } from "@playwright/test";

const ownerFrame = (page) => page.frameLocator("#owner");
const guestFrame = (page) => page.frameLocator("#guest");

const readPerf = async (frame) =>
  frame.locator("body").evaluate(() => window.__bubblePerf ?? null);

test("mobile touch fires and toggles mute at 390px", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 1600 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await page.setDefaultTimeout(15000);

  await page.goto("/e2e/harness.html?perf=1&mobile=1");
  await expect(ownerFrame(page).locator(".lobby-title")).toHaveText(
    "Bubble Shooter",
  );
  await expect(guestFrame(page).locator(".lobby-title")).toHaveText(
    "Bubble Shooter",
  );

  const owner = ownerFrame(page);
  const guest = guestFrame(page);

  await guest.getByRole("button", { name: "JOIN AS P2" }).tap();
  await expect(owner.getByText("Player 2").first()).toBeVisible();

  await owner.getByRole("button", { name: "READY" }).tap();
  await guest.getByRole("button", { name: "READY" }).tap();
  await expect(owner.getByRole("button", { name: "START" })).toBeEnabled();

  await owner.getByRole("button", { name: "START" }).tap();
  await expect(owner.locator("canvas")).toBeVisible();
  await expect(guest.locator("canvas")).toBeVisible();
  await page.waitForTimeout(300);

  const ownerBefore = await readPerf(owner);
  const guestBefore = await readPerf(guest);
  expect(ownerBefore).toBeTruthy();
  expect(guestBefore).toBeTruthy();

  const canvasSize = await guest.locator("canvas").evaluate((canvas) => ({
    width: canvas.getBoundingClientRect().width,
    height: canvas.getBoundingClientRect().height,
  }));
  await guest.locator("#wrap").tap({
    position: {
      x: (412 / 480) * canvasSize.width,
      y: (584 / 640) * canvasSize.height,
    },
  });
  await expect
    .poll(() => readPerf(guest).then((perf) => perf.swaps))
    .toBe(1);
  await expect
    .poll(() => readPerf(guest).then((perf) => perf.shooterColors))
    .toEqual([
      guestBefore.shooterColors[0],
      guestBefore.shooterColors[1],
      guestBefore.shooterColors[3],
      guestBefore.shooterColors[2],
    ]);
  expect((await readPerf(guest)).shots).toBe(guestBefore.shots);

  await owner.locator("#wrap").tap({ position: { x: 200, y: 220 } });
  await guest.locator("#wrap").tap({ position: { x: 200, y: 220 } });
  await page.waitForTimeout(500);

  const ownerAfter = await readPerf(owner);
  const guestAfter = await readPerf(guest);
  expect(ownerAfter.shots - ownerBefore.shots).toBeGreaterThan(0);
  expect(guestAfter.shots - guestBefore.shots).toBeGreaterThan(0);
  expect(ownerAfter.frames - ownerBefore.frames).toBeGreaterThan(20);
  expect(guestAfter.frames - guestBefore.frames).toBeGreaterThan(20);
  expect(ownerAfter.loops - ownerBefore.loops).toBeLessThan(2);
  expect(guestAfter.loops - guestBefore.loops).toBeLessThan(2);

  const mute = owner.locator("#mute-btn");
  await expect(mute).toHaveAttribute("aria-label", "Mute sound");
  await mute.tap();
  await expect(mute).toHaveAttribute("aria-label", "Unmute sound");
  await mute.tap();
  await expect(mute).toHaveAttribute("aria-label", "Mute sound");

  const overflow = await owner.locator("main").evaluate((el) => {
    const hud = el.querySelector(".hud");
    const font = (selector) =>
      parseFloat(getComputedStyle(hud.querySelector(selector)).fontSize);
    return {
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      playerFont: font(".hud-player span"),
      roundFont: font(".hud-round span"),
      bestFont: font(".hud-best span"),
    };
  });
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);
  expect(overflow.playerFont).toBeLessThanOrEqual(16);
  expect(overflow.roundFont).toBeLessThanOrEqual(14);
  expect(overflow.bestFont).toBeLessThanOrEqual(14);

  await context.close();
});
