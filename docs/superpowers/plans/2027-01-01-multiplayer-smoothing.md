# Multiplayer Smoothing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the score HUD readable and keep the guest's view of the shared board smooth and current under jittery or lossy room networking.

**Architecture:** The owner remains the only game simulator. Actions and discrete state transitions stay on TCP; moving snapshots use UDP plus sparse TCP keyframes, all sharing the monotonic revision sequence. Guests buffer accepted worlds and interpolate only compatible visual motion while applying board/score/phase changes atomically.

**Tech Stack:** React 19, TypeScript, Vite, Zustand, Playwright, Vitest, Free4Talk TCP/UDP client.

**Spec:** `docs/superpowers/specs/2027-01-01-multiplayer-smoothing-design.md`

## Global Constraints

- Existing app protocol version remains v1 unless implementation work demonstrates a wire-format change is unavoidable.
- `FIRE`, `READY`, `JOIN`, `HELLO`, lobby messages, and discrete phase/round results remain TCP messages.
- Only high-frequency `STATE` snapshots during an active projectile/effect use UDP. They remain complete, validated snapshots with monotonic epoch/revision values.
- The owner remains the only simulator and authority for board changes, scoring, and outcomes.
- Guests interpolate display-only motion and do not step the game or alter the grid, collision, score, or result.
- No new runtime dependencies.

## Review Focus

- **Cross-transport reordering:** an old TCP keyframe or UDP snapshot must not roll back a newer state. Add protocol unit tests proving current revisions win and duplicate/stale revisions are ignored.
- **UDP loss or jitter:** guests must keep rendering, accept sparse TCP keyframes, and converge after discrete updates. Add deterministic harness loss/jitter assertions for final grid hash, scores, and phase.
- **Discrete board changes:** interpolation must not blend across a landed projectile or changed grid. Add render-buffer tests for board/epoch/phase boundaries.
- **Bounded buffering:** prolonged packet loss must not grow memory or render delay without limit. Add a buffer-capacity test and harness assertion.
- **HUD contrast:** score and label colors must be explicit and light against the dark background. Add computed-style assertions.

---

### Task 1: Score HUD contrast

**Files:**
- Modify: `src/App.css`
- Test: `e2e/multiplayer.spec.js`

**Interfaces:** Existing HUD DOM remains unchanged. Set explicit light foreground colors on `.hud-player`, `.hud-round`, and `.hud-best`; keep the existing muted blue label color where it already provides sufficient contrast.

- [x] **Step 1: Add failing computed-style coverage**

Add an E2E assertion that `.hud-player span`, `.hud-round span`, and `.hud-best span` have a light computed color (RGB channels all at least 220) on both owner and guest after the round starts.

- [x] **Step 2: Run the focused E2E test and confirm failure**

Run: `pnpm test:e2e --grep "score HUD sits above the canvas"`
Expected: FAIL because score values currently inherit the browser's black default.

- [x] **Step 3: Set explicit HUD foreground colors**

Set readable light text colors on the value-bearing HUD containers in `src/App.css`; preserve existing layout and local-player border highlight.

- [x] **Step 4: Run the focused E2E test**

Run: `pnpm test:e2e --grep "score HUD sits above the canvas"`
Expected: PASS with the current layout assertions and new computed-color assertions.

### Task 2: Mixed transport with revision safety

**Files:**
- Modify: `src/hooks/useMultiplayerSession.ts`
- Modify: `tests/multiplayer.test.ts`
- Modify: `e2e/harness.html`
- Modify: `e2e/perf-check.spec.js`
- Modify: `AGENTS.md`
- Modify: `docs/Integration-Protocol.md`

**Interfaces:** `Free4TalkClient` already exposes `sendTcpMessage` and `sendUdpMessage`. Add transport-specific helpers internally; preserve the public multiplayer action interface and protocol v1 message shape.

- [x] **Step 1: Add stale cross-transport revision tests**

Use the existing tests in `tests/multiplayer.test.ts` for higher, equal, lower, and older-epoch revisions; they already cover the transport-independent revision contract. See the execution ledger for why no duplicate reducer test was added.

- [x] **Step 2: Run the focused multiplayer tests to establish the revision baseline**

Run: `pnpm exec vitest run tests/multiplayer.test.ts`
Expected: existing revision rules pass. The helper is transport-agnostic, so transport handling will be verified in the mixed-transport harness cases below.

- [x] **Step 3: Add TCP/UDP send paths**

