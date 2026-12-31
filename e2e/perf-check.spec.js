import { test, expect } from "@playwright/test";

const ownerFrame = (page) => page.frameLocator("#owner");
const guestFrame = (page) => page.frameLocator("#guest");

async function openHarness(
  page,
  { delay = 0, jitter = 0, mobile = false, udpDelay = 0, udpJitter = 0, udpDrop = 0 } = {},
) {
  const params = new URLSearchParams({ perf: "1" });
  if (delay > 0) params.set("delay", String(delay));
  if (jitter > 0) params.set("jitter", String(jitter));
  if (mobile) params.set("mobile", "1");
  if (udpDelay > 0) params.set("udpDelay", String(udpDelay));
  if (udpJitter > 0) params.set("udpJitter", String(udpJitter));
  if (udpDrop > 0) params.set("udpDrop", String(udpDrop));
  await page.goto(`/e2e/harness.html?${params.toString()}`);
  await expect(ownerFrame(page).locator(".lobby-title")).toHaveText(
    "Bubble Shooter",
  );
  await expect(guestFrame(page).locator(".lobby-title")).toHaveText(
    "Bubble Shooter",
  );
}

async function startGame(page) {
  const owner = ownerFrame(page);
  const guest = guestFrame(page);

  await expect(guest.getByRole("button", { name: "JOIN AS P2" })).toBeVisible();
  await expect(owner.getByRole("button", { name: "READY" })).toBeVisible();

  await guest.getByRole("button", { name: "JOIN AS P2" }).click();
  await expect(owner.getByText("Player 2").first()).toBeVisible();

  await owner.getByRole("button", { name: "READY" }).click();
  await guest.getByRole("button", { name: "READY" }).click();
  await expect(owner.getByRole("button", { name: "START" })).toBeEnabled();

  await owner.getByRole("button", { name: "START" }).click();
  await expect(owner.locator("canvas")).toBeVisible();
  await expect(guest.locator("canvas")).toBeVisible();
}

const fire = async (frame, x = 240, y = 320) => {
  await frame.locator("#wrap").click({ position: { x, y } });
};

const readPerf = async (frame) =>
  frame.locator("body").evaluate(() => window.__bubblePerf ?? null);

const scores = async (frame) => {
  const players = frame.locator(".hud-player");
  const read = async (index) =>
    Number((await players.nth(index).locator("span").textContent()) ?? 0);
  return { p1: await read(0), p2: await read(1) };
};

const rate = (before, after, key, elapsed) =>
  (after[key] - before[key]) / elapsed;

async function measure(page, seconds) {
  await openHarness(page);
  await startGame(page);
  await page.waitForTimeout(500);

  const owner = ownerFrame(page);
  const guest = guestFrame(page);
  const ownerBefore = await readPerf(owner);
  const guestBefore = await readPerf(guest);
  expect(ownerBefore).toBeTruthy();
  expect(guestBefore).toBeTruthy();

  const started = Date.now();
  while (Date.now() - started < seconds * 1000) {
    await owner.locator("body").press("Space");
    await guest.locator("body").press("Space");
    await page.waitForTimeout(450);
  }
  const elapsed = (Date.now() - started) / 1000;
  const ownerAfter = await readPerf(owner);
  const guestAfter = await readPerf(guest);

  return {
    ownerSteps: rate(ownerBefore, ownerAfter, "steps", elapsed),
    ownerFrames: rate(ownerBefore, ownerAfter, "frames", elapsed),
    ownerLoops: rate(ownerBefore, ownerAfter, "loops", elapsed),
    ownerRenders: rate(ownerBefore, ownerAfter, "renders", elapsed),
    guestFrames: rate(guestBefore, guestAfter, "frames", elapsed),
    guestLoops: rate(guestBefore, guestAfter, "loops", elapsed),
    guestRenders: rate(guestBefore, guestAfter, "renders", elapsed),
  };
}

