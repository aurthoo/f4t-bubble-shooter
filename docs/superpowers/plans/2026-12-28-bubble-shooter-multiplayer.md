# Bubble Shooter Multiplayer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native) or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a lobby, two-player shared-board gameplay with owner-authoritative synchronization, and read-only spectators to the Free4Talk bubble shooter, then verify it in mock and two-client harnesses and real developer mode before resubmitting.

**Architecture:** Keep the pure engine in `src/utils/bubbleShooter.ts` but generalize it to two shooters. Add a pure `src/utils/multiplayer.ts` for wire types, snapshot validation, owner/client reducers, and epoch/revision rules. A session store and controller hook own the Free4Talk relay; `BubbleShooter.tsx` renders two turrets and local input; `Lobby.tsx` owns the lobby. The owner simulates; guests apply snapshots. No server, no game-state persistence, no new runtime dependencies.

**Tech Stack:** React 19, TypeScript, Vite, Zustand, Vitest, Node test runner, Playwright (dev-only E2E).

**Spec:** `docs/superpowers/specs/2026-12-28-bubble-shooter-multiplayer-design.md` (amended with the explicit `JOIN` message needed for the lobby).

## Global Constraints

- Exactly two player seats: host/owner seat 1, first guest seat 2; everyone else is a spectator. No third seat, no teams.
- Simultaneous fire on one shared grid; higher score wins when the wall reaches the bottom; ties draw. No clocks or timeouts.
- Owner/authoritative only. Guests never simulate or mutate the grid or scores. No peer-to-peer, no host election or takeover.
- TCP only for game/state/control messages, via `sendTcpMessage`. Trust the forwarded `from`; never trust a sender id inside a payload.
- Epoch 0 is lobby; each round increments it. Revision is monotonic per epoch. Clients ignore older/duplicate states and malformed snapshots.
- No new runtime dependencies. Playwright is dev-only. No game state in `localStorage`/IndexedDB; the existing `best` is a local personal best, not authoritative.
- Keep constants: canvas 480×640, 11-column staggered grid, `MAX_ANGLE` 1.22, `SHOTS_BEFORE_ROW` 8 total shots. Keep the current feel.
- About 20 Hz `STATE` while a projectile/effect is alive, otherwise on-event; owner renders at 60 Hz; guests render snapshots. No UDP.
- Audio is owner-only; mute on `MINIMIZED` and never auto-unmute.
- Strict TypeScript (`noUnusedLocals`, `noUnusedParameters`, `erasableSyntaxOnly`). Keep `pnpm test`, `pnpm lint`, and `pnpm build` green.
- Commit policy: the owner has not asked for commits. Work on a feature branch and do not commit or push unless explicitly authorized. The commit steps below are checkpoints for when authorization is given.
- Open questions in design §11 are implemented as the stated calls: host-only pause, no re-ready for rematch, and profile names with a text fallback, unless the owner changes them.

## Review Focus

- A stale/duplicate `STATE` from an old epoch/revision after a rematch must be ignored, not roll the board back. Test: client reducer in Task 3 plus the rematch case in Task 8.
- `FIRE` from a spectator or non-seat player during play must be ignored, not applied. Test: owner reducer in Task 4 plus the two-client harness in Task 8.
- A late join mid-game receives `STATE` but cannot take seat 2; only after the host ends/returns to lobby can a new guest join. Test: owner/client reducers in Tasks 3–4 plus the late-join case in Task 8.
- A refresh/new participant id must not inherit an old seat/board/score; a same-id rejoin can resync. Test: client reducer in Task 3 plus the refresh case in Task 8.
- Host hide/minimize pauses and resumes without teleporting; a leaving seated player pauses and a new id cannot fill the seat. Test: controller/harness in Tasks 5 and 8.

---

## Setup

Create feature branch `feat/multiplayer` from clean `develop`. Confirm `git status --short` is empty before starting. Do not commit unless the owner authorizes it.

## Task 1: Handshake spike before game authority

**Files:**