Keep normal `broadcast` on TCP for actions and discrete states. In `onFrame`, allocate the next owner revision for each live snapshot and send it over UDP at the high-rate cadence. While motion remains active, also send a sparse TCP keyframe at 5 Hz. Send a reliable TCP snapshot immediately when `step()` reports a collision/discrete event (`snap`, `miss`, `pop`, `drop`, or `row`), so a final board change is delivered even when no projectile/effect remains to trigger another live snapshot. Continue sending the accepted `FIRE` reply, pause/resume, and round result immediately over TCP.

- [x] **Step 4: Extend the relay harness with deterministic UDP delay, reorder, and loss controls**

Preserve existing TCP relay behavior. Apply configurable delay/jitter/drop only to messages marked `protocol: "UDP"`. Track per-transport state counts in perf mode.

- [x] **Step 5: Add a reliable fallback and revision test**

Add an E2E case where UDP snapshots are dropped while TCP keyframes continue; assert the guest receives revisions, renders, and reaches the same settled scores/phase as the owner. Add a case where a delayed lower-revision UDP packet arrives after a newer TCP transition and assert the transition remains visible.

- [x] **Step 6: Run focused multiplayer and harness tests**

Run: `pnpm exec vitest run tests/multiplayer.test.ts`
Run: `pnpm test:e2e --grep "revision|UDP|fallback"`
Expected: revision unit tests and deterministic mixed-transport E2E cases pass.

- [x] **Step 7: Update protocol guidance**

Document that client actions and discrete states use TCP, active motion snapshots use UDP plus sparse 5 Hz TCP keyframes, and both share a monotonic cross-transport revision sequence. Update `AGENTS.md` and `docs/Integration-Protocol.md` consistently.

### Task 3: Bounded guest snapshot interpolation

**Files:**
- Create: `src/utils/worldInterpolation.ts`
- Modify: `src/hooks/useMultiplayerSession.ts`
- Modify: `src/components/BubbleShooter.tsx`
- Modify: `tests/multiplayer.test.ts` (or a dedicated test file added to the test script)

**Interfaces:** Add pure helpers `pushWorldSnapshot(buffer, world, receivedAt)` and `sampleWorldSnapshots(buffer, now)` with a bounded buffer. Expose a hook callback `getRenderWorld(now): BubbleShooterWorld | null`; owners return the authoritative world, guests return an interpolated display copy or latest accepted world.

- [x] **Step 1: Write interpolation unit tests**

Test linear projectile-position interpolation between compatible snapshots, atomic selection for changed grid/phase/epoch, fallback to the newest world when there is no valid pair, and bounded buffer size.

- [x] **Step 2: Run interpolation tests and confirm failure**

Run: `pnpm exec vitest run tests/multiplayer.test.ts`
Expected: FAIL because the interpolation helper does not yet exist.

- [x] **Step 3: Implement bounded pure snapshot helpers**

Keep timestamps local to the receiving guest; do not compare clocks between participants. Choose the interpolation delay from the deterministic harness results, cap retained samples, and interpolate only projectile/effect positions when discrete board state is compatible. Never call `step` from the guest path.

- [x] **Step 4: Wire the render callback into the animation loop**

Keep `worldRef` as the latest authoritative state. The owner continues to step and draw that world. The guest calls `getRenderWorld(time)` once per frame and draws that returned display copy. Clear the buffer on epoch changes and non-playing transitions.

- [x] **Step 5: Add perf-only render diagnostics**

Under `?perf=1`, expose accepted transport counts, current buffer depth, and a deterministic hash of the rendered discrete grid. Do not expose diagnostics in normal runtime.

- [x] **Step 6: Verify interpolation and loss behavior**

Run: `pnpm exec vitest run tests/multiplayer.test.ts`
Run: `pnpm test:e2e --grep "UDP|fallback|interpolat|score HUD"`
Expected: unit tests pass; owner and guest stay at render pace, guest buffer remains bounded, and settled grid hash/scores/phase converge with jitter and UDP loss.

### Task 4: Full verification and project guidance

**Files:**
- Modify: `AGENTS.md`
- Modify: `docs/Integration-Protocol.md`
- Review: all files changed in Tasks 1–3

- [x] **Step 1: Run unit and layout tests**

Run: `pnpm test`
Expected: all Node and Vitest tests pass.

- [x] **Step 2: Run the full Playwright suite**

Run: `pnpm test:e2e`
Expected: multiplayer, mock-parent, mobile, and perf scenarios pass.

- [x] **Step 3: Run build and lint**

Run: `pnpm build`
Run: `pnpm lint`
Expected: both commands exit successfully.

- [x] **Step 4: Record manual real-room check**

In Free4Talk dev mode with two browser profiles, verify host/guest remain aligned during simultaneous fire and the guest recovers visibly when live UDP frames are interrupted. The real room/profile was unavailable, so this remains a manual release check; the local lossy/jitter harness passed.
