import { test, expect } from "@playwright/test";

const HARNESS = "/e2e/harness.html";

const ownerFrame = (page) => page.frameLocator("#owner");
const guestFrame = (page) => page.frameLocator("#guest");

async function openHarness(page) {
  await page.goto(HARNESS);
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

  await guest.getByRole("button", { name: "JOIN AS P2" }).click();
  await expect(owner.getByText("Player 2").first()).toBeVisible();

  await owner.getByRole("button", { name: "READY" }).click();
  await guest.getByRole("button", { name: "READY" }).click();
  await expect(owner.getByRole("button", { name: "START" })).toBeEnabled();

  await owner.getByRole("button", { name: "START" }).click();
  await expect(owner.locator("canvas")).toBeVisible();
  await expect(guest.locator("canvas")).toBeVisible();
}

const scores = async (frame) => {
  const players = frame.locator(".hud-player");
  const read = async (index) =>
    Number((await players.nth(index).locator("span").textContent()) ?? 0);
  return { p1: await read(0), p2: await read(1) };
};

const fire = async (frame, x = 240, y = 320) => {
  await frame.locator("#wrap").click({ position: { x, y } });
};

test("lobby only renders START when both players are ready", async ({
  page,
}) => {
  await openHarness(page);

  const owner = ownerFrame(page);
  await expect(owner.getByRole("button", { name: "START" })).toHaveCount(0);
  await expect(owner.getByText("Waiting for opponent")).toBeVisible();

  const guest = guestFrame(page);
  await expect(guest.getByRole("button", { name: "JOIN AS P2" })).toBeVisible();
  await expect(guest.getByText("Host · P1").first()).toBeVisible();
});

test("guest swaps its next bubble without firing and both screens update", async ({
  page,
}) => {
  await page.goto(`${HARNESS}?perf=1`);
  await expect(ownerFrame(page).locator(".lobby-title")).toHaveText(
    "Bubble Shooter",
  );
  await expect(guestFrame(page).locator(".lobby-title")).toHaveText(
    "Bubble Shooter",
  );
  await startGame(page);

  const owner = ownerFrame(page);
  const guest = guestFrame(page);
  const readColors = (frame) =>
    frame.locator("body").evaluate(() => window.__bubblePerf.shooterColors);
  await expect
    .poll(() =>
      guest.locator("body").evaluate(() => window.__bubblePerf.frames),
    )
    .toBeGreaterThan(1);
  const ownerBefore = await readColors(owner);
  const guestBefore = await readColors(guest);
  const shotsBefore = await guest
    .locator("body")
    .evaluate(() => window.__bubblePerf.shots);

  const canvasSize = await guest.locator("canvas").evaluate((canvas) => ({
    width: canvas.getBoundingClientRect().width,
    height: canvas.getBoundingClientRect().height,
  }));
  await guest.locator("canvas").click({
    position: { x: (412 / 480) * canvasSize.width, y: (584 / 640) * canvasSize.height },
  });

  await expect.poll(() => readColors(guest)).toEqual([
    guestBefore[0],
    guestBefore[1],
    guestBefore[3],
    guestBefore[2],
  ]);
  await expect.poll(() => readColors(owner)).toEqual([
    ownerBefore[0],
    ownerBefore[1],
    ownerBefore[3],
    ownerBefore[2],
  ]);
  expect(
    await guest.locator("body").evaluate(() => window.__bubblePerf.shots),
  ).toBe(shotsBefore);

  const ownerColorsBefore = await readColors(owner);
  const ownerShotsBefore = await owner
    .locator("body")
    .evaluate(() => window.__bubblePerf.shots);
  const ownerCanvasSize = await owner.locator("canvas").evaluate((canvas) => ({
    width: canvas.getBoundingClientRect().width,
    height: canvas.getBoundingClientRect().height,
  }));
  await owner.locator("canvas").click({
    position: {
      x: (68 / 480) * ownerCanvasSize.width,
      y: (584 / 640) * ownerCanvasSize.height,
    },
  });
  await expect.poll(() => readColors(owner)).toEqual([
    ownerColorsBefore[1],
    ownerColorsBefore[0],
    ownerColorsBefore[2],
    ownerColorsBefore[3],
  ]);
  expect(
    await owner.locator("body").evaluate(() => window.__bubblePerf.shots),
  ).toBe(ownerShotsBefore);
});

test("guest joins, both ready, owner starts, both fire and converge", async ({
  page,
}) => {
  await openHarness(page);
  await startGame(page);

  const ownerScores = async () => scores(ownerFrame(page));
  const guestScores = async () => scores(guestFrame(page));

  for (let index = 0; index < 30; index += 1) {
    const y = 260 + (index % 4) * 50;
    await fire(ownerFrame(page), 240, y);
    await fire(guestFrame(page), 240, y);
    await page.waitForTimeout(200);
  }

  const finalOwner = await ownerScores();
  const finalGuest = await guestScores();
  expect(finalOwner).toEqual(finalGuest);

  const ownerRound = await ownerFrame(page).locator(".hud-round span").textContent();
  const guestRound = await guestFrame(page).locator(".hud-round span").textContent();
  expect(ownerRound).toBe(guestRound);
});