- Record: handshake findings in the task notes/chat; do not add a temporary notes file to the repo.
- Modify: `public/free4talk.js` only if the dev parent origin must be corrected for the harness

**Interfaces:**

- Record the checklist from design §10 Phase 0: OWNER assignment for the first/second opener; second role; late-join state delivery and request; owner refresh/close and whether a guest becomes OWNER; `READY` order/repeats and whether it can arrive before `ME`; TCP latency/background behavior; profile iframe/storage availability; id survival across refresh; confirmation that `PARTICIPANT_LIST` excludes the local participant.
- If the spike contradicts design §7, stop and revise the design before Task 2. Do not build game authority on assumptions.

- [ ] **Step 1: Build the smallest probe**
      Use a tiny probe page or the existing app with temporary logging, plus a mock parent on one origin. Open it in two browser profiles in a Free4Talk developer room (`?app-store-dev=true`, App Store → Add New App) if a real-room check is needed. Record the actual event order and fields.

- [ ] **Step 2: Run the spike and record the findings**
      Exercise: two openers, late joiner, owner refresh/close, guest refresh, repeated/out-of-order control messages, background tab. Note any split-brain or ownership change.

- [ ] **Step 3: Compare against the design and decide**
      If the model matches, continue. If not, update `docs/superpowers/specs/2026-12-28-bubble-shooter-multiplayer-design.md` §7 and get the owner's acknowledgment before proceeding.

- [ ] **Step 4: Verify the probe is removed or clearly temporary**
      Do not ship probe-only logging or debug handles. Commit only if authorized.

## Task 2: Generalize the pure engine to two shooters

**Files:**

- Modify: `src/utils/bubbleShooter.ts`
- Modify: `tests/bubbleShooter.test.ts`

**Interfaces:**

- Replace the single shooter fields with `shooters: [ShooterState, ShooterState]`, where `ShooterState` is `{ shooterX: number; angle: number; current: BubbleColorId; next: BubbleColorId; projectile: Projectile | null; score: number }`.
- Keep `phase`, `grid`, `parity`, a shared `shots` counter, `effects`, and `shake`. Remove `best`, `score`, `angle`, `current`, `next`, and `projectile` from the world root.
- `createWorld(): BubbleShooterWorld` and `startWorld(): BubbleShooterWorld` take no best argument.
- Change signatures to take a shooter index: `aimAt(world, shooter: 0|1, x, y)`, `nudgeAngle(world, shooter, delta)`, `fire(world, shooter)`, `snapTo(world, shooter, x, y)`, `resolveMatch(world, shooter, row, col)`.
- Add `MultiplayerResult { scores: [number, number]; winner: 0|1|"draw"; reason: "wall" }`; change `finishGame(world)` to that return type. Remove `medalFor`.
- Add `shooter: 0|1` to `shoot`, `snap`, `miss`, `pop`, `drop`, `row`, and `over` events.
- `fire` increments the shared `shots`; `land` adds a row when shared `shots % 8 === 0`; `step` processes shooters in order and stops when a result occurs.

**Tests to port/add:**

- Port the setup, aiming, firing, snapping, matching, stepping, and game-over tests to shooter 0; update `makeWorld` to set both shooters and no `best`.
- New: "aiming and firing are per-shooter": aim/fire shooter 1 while shooter 0 has no projectile; shooter 0 can still fire while shooter 1 has a projectile; a second fire on the same shooter returns `[]`.
- New: "resolveMatch scores only the shooter who landed": a three-match credits `shooters[1].score` by 30 and leaves `shooters[0].score` unchanged; a drop caused by that shot also credits shooter 1.
- New: "step advances both projectiles": give both shooters projectiles, step, and assert both are processed and the landing shooter is credited.
- New: "finishGame returns scores and winner/draw": `[120,80]` → winner 0; `[80,120]` → winner 1; `[70,70]` → `"draw"`; phase is `over`; projectiles are cleared. Replace the old best/medal test.

- [ ] **Step 1: Write the failing tests**
      Update `tests/bubbleShooter.test.ts` with the port/new tests above. Run `pnpm test`; expect failures for the missing two-shooter API and result shape.

