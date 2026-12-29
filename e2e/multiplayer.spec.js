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

test("lobby renders and start is gated until both players are ready", async ({
  page,
}) => {
  await openHarness(page);

  const owner = ownerFrame(page);
  await expect(owner.getByRole("button", { name: "START" })).toBeDisabled();
  await expect(owner.getByText("Waiting for opponent")).toBeVisible();

  const guest = guestFrame(page);
  await expect(guest.getByRole("button", { name: "JOIN AS P2" })).toBeVisible();
  await expect(guest.getByText("Host · P1").first()).toBeVisible();
});

test("guest joins, both ready, owner starts, both fire and converge", async ({
  page,
}) => {
  await openHarness(page);
  await startGame(page);

  for (let index = 0; index < 12; index += 1) {
    const y = 300 + (index % 3) * 40;
    await fire(ownerFrame(page), 240, y);
    await fire(guestFrame(page), 240, y);
    await page.waitForTimeout(220);
  }

  const ownerScores = await scores(ownerFrame(page));
  const guestScores = await scores(guestFrame(page));
  expect(ownerScores).toEqual(guestScores);

  const ownerRound = await ownerFrame(page).locator(".hud-round span").textContent();
  const guestRound = await guestFrame(page).locator(".hud-round span").textContent();
  expect(ownerRound).toBe(guestRound);

  await page.waitForTimeout(2500);
  const settledOwner = await ownerFrame(page).locator("canvas").screenshot();
  const settledGuest = await guestFrame(page).locator("canvas").screenshot();
  expect(settledOwner).toEqual(settledGuest);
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

  await refreshedGuest.getByRole("button", { name: "JOIN AS P2" }).click();
  await refreshedGuest.getByRole("button", { name: "READY" }).click();
  await expect(ownerFrame(page).getByRole("button", { name: "START" })).toBeEnabled();
});

test("a late join during a game is a spectator and cannot take seat 2", async ({
  page,
}) => {
  await openHarness(page);
  await startGame(page);

  await page.evaluate(() => window.__harness.lateJoin());

  const late = page.frameLocator("#late-1");
  await expect(late.locator("canvas")).toBeVisible();
  await expect(late.locator(".hud-player").first().locator("small")).toHaveText(
    "P1",
  );
  await expect(late.getByText("Spectator")).toBeVisible();

  const before = await scores(late);
  await fire(late, 240, 320);
  await fire(late, 120, 400);
  await page.waitForTimeout(600);
  expect(await scores(late)).toEqual(before);

  const lateScores = await scores(late);
  expect(lateScores).toEqual(await scores(ownerFrame(page)));
});

test.describe("small phone viewport", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the app fits without horizontal overflow", async ({ page }) => {
    await openHarness(page);

    await page.locator("#owner").evaluate((element) => {
      element.width = 390;
    });
    await page.locator("#guest").evaluate((element) => {
      element.width = 390;
    });

    const ownerOverflow = await ownerFrame(page).evaluate(
      (win) => win.document.documentElement.scrollWidth - win.innerWidth,
    );
    const guestOverflow = await guestFrame(page).evaluate(
      (win) => win.document.documentElement.scrollWidth - win.innerWidth,
    );

    expect(ownerOverflow).toBeLessThanOrEqual(1);
    expect(guestOverflow).toBeLessThanOrEqual(1);
  });
});