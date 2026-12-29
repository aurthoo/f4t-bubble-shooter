import { chromium } from "playwright";
const browser = await chromium.launch();
const page = await browser.newPage();
page.on("console", (msg) => console.log("[console]", msg.text()));
await page.goto("http://localhost:4173/e2e/harness.html");
await page.waitForTimeout(3000);
for (const id of ["owner", "guest"]) {
  const frame = page.frameLocator(`#${id}`);
  console.log(`=== ${id} ===`);
  console.log((await frame.locator("body").innerText()).slice(0, 1200));
}
await browser.close();