- [ ] **Step 2: Implement the generalized engine**
      Rewrite the world/functions in `src/utils/bubbleShooter.ts`; keep it pure (no DOM/audio/React). Keep the existing matching/drop/row logic, attributing scores to the shooter whose projectile landed.

- [ ] **Step 3: Run tests and build**
      Run `pnpm test` and `pnpm build`; expect all engine tests and the build to pass. Fix any port/behavior failures.

- [ ] **Step 4: Checkpoint**
      Commit only if the owner has authorized commits; otherwise leave the worktree changes in place.

## Task 3: Wire types, snapshot validation, and client rules

**Files:**

- Create: `src/utils/multiplayer.ts`
- Create: `tests/multiplayer.test.ts`

**Interfaces:**

- `MULTIPLAYER_PROTOCOL_VERSION = 1`; `SeatPlayer { id: string; seat: 1|2; ready: boolean }`; `Seat = 1|2`; `ShooterIndex = 0|1`.
- `SerializedShooter` and `SerializedWorld` as plain JSON-safe shapes: grid, parity, two shooters (`shooterX`, `angle`, `current`, `next`, `projectile`, `score`), shared `shots`, `effects`, `shake`.
- `LobbyState` (`kind:"LOBBY"`, `epoch:0`, `revision`, `players` length 2 with nulls for empty seats) and `LiveState` (`kind:"STATE"`, `epoch`, `revision`, `phase:"playing"|"paused"|"over"`, `players`, `scores`, `world`, optional `result`, optional `pausedReason`).
- `ClientMessage` = `HELLO` | `JOIN {seat:2}` | `FIRE {epoch, shooter, angle}` | `READY {epoch, ready}`.
- `ClientSession { state: SessionState | null; lastRevisions: Map<number, number> }`.
- `serializeWorld(world): SerializedWorld`; `deserializeWorld(data: unknown): BubbleShooterWorld | null` (reject bad cells, row lengths, missing shooters, non-finite numbers, invalid projectile/effect fields; never partially apply).
- `applyClientState(current, incoming): { session: ClientSession; changed: boolean }`: apply `LOBBY` epoch 0 on a higher revision; apply `STATE` when `epoch > currentEpoch`, or `epoch === currentEpoch` with `revision > lastRevisions.get(epoch)`; ignore older/duplicate; reset on a new epoch. Do not apply a `STATE` with epoch 0.
- `mySeatFromState(state, meId): Seat | null` (null when no seat/spectator).
- `resolveHostRole(remoteRoster, me): "owner" | "guest" | "host-lost"` (guest with no OWNER in the remote roster and not the owner is host-lost).

**Tests:**

- Round-trip preserves a two-shooter world including a projectile, scores, grid, parity, and effects; `deserializeWorld` rejects a cell 7, a wrong row length, a missing shooter, and a NaN score.
- `applyClientState` applies a higher revision, ignores equal/lower revisions, switches epochs and resets, ignores an older epoch, and applies a lobby epoch 0 after a live state (host returned to lobby).
- `mySeatFromState` returns seat 1/2 for the local id and null for a spectator/no seat.
- `resolveHostRole` returns `host-lost` for a guest when the remote roster has no OWNER.

- [ ] **Step 1: Write the failing tests**
      Create `tests/multiplayer.test.ts` with the cases above. Run `pnpm test`; expect failures for the missing module/API.

- [ ] **Step 2: Implement wire types, serialization, and client rules**
      Add `src/utils/multiplayer.ts`; keep validation strict and side-effect-free. Use the existing `BubbleShooterWorld` shape from Task 2.

- [ ] **Step 3: Run tests and build**
      Run `pnpm test` and `pnpm build`; expect pass. Fix any type/validation issues.

- [ ] **Step 4: Checkpoint**
      Commit only if authorized.

## Task 4: Owner session reducer

**Files:**

- Modify: `src/utils/multiplayer.ts`
- Modify: `tests/multiplayer.test.ts`