test("60 Hz snapshots keep owner steps and guest frames on pace", async ({
  page,
}) => {
  const rates = await measure(page, 4);
  console.log("PERF RATES", JSON.stringify(rates));

  expect(rates.ownerSteps).toBeGreaterThan(55);
  expect(rates.ownerFrames).toBeGreaterThan(55);
  expect(rates.ownerLoops).toBeLessThan(2);
  expect(rates.guestFrames).toBeGreaterThan(55);
  expect(rates.guestLoops).toBeLessThan(2);
  expect(rates.guestRenders).toBeLessThan(5);
  expect(rates.ownerRenders).toBeLessThan(5);
});

test("keeps playable pace under 4x CPU throttling", async ({ page }) => {
  await page.setDefaultTimeout(15000);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });

  const rates = await measure(page, 3);
  console.log("PERF RATES 4X", JSON.stringify(rates));

  expect(rates.ownerSteps).toBeGreaterThan(35);
  expect(rates.ownerFrames).toBeGreaterThan(35);
  expect(rates.guestFrames).toBeGreaterThan(35);
  expect(rates.ownerLoops).toBeLessThan(2);
  expect(rates.guestLoops).toBeLessThan(2);
  expect(rates.guestRenders).toBeLessThan(10);
  expect(rates.ownerRenders).toBeLessThan(10);
});

test("stays smooth and convergent under 60 ms relay delay plus 40 ms jitter", async ({ page }) => {
  await page.setDefaultTimeout(15000);
  await openHarness(page, { delay: 60, jitter: 40 });
  await startGame(page);
  await page.waitForTimeout(500);

  const owner = ownerFrame(page);
  const guest = guestFrame(page);
  const ownerBefore = await readPerf(owner);
  const guestBefore = await readPerf(guest);
  const statsBefore = await page.evaluate(() => window.__harnessStats);
  expect(ownerBefore).toBeTruthy();
  expect(guestBefore).toBeTruthy();
  expect(statsBefore).toBeTruthy();

  const started = Date.now();
  for (let index = 0; index < 12; index += 1) {
    const y = 260 + (index % 4) * 50;
    await fire(owner, 240, y);
    await fire(guest, 240, y);
    await page.waitForTimeout(200);
  }
  const elapsed = (Date.now() - started) / 1000;
  const ownerAfter = await readPerf(owner);
  const guestAfter = await readPerf(guest);
  const statsAfter = await page.evaluate(() => window.__harnessStats);

  const rates = {
    ownerSteps: rate(ownerBefore, ownerAfter, "steps", elapsed),
    ownerFrames: rate(ownerBefore, ownerAfter, "frames", elapsed),
    ownerLoops: rate(ownerBefore, ownerAfter, "loops", elapsed),
    ownerRenders: rate(ownerBefore, ownerAfter, "renders", elapsed),
    guestFrames: rate(guestBefore, guestAfter, "frames", elapsed),
    guestLoops: rate(guestBefore, guestAfter, "loops", elapsed),
    guestRenders: rate(guestBefore, guestAfter, "renders", elapsed),
  };
  const stateMessages = statsAfter.stateMessages - statsBefore.stateMessages;
  const stateBytes = statsAfter.stateBytes - statsBefore.stateBytes;
  const stateHz = stateMessages / elapsed;
  const stateKBps = stateBytes / elapsed / 1024;

  await page.waitForTimeout(700);
  const finalOwner = await scores(owner);
  const finalGuest = await scores(guest);

  console.log(
    "PERF DELAY",
    JSON.stringify({
      elapsed,
      rates,
      stateHz,
      stateKBps,
      maxStateBytes: statsAfter.maxStateBytes,
      finalOwner,
      finalGuest,
    }),
  );

  expect(rates.ownerSteps).toBeGreaterThan(50);
  expect(rates.ownerFrames).toBeGreaterThan(55);
  expect(rates.guestFrames).toBeGreaterThan(55);
  expect(rates.ownerLoops).toBeLessThan(2);
  expect(rates.guestLoops).toBeLessThan(2);
  expect(rates.guestRenders).toBeLessThan(5);
  expect(rates.ownerRenders).toBeLessThan(5);
  expect(finalOwner).toEqual(finalGuest);
  expect(stateHz).toBeGreaterThan(40);
  expect(stateKBps).toBeLessThan(1000);
});

