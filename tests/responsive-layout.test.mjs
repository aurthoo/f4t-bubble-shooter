import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const css = readFileSync(new URL("../src/App.css", import.meta.url), "utf8");
const gameComponent = readFileSync(
  new URL("../src/components/BubbleShooter.tsx", import.meta.url),
  "utf8",
);

const rule = (selector) => {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`${escapedSelector}\\s*\\{([^}]*)\\}`));
  assert.ok(match, `Expected a CSS rule for ${selector}`);
  return match[1];
};

test("scales overlay layout with the rendered game canvas", () => {
  assert.match(rule(".wrap"), /container-type:\s*inline-size/);
  assert.match(rule("#root"), /width:\s*100%/);
  assert.match(rule("main"), /width:\s*100%/);
  assert.match(rule(".overlay"), /gap:\s*clamp\([^;]*cqi/);
  assert.match(rule(".overlay"), /padding:\s*clamp\([^;]*cqi/);
  assert.match(rule(".icon-big"), /font-size:\s*clamp\([^;]*cqi/);
  assert.match(rule(".title"), /font-size:\s*clamp\([^;]*cqi/);
  assert.match(rule(".tip"), /font-size:\s*clamp\([^;]*cqi/);
});

test("puts the score HUD above the canvas instead of over it", () => {
  assert.match(rule(".wrap"), /display:\s*flex;\s*flex-direction:\s*column/);
  assert.match(rule(".hud"), /flex:\s*0 0 auto/);
  assert.doesNotMatch(rule(".hud"), /position:\s*absolute/);
  assert.match(rule(".hud"), /background:\s*rgba\(8, 17, 28, 0\.92\)/);
});

test("uses the bubble shooter canvas aspect ratio in the layout rules", () => {
  assert.match(rule(".wrap"), /width:\s*min\(480px, 100%, max\(240px, calc\(\(100svh - 180px\) \* 0\.75\)\)\)/);
  assert.doesNotMatch(gameComponent, /width: "min\(520px/);
});