**Interfaces:**

- `OwnerSession { ownerId: string; phase: "lobby"|"playing"|"paused"|"over"|"host-lost"; epoch: number; revision: number; players: Array<SeatPlayer|null>; world: BubbleShooterWorld|null; result?: MultiplayerResult; pausedReason?: "host"|"player-left"; }`
- `createOwnerSession(ownerId): OwnerSession` — lobby, epoch 0, revision 0, seat 1 = owner ready false, seat 2 null, world null.
- `reduceOwnerMessage(session, from, message, roster): { session: OwnerSession; reply?: SessionState }` — handle `HELLO`, `JOIN`, `FIRE`, `READY` exactly as design §7.3; invalid or unauthorized messages leave the session unchanged and return no reply. `HELLO` replies with the current `LOBBY`/`STATE`; `JOIN` assigns seat 2 only in lobby/epoch 0 for a roster non-owner who is not already seated; `READY` toggles a seated player in lobby/epoch 0; `FIRE` validates the sender's seat, epoch, phase/paused, no in-flight projectile, and finite angle within `MAX_ANGLE`, then fires and returns a `STATE` reply.
- `canStart(session): boolean` — lobby, epoch 0, both seats filled, both ready.
- `startRound(session, worldFactory): OwnerSession` — if `canStart`, epoch +1, phase `playing`, new world, clear result/pausedReason, revision +1; otherwise unchanged.
- `pause(session, reason)`, `resume(session, canResume: boolean)`, `endRound(session)` — pause keeps the world/scores; resume only when `canResume` and both seats are filled; end returns lobby, epoch 0, seat 1 owner ready false, seat 2 null, world null, revision +1.
- `serializeOwnerState(session): SessionState` — `LOBBY` epoch 0 or `STATE` with phase/scores/world/result/pausedReason.

**Tests:**

- JOIN by the owner, a non-roster id, an already seated player, or during play is ignored; a valid JOIN assigns seat 2 ready false and returns a `LOBBY` reply with revision +1.
- READY by a non-seat/during play is ignored; a valid ready toggle returns a `LOBBY` reply.
- FIRE from a spectator/non-seat/wrong epoch/bad angle/with a projectile in flight is ignored; a valid FIRE returns a `STATE` with that shooter's projectile and no score change yet.
- `canStart` is false until both seats are filled and ready; `startRound` increments the epoch and creates a playing world; `endRound` clears seat 2 and returns lobby; pause/resume honor `canResume`; serialization matches the client shape and never lowers revision.

- [ ] **Step 1: Write the failing tests**
      Add the cases above to `tests/multiplayer.test.ts`. Run `pnpm test`; expect failures.

- [ ] **Step 2: Implement the owner reducer**
      Add `OwnerSession` and the pure functions to `src/utils/multiplayer.ts`. The owner is the only writer of `LOBBY`/`STATE`; clients never mutate authority.

- [ ] **Step 3: Run tests and build**
      Run `pnpm test` and `pnpm build`; expect pass. Fix any authorization/validation gaps.

- [ ] **Step 4: Checkpoint**
      Commit only if authorized.

## Task 5: Session store, controller hook, and App wiring

**Files:**

