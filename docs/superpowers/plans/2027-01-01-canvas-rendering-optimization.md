# Canvas Rendering Optimization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Reduce repeated Canvas 2D work and high-DPI pixel cost while keeping the current game visuals and multiplayer rendering behavior.

**Architecture:** Keep `BubbleShooter.tsx` as the owner of the animation loop, but move reusable sprite and static-layer creation into focused helpers in `src/utils/canvasRenderer.ts`. Build a bounded cache for the three bubble radii and six colors at the effective canvas pixel ratio, reuse a background/death-line canvas, and draw dynamic board and effect state as today. Expose rolling timing percentiles only under `?perf=1`.

**Tech Stack:** React, TypeScript, Canvas 2D, Playwright, Vitest.

**Spec:** `docs/superpowers/specs/2027-01-01-canvas-rendering-optimization-design.md`

## Global Constraints

- Keep the 480×640 logical coordinate system.
- Use Canvas 2D and no new runtime dependencies.
- Keep game rules, multiplayer authority, snapshot frequency, and interpolation unchanged.
- Guest rendering must remain presentational and use authoritative snapshots.
- The initial effective canvas pixel-ratio cap is 2.
- Perf diagnostics remain opt-in under `?perf=1` and must not log each frame.

## Review Focus

- Effective pixel ratio below 1 or above 2 — test that backing dimensions remain positive and never exceed 2× logical size per axis.
- Device pixel ratio changes after mount — test that cached layers rebuild once at the new effective ratio.
- Sprite cache reuse across frames — assert a bounded cache of 18 sprites (six colors × three radii) without per-frame rebuilds.
- Canvas context unavailable for an offscreen surface — preserve a safe vector drawing fallback.
- Guest snapshots with changing boards — preserve rendered grid hash convergence and existing buffer bounds.

---

### Task 1: Add bounded renderer diagnostics

**Files:**
- Modify: `src/components/BubbleShooter.tsx`
- Modify: `e2e/perf-check.spec.js`

**Interfaces:**
- Produces perf-only fields `simulationP95Ms`, `drawP95Ms`, and `frameP95Ms`, plus render cache counts used by later tasks.
- Keep existing `window.__bubblePerf` counters and opt-in behavior.

- [x] **Step 1: Add a failing Playwright check for timing fields**

Add a test that starts a game with `?perf=1`, waits for enough frames to fill a 120-sample ring buffer, and asserts all three p95 fields are finite non-negative numbers. Do not assert hardware-specific upper bounds.

- [x] **Step 2: Run the targeted test and confirm it fails because fields are absent**

Run: `pnpm test:e2e --grep "renderer timing diagnostics"`
Expected: FAIL because the p95 fields are not present.

- [x] **Step 3: Record fixed-size timing samples in the animation loop**

Measure owner `step()` time separately from drawing (`drawWorld` and pending-shot preview) and total frame work. Keep rolling samples in a 120-entry ring buffer and publish p95 values in `__bubblePerf`; do not allocate or log per frame beyond the fixed storage.

- [x] **Step 4: Verify the diagnostics test passes**

Run: `pnpm test:e2e --grep "renderer timing diagnostics"`
Expected: PASS with finite timing values and no console logging.

### Task 2: Cache bubble sprites and static scene artwork

**Files:**
- Create: `src/utils/canvasRenderer.ts`
- Modify: `src/components/BubbleShooter.tsx`
- Modify: `e2e/perf-check.spec.js`

**Interfaces:**
- `createBubbleSpriteCache(pixelRatio: number): BubbleSpriteCache`
- `drawCachedBubble(ctx, cache, x, y, radius, color, alpha): boolean`; return `false` when cache creation failed so the caller can use the existing vector path.
- `createStaticSceneLayer(pixelRatio: number): HTMLCanvasElement | null`
- `drawStaticSceneLayer(ctx, layer): void`

- [x] **Step 1: Add a failing Playwright check for bounded cache creation and reuse**

Assert under `?perf=1` that the sprite cache contains 18 entries, its build count stays unchanged over additional frames, and the scene layer was built once at the active effective pixel ratio.

- [x] **Step 2: Run the targeted test and confirm it fails because cache fields are absent**

Run: `pnpm test:e2e --grep "renderer caches bubble artwork"`
Expected: FAIL because cache diagnostics are not present.

- [x] **Step 3: Implement the cache helpers**

Use detached canvases. Cache all six colors at radii `BUBBLE_R - 1`, `BUBBLE_R - 3`, and `15`, preserving the existing fill, highlight, and outline artwork. Paint the existing gradient background and dashed death line into a static scene layer. Return `null`/`false` safely if a 2D context cannot be created.

- [x] **Step 4: Integrate cached rendering into `BubbleShooter.tsx`**

Use cached sprites in `drawBubble` calls and the cached static layer in `drawWorld`. Preserve alpha via `globalAlpha`, preserve shake transforms, and retain the vector bubble path as fallback.

- [x] **Step 5: Verify cache creation and reuse**

Run: `pnpm test:e2e --grep "renderer caches bubble artwork"`
Expected: PASS; exactly 18 bubble sprites are reused and the static layer does not rebuild during steady-state frames.

### Task 3: Cap backing-store pixel ratio and verify game behavior

**Files:**
- Modify: `src/components/BubbleShooter.tsx`
- Modify: `e2e/perf-check.spec.js`
- Modify: `tests/multiplayer.test.ts` only if a pure ratio helper is extracted

**Interfaces:**
- Effective ratio is `Math.min(Math.max(window.devicePixelRatio || 1, 1), 2)`.
- Backing dimensions are `Math.round(W * effectiveRatio)` × `Math.round(H * effectiveRatio)`.
- Rebuild sprite and static caches only when the effective ratio changes.

- [x] **Step 1: Add a failing Playwright check for ratio bounds and resize rebuild behavior**

In perf mode, assert effective ratio is between 1 and 2, backing dimensions match the effective ratio, and changing mocked `devicePixelRatio` followed by resize rebuilds caches once.

- [x] **Step 2: Run the targeted test and confirm it fails on uncapped high-DPI sizing or missing diagnostics**

Run: `pnpm test:e2e --grep "canvas pixel ratio is capped"`
Expected: FAIL before implementation.

- [x] **Step 3: Apply the ratio cap and rebuild caches only on ratio changes**

Update `fit()` to set the backing store and transform from the effective ratio. Keep the CSS canvas size and logical drawing coordinates unchanged. Reuse existing caches if resize does not change the effective ratio.

- [x] **Step 4: Verify ratio and cache rebuild behavior**

Run: `pnpm test:e2e --grep "canvas pixel ratio is capped"`
Expected: PASS for standard and mocked high-DPI values.

- [x] **Step 5: Run full verification**

Run: `pnpm test && pnpm test:e2e`
Expected: unit tests pass; E2E confirms render loops, guest snapshot convergence, delayed guest feedback, multiplayer pause/resume, and mobile layout remain intact.

### Task 4: Inspect visual output on mobile sizes

**Files:**
- No code changes unless an issue is found.

- [x] **Step 1: Run the existing mobile E2E viewport checks**

Run: `pnpm test:e2e --grep "phone viewport|mobile"`
Expected: no horizontal overflow and canvas remains correctly sized.

- [x] **Step 2: Inspect the game at effective ratios 1 and 2**

Compare screenshots for bubble edge sharpness, highlight placement, and dashed death-line appearance. If there is visible regression, tune cache resolution without changing logical game geometry.