test("score HUD sits above the canvas and the mute control stays clickable", async ({
  page,
}) => {
  await openHarness(page);
  await startGame(page);

  const owner = ownerFrame(page);
  const guest = guestFrame(page);
  const layout = await owner.locator("main").evaluate((main) => {
    const hud = main.querySelector(".hud");
    const canvas = main.querySelector("canvas");
    const hudRect = hud.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    const font = (selector) =>
      parseFloat(getComputedStyle(hud.querySelector(selector)).fontSize);
    return {
      hudBottom: hudRect.bottom,
      canvasTop: canvasRect.top,
      hudOverflow: hud.scrollWidth - hud.clientWidth,
      playerFont: font(".hud-player span"),
      roundFont: font(".hud-round span"),
      bestFont: font(".hud-best span"),
      mute: main.querySelector("#mute-btn"),
    };
  });
  const valueColors = await Promise.all(
    [owner, guest].map((frame) =>
      frame.locator(".hud-player span, .hud-round span, .hud-best span").evaluateAll((values) =>
        values.map((value) => getComputedStyle(value).color),
      ),
    ),
  );

  expect(layout.hudBottom).toBeLessThanOrEqual(layout.canvasTop + 0.5);
  expect(layout.hudOverflow).toBeLessThanOrEqual(1);
  expect(layout.playerFont).toBeLessThanOrEqual(16);
  expect(layout.roundFont).toBeLessThanOrEqual(14);
  expect(layout.bestFont).toBeLessThanOrEqual(14);
  expect(layout.mute).not.toBeNull();
  for (const colors of valueColors) {
    expect(colors).toHaveLength(4);
    for (const color of colors) {
      const channels = color.match(/\d+/g)?.slice(0, 3).map(Number) ?? [];
      expect(channels).toHaveLength(3);
      expect(channels.every((channel) => channel >= 220)).toBe(true);
    }
  }

  await owner.locator("#mute-btn").click();
  await expect(owner.locator("#mute-btn")).toHaveAttribute(
    "aria-label",
    "Unmute sound",
  );
  await owner.locator("#mute-btn").click();
  await expect(owner.locator("#mute-btn")).toHaveAttribute(
    "aria-label",
    "Mute sound",
  );
});

test("mobile game board maximizes width without clipping on short screens", async ({
  page,
}) => {
  await openHarness(page);
  await startGame(page);
  await page.locator("#owner").evaluate((frame) => {
    frame.style.height = "600px";
  });

  const dimensions = await ownerFrame(page)
    .locator("main")
    .evaluate((main) => {
      const board = main.querySelector("#wrap");
      const canvas = main.querySelector("canvas");
      const rect = canvas.getBoundingClientRect();
      return {
        boardWidth: board.getBoundingClientRect().width,
        availableWidth: main.clientWidth,
        canvasAspectRatio: rect.width / rect.height,
        canvasBottom: rect.bottom,
        viewportHeight: window.innerHeight,
      };
    });

  const heightFitWidth = Math.max(
    240,
    (dimensions.viewportHeight - 96) * 0.75,
  );
  expect(dimensions.boardWidth).toBeCloseTo(
    Math.min(480, dimensions.availableWidth, heightFitWidth),
    1,
  );
  expect(dimensions.canvasBottom).toBeLessThanOrEqual(dimensions.viewportHeight);
  expect(dimensions.canvasAspectRatio).toBeCloseTo(0.75, 2);
});