- Create: `src/store/sessionStore.ts`
- Create: `src/hooks/useMultiplayerSession.ts`
- Modify: `src/App.tsx`
- Modify: `public/free4talk.js` only to make the dev parent origin configurable/same-origin for the harness (the current hardcoded `localhost:3456` does not match Vite's 5173 and blocks two-client testing)

**Interfaces:**

- Store (no persist): `handshake: "connecting"|"ready"|"host-lost"|"error"`, `me: {id, role}|null`, `remoteRoster: RosterEntry[]`, `session: SessionState|null`, `mySeat: Seat|null`, `isOwner`, `isSpectator`, `error`. A selector synthesizes the local participant into the full roster; never gate readiness on self being in `remoteRoster`.
- Hook owns the Free4Talk client/listeners, the `OwnerSession` or guest `ClientSession`, the authoritative/render world ref, and the relay. It writes the store and exposes `worldRef`, `onFrame(world)`, and actions `join`, `setReady`, `fire`, `aim`, `start`, `rematch`, `endRound`, `backToLobby`.
- Handshake: send `READY` once (StrictMode-safe); enable only after the parent `READY` and `ME` arrive; keep processing repeated/out-of-order control messages; send `HELLO` for guests / initialize and broadcast `LOBBY` for the owner when ready. Remove the fixed 1-second `setTimeout`.
- Relay: owner sends `LOBBY`/`STATE` to remote ids and handles `HELLO`/`JOIN`/`FIRE`/`READY` through `reduceOwnerMessage`; guest/spectator applies `LOBBY`/`STATE` through `applyClientState` and sends `HELLO`/`JOIN`/`FIRE`/`READY`. On roster changes, the owner broadcasts `LOBBY`; a guest sends `HELLO` for resync.
- Display mode: owner pauses on `MINIMIZED`/hidden with reason `host`, resumes on `NORMAL` when both seats are filled; guests do not pause for their own minimize. Audio mute stays in `App`/store and never auto-unmutes.
- Host lost: a guest whose remote roster has no OWNER and whose `ME` is GUEST shows host-lost; the owner never promotes a guest. A new OWNER is a new session, not a resume.

- [ ] **Step 1: Implement the store and controller**
      Add `src/store/sessionStore.ts` (state only, no game-state persist) and `src/hooks/useMultiplayerSession.ts` (client, relay, handshake, owner/client sessions, world ref, actions). Rewrite `App.tsx` to use the hook and remove the log-only `MESSAGE` handler and 1-second READY timeout.

- [ ] **Step 2: Wire the dev parent origin**
      Make `public/free4talk.js` use a configurable/same-origin dev parent (e.g. a global or query value, defaulting to a localhost harness origin) so the harness and the real dev-mode test can drive the handshake. Keep production pinned to `https://www.free4talk.com`.

- [ ] **Step 3: Build/lint and smoke-check**
      Run `pnpm build` and `pnpm lint`; fix TypeScript/lint errors. In the dev server with a mock parent, verify one READY, one HELLO/LOBBY initialization, and Strict Mode's effect replay does not duplicate them.

- [ ] **Step 4: Checkpoint**
      Commit only if authorized.

## Task 6: Lobby UI and profile names

**Files:**

- Create: `src/components/Lobby.tsx`
- Create: `src/components/ProfileName.tsx`
- Create: `src/utils/lobby.ts`
- Modify: `src/App.css` (lobby/roster/seat/ready/start styles, responsive)
- Modify: `src/components/BubbleShooter.tsx` to render `Lobby` for lobby/connecting/host-lost states (or App renders it above the canvas; choose one and keep it consistent)

**Interfaces:**

- `Lobby` receives the full participant list, `LobbyState | null`, `mySeat`, `isOwner`, `isSpectator`, `handshake`, and actions `join`, `setReady`, `start`, `resetSeats`.
- `ProfileName` uses the official profile iframe (`type=name`, `id`, documented style params) with a text fallback such as "Guest <short id>"; names are display-only and never identity.
- `startReason(session, isOwner)` returns `"Waiting for opponent"` / `"Waiting for both to ready"` / `null`; `shortId(id)` returns a compact stable label. Unit-test these pure helpers.
- Lobby shows P1 host, P2 guest/spectator, ready states, a disabled START with its reason, host-only reset seats, guest join/ready, and a Spectator badge. Use the design text sketch; keep it mobile-first and scrollable if needed.

- [ ] **Step 1: Write failing helper tests**
      Add `startReason`/`shortId` cases to `tests/multiplayer.test.ts` or a small lobby test. Run `pnpm test`; expect failures.

- [ ] **Step 2: Implement the lobby and profile name**
      Add the pure helpers, `ProfileName`, and `Lobby`; wire them into the game view for lobby/connecting/host-lost. Reuse the existing overlay/button CSS and add responsive rules.

- [ ] **Step 3: Run tests/build/lint**
      Run `pnpm test`, `pnpm build`, `pnpm lint`; expect pass. Fix layout/type issues.

- [ ] **Step 4: Checkpoint**
      Commit only if authorized.

## Task 7: Game view: two turrets, input, overlays

**Files:**

- Modify: `src/components/BubbleShooter.tsx`
- Create: `src/components/Overlays.tsx` (game-over/paused/host-lost/connecting; keep lobby in `Lobby.tsx`)
- Modify: `src/App.css` (two-score HUD, local/opponent turret styling, paused/over/host-lost layouts)

**Interfaces:**

- The component receives the controller's `worldRef` and `onFrame` (or equivalent) and reads the session store for `session`, `mySeat`, `isOwner`, `isSpectator`, and `handshake`.
- Render two turrets (seat 1/2), highlight the local shooter, draw the aim line only for the local shooter, and show each turret's current/next bubble. HUD shows both scores, round/epoch, and the local best; do not rely on color alone.
- Input calls controller `aim`/`fire` for the local shooter only. The owner mutates/fires its authoritative world; a guest sends `FIRE` and keeps a local aim override only (no optimistic grid/score). Spectators have no input.
- The rAF loop steps the owner world while playing and calls `onFrame` for throttled/batched `STATE` broadcasts; guests draw the latest render world. On a game-over result, update the local personal best in `useGameStore` and show the result overlay with both scores, winner/draw, and owner-only rematch/back-to-lobby; players see "Waiting for the host"; spectators see the result.
- Keep owner-only audio and MINIMIZED mute; remove the solo START/PLAY AGAIN path.

- [ ] **Step 1: Implement rendering/input/overlays**
      Extend `BubbleShooter.tsx` for two shooters and the new overlays; add `Overlays.tsx` and CSS. Keep the existing canvas/audio structure where possible.

- [ ] **Step 2: Verify local behavior**
      Run the dev server and exercise owner-only local play in a single mock-client/harness context; verify the board, two turrets, HUD, input, and overlays. Then run the Task 8 harnesses for the real two-player paths.

- [ ] **Step 3: Run tests/build/lint**
      Run `pnpm test`, `pnpm build`, `pnpm lint`; expect pass. Fix regressions.

- [ ] **Step 4: Checkpoint**
      Commit only if authorized.

## Task 8: Mock-parent and two-client harnesses

**Files:**

- Create: `e2e/harness.html`, `e2e/multiplayer.spec.js`, `playwright.config.ts`
- Modify: `package.json` (devDependency `@playwright/test`, script `test:e2e`)
- Modify: `tests/multiplayer.test.ts` only if a harness needs a pure helper

**Interfaces:**

- Serve the app and harness from the same origin; the app's dev parent origin must equal the harness origin (fix Task 5 if needed). Use the real app code and real game logic; do not mock the game engine or clock.
- Mock-parent harness: one app iframe; send top-level `ME`, `PARTICIPANT_LIST` (remote-only, excluding self), `READY`; then send `LOBBY`/`STATE` via the relay. Assert lobby render, join/ready/start gating, spectator read-only behavior, paused overlay, game-over/rematch, and resync. Include negative controls where practical.
- Two-client harness: two app iframes, relay `MESSAGE` traffic between them. Scenarios: owner starts; guest JOINs/readies; both fire; snapshots converge and scores match; rematch; guest leave/pause/rejoin; late join mid-game is a spectator and cannot take seat 2; spectator FIRE/INPUT blocked; host minimize/pause/resume; refresh/new id does not inherit a seat; small phone viewport. Read actual DOM/state, not frozen text; remove temporary debug handles before committing.

- [ ] **Step 1: Add harness infrastructure and the mock-parent smoke test**
      Add Playwright config/dev dependency/script and `e2e/harness.html`; write a smoke test that loads the app and completes the mock handshake. Run it; fix the dev origin/handshake issues.

- [ ] **Step 2: Implement mock-parent scenarios**
      Add the lobby/gating/spectator/paused/game-over/resync assertions. Run; fix app issues. Confirm the new gating fails before the fix where practical.

- [ ] **Step 3: Implement two-client scenarios**
      Add owner/guest start/fire/sync/rematch/leave/pause/refresh/late-join/spectator cases. Run; fix synchronization/UI issues. Keep each scenario short and split long waits.

- [ ] **Step 4: Run all gates**
      Run `pnpm test`, `pnpm lint`, `pnpm build`, and `pnpm test:e2e`; expect pass. Fix any harness-only false passes by checking actual state.

- [ ] **Step 5: Checkpoint**
      Commit only if authorized.

## Task 9: Real dev-mode verification, docs, and resubmit checklist

**Files:**

- Modify: `AGENTS.md` (multiplayer model, new modules, test commands, seat/authority rules)
- Modify: `docs/Integration-Protocol.md` only if the implemented message/behavior contradicts it (otherwise leave it)
- Prepare: a publish email draft (do not send) with the updated description and a note that multiplayer was added

**Interfaces:**

- Real dev mode: Free4Talk room with `?app-store-dev=true`, App Store → Add New App → the app URL, two browser profiles. Verify `free4talk:me`, roster, ready, owner/guest roles, lobby join/ready/start, both fire, scores sync, spectator read-only, rematch, refresh/new id, pause/resume, minimize mute, resize/small phone, and no console errors.
- Final gates: `pnpm test`, `pnpm lint`, `pnpm build`, `pnpm test:e2e`; manual checklist from design §10.
- Publish: build/preview from the final subpath, verify `index.html` and the 48×48 icon, update metadata/description if needed, keep the repo public/Pages, and prepare the resubmission email. Do not send it without the owner's go-ahead.

- [ ] **Step 1: Run real dev-mode and responsive checks**
      Two profiles, owner/guest, lobby through game over, refresh/leave/pause/minimize. Record failures and fix them.

- [ ] **Step 2: Update AGENTS.md and any stale docs**
      Replace the single-player game-logic description with the two-shooter/multiplayer model; list the new modules, protocol, seat/authority rules, and test commands. Update the project structure if files moved.

- [ ] **Step 3: Run all gates and the manual checklist**
      `pnpm test`, `pnpm lint`, `pnpm build`, `pnpm test:e2e`; walk the manual checklist. Fix any failures.

- [ ] **Step 4: Prepare the resubmit package**
      Build/preview from the final subpath, verify `index.html` and the 48×48 icon, use relative asset URLs (`./free4talk.js`) so the app works under a GitHub Pages subpath, update metadata/description if needed, draft the Free4Talk email with the multiplayer update, and report exactly what is verified and what remains. Do not send the email or commit/push without the owner's explicit go-ahead.

- [ ] **Step 5: Final checkpoint**
      Commit only if authorized; otherwise report the branch/worktree state and the verified results.
      <<<<<<< HEAD

---

## Status (2026-12-28)

Tasks 1-9 complete on branch `feat/multiplayer` at `74938bc`; the work is uncommitted in the working tree per the owner's commit policy. Evidence: `pnpm lint` clean; `pnpm test` 7 node + 41 Vitest pass; `pnpm build` clean; `pnpm test:e2e` 7 passed (mock-parent + two-client: lobby gating, join/ready/start, fire convergence, minimize pause/resume, guest leave/new-id reset, late-join spectator blocked, phone viewport). Harness-forced fixes: `useShallow` roster selector (React update loop), guest host-lost recovery, owner `player-left` pause, per-broadcast revision bump (moving snapshots no longer dropped as duplicates), owner applies the FIRE angle, and roster relay to every frame. Temporary scaffolding removed.

# Real Free4Talk dev-mode two-profile verification is owner-run (no app credentials/room here); the resubmission email is drafted at `.superpowers/sdd/2026-12-28-bubble-shooter-multiplayer/resubmit-email.md` and must not be sent without the owner's go-ahead. No commits or pushes.

> > > > > > > d9b856a447af2e0f290fa39023a994eaeb79b596