test("holds pace at 390px width under 4x CPU throttling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 1600 });
  await page.setDefaultTimeout(15000);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });

  await openHarness(page, { mobile: true });
  await startGame(page);
  await page.waitForTimeout(500);

  const owner = ownerFrame(page);
  const guest = guestFrame(page);
  const ownerBefore = await readPerf(owner);
  const guestBefore = await readPerf(guest);
  expect(ownerBefore).toBeTruthy();
  expect(guestBefore).toBeTruthy();

  const started = Date.now();
  for (let index = 0; index < 12; index += 1) {
    await owner.locator("body").press("Space");
    await guest.locator("body").press("Space");
    await page.waitForTimeout(300);
  }
  const elapsed = (Date.now() - started) / 1000;
  const ownerAfter = await readPerf(owner);
  const guestAfter = await readPerf(guest);
  const rates = {
    ownerSteps: rate(ownerBefore, ownerAfter, "steps", elapsed),
    ownerFrames: rate(ownerBefore, ownerAfter, "frames", elapsed),
    ownerLoops: rate(ownerBefore, ownerAfter, "loops", elapsed),
    ownerRenders: rate(ownerBefore, ownerAfter, "renders", elapsed),
    guestFrames: rate(guestBefore, guestAfter, "frames", elapsed),
    guestLoops: rate(guestBefore, guestAfter, "loops", elapsed),
    guestRenders: rate(guestBefore, guestAfter, "renders", elapsed),
  };

  await page.waitForTimeout(500);
  const finalOwner = await scores(owner);
  const finalGuest = await scores(guest);

  console.log("PERF MOBILE", JSON.stringify({ elapsed, rates, finalOwner, finalGuest }));

  expect(rates.ownerSteps).toBeGreaterThan(45);
  expect(rates.ownerFrames).toBeGreaterThan(45);
  expect(rates.guestFrames).toBeGreaterThan(45);
  expect(rates.ownerLoops).toBeLessThan(2);
  expect(rates.guestLoops).toBeLessThan(2);
  expect(rates.guestRenders).toBeLessThan(5);
  expect(rates.ownerRenders).toBeLessThan(5);
  expect(finalOwner).toEqual(finalGuest);
});

test("UDP loss falls back to live TCP keyframes", async ({ page }) => {
  await openHarness(page, { udpDrop: 1 });
  await startGame(page);
  const before = await page.evaluate(() => window.__harnessStats);

  await fire(ownerFrame(page), 240, 260);
  await page.waitForTimeout(800);

  const after = await page.evaluate(() => window.__harnessStats);
  expect(after.udpDropped - before.udpDropped).toBeGreaterThan(0);
  expect(after.ownerTcpMotionStates - before.ownerTcpMotionStates).toBeGreaterThan(1);
  expect(await scores(ownerFrame(page))).toEqual(await scores(guestFrame(page)));
});

test("delayed UDP snapshots cannot replace a newer paused TCP state", async ({ page }) => {
  await openHarness(page, { udpDelay: 450 });
  await startGame(page);
  const before = await page.evaluate(() => window.__harnessStats);
  await fire(ownerFrame(page), 240, 260);
  await page.waitForTimeout(80);
  const duringMotion = await page.evaluate(() => window.__harnessStats);
  expect(duringMotion.udpScheduled - before.udpScheduled).toBeGreaterThan(0);

  await page.evaluate(() => {
    document.querySelector("#owner")?.contentWindow?.postMessage(
      { cmd: "DISPLAY_MODE", from: "parent", data: "MINIMIZED" },
      location.origin,
    );
  });
  await expect(guestFrame(page).locator(".overlay-paused")).toBeVisible();
  await page.waitForTimeout(600);
  const afterDelivery = await page.evaluate(() => window.__harnessStats);
  expect(afterDelivery.udpDelivered - before.udpDelivered).toBeGreaterThan(0);
  await expect(guestFrame(page).locator(".overlay-paused")).toBeVisible();
});