// The rAF effect calls fit() on every run, and fit() resizes the canvas
// (clearing it). Counting width/height writes therefore catches render-loop
// restarts that a snapshot-driven re-render would otherwise hide.
async function instrumentCanvasResets(frame) {
  await frame.locator("canvas").evaluate((canvas) => {
    const widthDescriptor = Object.getOwnPropertyDescriptor(
      HTMLCanvasElement.prototype,
      "width",
    );
    const heightDescriptor = Object.getOwnPropertyDescriptor(
      HTMLCanvasElement.prototype,
      "height",
    );
    if (!widthDescriptor || !widthDescriptor.set) return;
    if (!heightDescriptor || !heightDescriptor.set) return;

    let resets = 0;

    Object.defineProperty(canvas, "width", {
      configurable: true,
      get: () => widthDescriptor.get.call(canvas),
      set: (value) => {
        resets += 1;
        widthDescriptor.set.call(canvas, value);
      },
    });
    Object.defineProperty(canvas, "height", {
      configurable: true,
      get: () => heightDescriptor.get.call(canvas),
      set: (value) => {
        resets += 1;
        heightDescriptor.set.call(canvas, value);
      },
    });

    window.__canvasResets = () => resets;

    let frames = 0;
    const tick = () => {
      frames += 1;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    window.__rafFrames = () => frames;
  });
  return {
    resets: () => frame.locator("body").evaluate(() => window.__canvasResets()),
    frames: () => frame.locator("body").evaluate(() => window.__rafFrames()),
  };
}

test("render loops stay alive and on pace across peer snapshots", async ({
  page,
}) => {
  await openHarness(page);
  await startGame(page);
  await page.waitForTimeout(500);

  const owner = ownerFrame(page);
  const guest = guestFrame(page);
  const ownerReads = await instrumentCanvasResets(owner);
  const guestReads = await instrumentCanvasResets(guest);
  const ownerBeforeResets = await ownerReads.resets();
  const guestBeforeResets = await guestReads.resets();
  const ownerBeforeFrames = await ownerReads.frames();
  const guestBeforeFrames = await guestReads.frames();

  const started = Date.now();
  for (let index = 0; index < 8; index += 1) {
    await owner.locator("body").press("Space");
    await page.waitForTimeout(150);
  }
  for (let index = 0; index < 8; index += 1) {
    await guest.locator("body").press("Space");
    await page.waitForTimeout(150);
  }
  const elapsed = (Date.now() - started) / 1000;

  expect((await ownerReads.resets()) - ownerBeforeResets).toBeLessThanOrEqual(1);
  expect((await guestReads.resets()) - guestBeforeResets).toBeLessThanOrEqual(1);
  expect((await ownerReads.frames() - ownerBeforeFrames) / elapsed).toBeGreaterThan(
    50,
  );
  expect(
    (await guestReads.frames() - guestBeforeFrames) / elapsed,
  ).toBeGreaterThan(50);
});

test("host minimize pauses and restore resumes", async ({ page }) => {
  await openHarness(page);
  await startGame(page);

  await page.evaluate(() => window.__harness.minimizeOwner());
  await expect(ownerFrame(page).locator(".overlay-paused")).toBeVisible();
  await expect(guestFrame(page).locator(".overlay-paused")).toBeVisible();

  await page.evaluate(() => window.__harness.restoreOwner());
  await expect(ownerFrame(page).locator(".overlay-paused")).toBeHidden();
  await expect(guestFrame(page).locator(".overlay-paused")).toBeHidden();
});

test("guest leave pauses the round and a new id must reset before joining", async ({
  page,
}) => {
  await openHarness(page);
  await startGame(page);

  await page.evaluate(() => window.__harness.reloadGuest("guest-99"));

  await expect(ownerFrame(page).locator(".overlay-paused")).toBeVisible();
  await expect(
    ownerFrame(page).getByText("A player has left the round."),
  ).toBeVisible();

  await ownerFrame(page)
    .getByRole("button", { name: "END ROUND / BACK TO LOBBY" })
    .click();

  const refreshedGuest = guestFrame(page);
  await expect(refreshedGuest.getByRole("button", { name: "JOIN AS P2" })).toBeVisible();

  await ownerFrame(page).getByRole("button", { name: "READY" }).click();
  await refreshedGuest.getByRole("button", { name: "JOIN AS P2" }).click();
  await refreshedGuest.getByRole("button", { name: "READY" }).click();
  await expect(ownerFrame(page).getByRole("button", { name: "START" })).toBeEnabled();
});

test("guest rejoining with the same id resumes the paused round", async ({
  page,
}) => {
  await openHarness(page);
  await startGame(page);

  await page.evaluate(() => window.__harness.leaveGuest());
  await expect(ownerFrame(page).locator(".overlay-paused")).toBeVisible();

  await page.evaluate(() => window.__harness.rejoinGuest("guest-1"));
  await expect(ownerFrame(page).locator(".overlay-paused")).toBeHidden();
  await expect(guestFrame(page).locator(".overlay-paused")).toBeHidden();
});

test("a late join during a game is a spectator and cannot fire", async ({
  page,
}) => {
  await openHarness(page);
  await startGame(page);
  await page.waitForTimeout(500);

  const before = await scores(ownerFrame(page));
  expect(before.p1 + before.p2).toBeGreaterThanOrEqual(0);

  await page.evaluate(() => window.__harness.lateJoin());

  const late = page.frameLocator("#late-1");
  await expect(late.locator("canvas")).toBeVisible();
  await expect(late.locator(".hud-player").first().locator("small")).toHaveText(
    "P1",
  );
  await expect(late.locator(".hud-player").nth(1).locator("small")).toHaveText(
    "P2",
  );

  await fire(late, 240, 320);
  await fire(late, 120, 400);
  await page.waitForTimeout(1200);

  expect(await scores(ownerFrame(page))).toEqual(before);
  expect(await scores(late)).toEqual(before);
});

test.describe("small phone viewport", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the app fits without horizontal overflow", async ({ page }) => {
    await openHarness(page);

    await page.locator("#owner").evaluate((element) => {
      element.style.width = "390px";
    });
    await page.locator("#guest").evaluate((element) => {
      element.style.width = "390px";
    });

    const overflowFor = async (id) => {
      const handle = await page.$(`#${id}`);
      const frame = await handle.contentFrame();
      return frame.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
    };

    const ownerOverflow = await overflowFor("owner");
    const guestOverflow = await overflowFor("guest");

    expect(ownerOverflow).toBeLessThanOrEqual(1);
    expect(guestOverflow).toBeLessThanOrEqual(1);
  });
});
