# Bubble Swap Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a player click or tap their next bubble to exchange it with their current bubble before firing.

**Architecture:** Add a pure per-shooter swap operation, route guest requests through a new owner-validated SWAP message, and detect clicks on the existing next-bubble location in the canvas input handlers. State snapshots continue to render both clients.

**Tech Stack:** React, TypeScript, Zustand session state, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2027-01-01-bubble-swap-design.md`

## Global Constraints

- Owner remains the only authority for the shared world.
- A player may only swap their own shooter, during play, while it has no projectile.
- No new runtime dependencies or game-state persistence.

## Review Focus

- A click/tap on the visible next bubble must swap without also firing.
- A swap request from a spectator, wrong seat, wrong epoch, or while a projectile is active must not mutate state.
- Both owner and guest must see the accepted swap through normal state rendering.

---

### Task 1: Implement authoritative bubble swapping

**Files:**
- Modify: `src/utils/bubbleShooter.ts`
- Modify: `src/utils/multiplayer.ts`
- Modify: `src/hooks/useMultiplayerSession.ts`
- Modify: `src/components/BubbleShooter.tsx`
- Test: `tests/bubbleShooter.test.ts`
- Test: `tests/multiplayer.test.ts`
- Test: `e2e/multiplayer.spec.js`

- [x] **Step 1: Write failing logic, authority, and UI tests**

  Assert that swap exchanges the two colors for the selected shooter only; owner reducer accepts a valid seated player's SWAP, and rejects in-flight, wrong-seat, wrong-epoch, and spectator requests. Add an E2E scenario proving a guest tap on its next-bubble location swaps the guest colors on both screens and does not launch a projectile.

- [x] **Step 2: Run those tests and confirm the missing swap behavior fails**

  Run: `pnpm exec vitest run tests/bubbleShooter.test.ts tests/multiplayer.test.ts`
  Expected: new assertions fail because SWAP is not implemented.

- [x] **Step 3: Implement the pure swap and protocol action**

  Add `swapBubbles(world, shooter): boolean` in `bubbleShooter.ts`; return false unless the game is playing and that shooter has no projectile. Add `SWAP { v, kind, epoch, shooter }`, authorize it in `reduceOwnerMessage`, and expose `actions.swap()` to reduce locally for the owner or send to the owner for a guest.

- [x] **Step 4: Add the next-bubble input target**

  Add a coordinate hit check around `(shooterX +/- 52, SHOOTER_Y)` using the existing pointer coordinate conversion. A hit requests swap and prevents the same pointer event from firing.

- [x] **Step 5: Run focused and full verification**

  Run: `pnpm exec vitest run tests/bubbleShooter.test.ts tests/multiplayer.test.ts`, then `pnpm test`, `pnpm test:e2e`, and `pnpm lint`.
  Expected: all tests pass; lint has no new errors. Result: `pnpm test` passed (8 Node checks and 48 Vitest tests), `pnpm test:e2e` passed (37 Chromium/WebKit tests), and `pnpm lint` passed with one pre-existing `canPlay` dependency warning in `BubbleShooter.tsx`.