test("interpolated guest state converges and keeps its snapshot buffer bounded", async ({
  page,
}) => {
  await openHarness(page, { udpDelay: 35, udpJitter: 60, udpDrop: 0.15 });
  await startGame(page);
  for (let index = 0; index < 10; index += 1) {
    const y = 250 + (index % 4) * 45;
    await fire(ownerFrame(page), 240, y);
    await fire(guestFrame(page), 240, y);
    await page.waitForTimeout(200);
  }
  await page.waitForTimeout(800);

  const ownerPerf = await readPerf(ownerFrame(page));
  const guestPerf = await readPerf(guestFrame(page));
  expect(guestPerf.frames).toBeGreaterThan(55);
  expect(guestPerf.snapshotBufferDepth).toBeLessThanOrEqual(12);
  expect(guestPerf.renderedGridHash).toBe(ownerPerf.renderedGridHash);
  expect(await scores(ownerFrame(page))).toEqual(await scores(guestFrame(page)));
});

test("guest sees local shot feedback before the TCP round trip completes", async ({
  page,
}) => {
  await openHarness(page, { delay: 60 });
  await startGame(page);
  const guest = guestFrame(page);

  await fire(guest, 240, 260);
  await expect.poll(async () => {
    const stats = await page.evaluate(() => window.__harnessStats);
    const perf = await readPerf(guest);
    if (!stats.guestFireSentAt || !perf?.predictedShotRenderAt) return null;
    return perf.predictedShotRenderAt - stats.guestFireSentAt;
  }).not.toBeNull();
  const stats = await page.evaluate(() => window.__harnessStats);
  const perf = await readPerf(guest);
  expect(perf.predictedShotRenderAt - stats.guestFireSentAt).toBeLessThan(70);
  await page.waitForTimeout(180);
  expect((await readPerf(guest)).pendingShotActive).toBe(true);
  await expect
    .poll(async () => (await readPerf(guest)).pendingShotActive)
    .toBe(false);
});

test("renderer timing diagnostics report rolling percentiles", async ({ page }) => {
  await openHarness(page);
  await startGame(page);
  await expect.poll(async () => {
    const perf = await readPerf(ownerFrame(page));
    return [perf?.simulationP95Ms, perf?.drawP95Ms, perf?.frameP95Ms].every(
      (value) => typeof value === "number" && Number.isFinite(value) && value >= 0,
    );
  }).toBe(true);
});

test("renderer caches bubble artwork without rebuilding each frame", async ({
  page,
}) => {
  await openHarness(page);
  await startGame(page);
  const owner = ownerFrame(page);
  await expect.poll(async () => {
    const perf = await readPerf(owner);
    return (
      perf?.spriteCacheSize === 18 &&
      perf?.staticLayerBuilds === 1 &&
      perf?.staticLayerWidth === 540 &&
      perf?.staticLayerHeight === 700
    );
  }).toBe(true);

  const before = await readPerf(owner);
  await page.waitForTimeout(250);
  const after = await readPerf(owner);
  expect(after.spriteCacheBuilds).toBe(18);
  expect(after.staticLayerBuilds).toBe(1);
  expect(after.spriteCacheBuilds).toBe(before.spriteCacheBuilds);
});

test("canvas pixel ratio is capped and cache rebuilds only when it changes", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "devicePixelRatio", {
      configurable: true,
      value: 3,
    });
  });
  await openHarness(page);
  await startGame(page);
  const owner = ownerFrame(page);
  const canvas = owner.locator("canvas");

  await expect.poll(async () => (await readPerf(owner))?.effectivePixelRatio).toBe(2);
  await expect
    .poll(async () => canvas.evaluate((node) => [node.width, node.height]))
    .toEqual([960, 1280]);
  const before = await readPerf(owner);

  await owner.locator("body").evaluate(() => {
    Object.defineProperty(window, "devicePixelRatio", {
      configurable: true,
      value: 1,
    });
    window.dispatchEvent(new Event("resize"));
  });
  await expect.poll(async () => (await readPerf(owner))?.effectivePixelRatio).toBe(1);
  await expect.poll(async () => (await readPerf(owner))?.staticLayerBuilds).toBe(2);

  await owner.locator("body").evaluate(() => window.dispatchEvent(new Event("resize")));
  await page.waitForTimeout(100);
  const afterSameRatio = await readPerf(owner);
  expect(afterSameRatio.staticLayerBuilds).toBe(before.staticLayerBuilds + 1);
  expect(afterSameRatio.spriteCachePixelRatio).toBe(1);
});
