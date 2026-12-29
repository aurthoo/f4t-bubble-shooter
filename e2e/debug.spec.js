import { test, expect } from "@playwright/test";

const ownerFrame = (page) => page.frameLocator("#owner");
const guestFrame = (page) => page.frameLocator("#guest");

test("debug initial compare", async ({ page }) => {
  await page.goto("/e2e/harness.html");
  const owner = ownerFrame(page);
  const guest = guestFrame(page);
  await expect(owner.locator(".lobby-title")).toHaveText("Bubble Shooter");
  await expect(guest.locator(".lobby-title")).toHaveText("Bubble Shooter");

  await guest.getByRole("button", { name: "JOIN AS P2" }).click();
  await owner.getByRole("button", { name: "READY" }).click();
  await guest.getByRole("button", { name: "READY" }).click();
  await expect(owner.getByRole("button", { name: "START" })).toBeEnabled();
  await owner.getByRole("button", { name: "START" }).click();
  await expect(owner.locator("canvas")).toBeVisible();
  await page.waitForTimeout(2500);

  await owner.locator("canvas").screenshot({ path: "/tmp/o3.png" });
  await guest.locator("canvas").screenshot({ path: "/tmp/g3.png" });
});
