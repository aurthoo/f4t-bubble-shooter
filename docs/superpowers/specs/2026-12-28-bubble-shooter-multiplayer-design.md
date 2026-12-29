# Bubble Shooter — Multiplayer v1 Design

Date: 2026-12-28
Status: Draft for owner approval
Repo: `/Users/hasib/Documents/Projects/f4t-bubble-shooter`
Scope: Room-casual bubble shooter for Free4Talk external apps: two players on one shared board, spectators, a lobby, owner start, rematch, and pause/absence handling.

## 1. Intent and why

Free4Talk support reviewed the app and rejected it as standalone: the game works, but participants do not interact. The app must become a shared-room game. The review asks for a lobby where participants join and take player positions, the owner starting once players are ready, at least two people playing the same game with synchronized actions and state, and the rest of the room able to follow.

The product for v1: "Play bubble shooter with the people you are talking to in this room." The first person to open the app is the host and player 1. The first guest to join takes player 2. Anyone else watches. The owner starts when both players are seated and ready. The round is a shared-board score attack: both players shoot at the same wall, the pops a shot causes score for that player, and the higher score wins when the wall reaches the bottom. This keeps the current engine's feel — one board, matching, floating drops, row additions — while making the round social and competitive.

Why this shape: it reuses the pure engine and the existing canvas, needs no server, and satisfies the review's minimum (two players, synchronized, others follow). A two-board version would be parallel games rather than playing together; a turn-based version would be slower and less fun.

## 2. Goals

- **Lobby.** Show every participant in the room. There are two player seats: the host always has seat 1; the first guest to join an open seat takes seat 2. Other guests are spectators. The owner can start only when both seats are filled and both players have readied up. A guest in the open seat can join and ready/unready; a guest in a full seat is a spectator.
- **Multiplayer.** Two players fire simultaneously on one shared grid. Both clients see the same board, scores, and phase. Shots are owner-authoritative. A late joiner or refresh receives the current state.
- **Spectators.** Other participants watch read-only: no aiming, no firing, no controls.
- **Round flow.** Lobby → playing → over → rematch with the same players, or back to the lobby to reseat. The owner starts and rematches. Players can ready/unready in the lobby.
- **Pause and absence.** If the host hides/minimizes, or a seated player leaves, the round pauses with a clear reason. A same-id return can resume; a new id mid-game cannot take the empty seat. The host can end the round and reseat. If the host disappears, there is no takeover; the session ends.
- **Presentation.** Mobile-first, responsive inside the iframe, correct in NORMAL and MINIMIZED (audio muted), no console errors, no new runtime dependencies.
- **Verification.** Handshake spike first, then unit tests, a two-client harness, a real two-profile dev-mode test, and finally a resubmission.

## 3. Non-goals and anti-goals

Non-goals for v1: more than two players (no three/four/freestyle), teams, AI, accounts/profiles/ratings, chat/emotes, clocks/timeouts, multiple tables, room/matchmaking systems, cross-session persistence, host election or takeover, solo mode, in-game voice/video, custom themes, or internationalization.

Anti-goals — what would make this a failure even if it runs:

- The two boards diverge, or an illegal, out-of-turn, or spectator shot is accepted.
- Roles are confusing, or the wrong person can act.
- The host split-brains or a guest is auto-promoted to host.
- A new participant id inherits an old seat, board, or score.
- Readiness depends on the local user appearing in `PARTICIPANT_LIST`.
- Game state depends on `localStorage`/IndexedDB.
- The app is unusable on a phone or in the minimized window.
- Publication is delayed or rejected because of metadata, hosting, or content-policy problems.

## 4. Constraints

### 4.1 Free4Talk and publishing

- The app is a static page loaded inside a Free4Talk room as an embedded page. It is not a native app and has no Free4Talk backend, database, account, or login.
- Publishing requires a public GitHub repository with GitHub Pages, `index.html` plus exactly 48×48 `icon.png`, an app name of at most 20 characters, a description of at most 150, and a contact email. Publish by emailing `free4talk.help@gmail.com` with the required subject and details. Review and publication are not guaranteed.
- Keep the repository public and Pages enabled. Do not rename or move the app path or remove `index.html`/`icon.png` after publication without notifying Free4Talk.
- Content policy: free and non-commercial, no ads or monetization, no personal-information collection, no prohibited authentication, no negative performance impact. The app must follow the integration/security requirements.

### 4.2 Runtime and protocol

- The app communicates with Free4Talk only through `window.postMessage`. The production parent origin is `https://www.free4talk.com`; development uses the configured mock parent origin. Validate `event.source === window.parent` and the origin before handling anything.
- Free4Talk sends `ME` (local participant `{id, role}`), `PARTICIPANT_LIST` (array of remote `{id, role}`), `DISPLAY_MODE` (`NORMAL`/`MINIMIZED`), and `READY`. The first three can repeat and arrive in a different order. `ME` is the sole carrier of local identity; production `PARTICIPANT_LIST` excludes the local participant. Never gate readiness or game start on the local user appearing in the roster; synthesize the local entry from `ME` for display and seat logic.
- App-to-app data uses `MESSAGE` with protocol `TCP` (reliable/ordered while connected) or `UDP` (best effort). Use TCP for every game/state/control message. `to` is one participant id or several ids joined by `|`. The host adds `from`; trust the forwarded `from`, never a sender id inside the payload.
- The platform documents only `OWNER` and `GUEST`; there is no spectator role. Treat guests who are not the two players as app-level spectators. Assume exactly one Free4Talk-assigned `OWNER` per app session (the opener) and do not elect or claim ownership. If runtime discovery shows zero, multiple, or changing owners, stop before game authority and add an explicit new-session rule; split-brain is an anti-goal. A guest never hosts. If the host leaves, there is no takeover. If the platform later assigns `OWNER` to someone else, treat that as a new session with a fresh lobby, not a resume.
- There is no app server, database, account, or shared-state service. Shared state exists only what participants sync through messages. Do not make game state depend on `localStorage`/IndexedDB; the iframe may restrict storage. The existing persisted `best` is a local personal best, not game state, and is not authoritative.
- No audio is required; if audio is kept, mute it in `MINIMIZED` and do not auto-unmute on return to `NORMAL` so an explicit mute is respected. v1 audio is owner-side only; guests may miss sound effects. This is a known limitation, not a blocker.
- Names/avatars may use the official profile iframe (`https://www.free4talk.com/external-app-client.html?type=name|avatar&id=...`) with a text fallback. Names are display-only; identity is the participant id. The existing `docs/Integration-Protocol.md` says the host renders profiles; that is not a reason to skip a usable roster in the lobby. If the iframe fails or is blocked, show "Guest <short id>".
- Keep the app static, dependency-light, and license-clean. No analytics, external fonts, tracking, or unexpected runtime requests. The official profile iframe is the only expected external request. Bundle app assets and use relative URLs for GitHub Pages. No workers, WASM, external APIs, or server routes.
- Handle repeated/out-of-order `ME`, `PARTICIPANT_LIST`, `DISPLAY_MODE`, and `READY`. Send `READY` once. Enable controls only after the app is initialized and the parent's `READY` has arrived (with `ME` required for identity); do not gate on the current fixed 1-second `setTimeout` in `App.tsx`. Keep processing earlier/later state messages so repeats and reordering do not lose data.
- The iframe may restrict storage, workers, WASM, or external requests. Avoid all of them. The app must work outside Free4Talk or when the parent/origin check fails by showing a clear "must run inside Free4Talk" state, not a blank screen.

### 4.3 Dependencies, licensing, performance, privacy

- Keep React 19, Vite, TypeScript, and Zustand. Add no new runtime dependencies. The game logic stays pure TypeScript and testable with Vitest. Hand-rolled message validation is preferred for this tiny protocol; `zod` is already present but is not required.
- MIT for the app; prefer MIT/Apache-2.0/ISC dependencies. Avoid GPL/AGPL components.
- Static bundle only, no server-side rendering, API routes, or build-time network calls. Keep the initial bundle small; no heavy 3D, workers, or engine code.
- Responsive: mobile portrait first, then small desktop. The canvas and overlays must fit the iframe without horizontal scrolling; use viewport units, aspect ratios, safe-area insets, and flexible heights. Avoid fixed pixel heights that break in the floating/minimized window.
- Respect reduced-motion preferences where practical. Label all buttons; do not rely on color alone for scores or the winner (use text and icons). Keyboard support for the local player's aim/fire.
- Privacy: no personal data beyond participant ids/roles provided by Free4Talk. No analytics, cookies, or tracking. Game data goes only through Free4Talk messages. The only expected external requests are the official profile iframes.

## 5. Approaches considered

### Option 1 — Chosen: owner-authoritative shared board, two simultaneous shooters

One grid, two turrets (seat 1 lower-left, seat 2 lower-right), both firing at any time. The owner simulates and broadcasts compact snapshots; guests render and send `FIRE`/`READY`; other participants are spectators. One board, real interaction, reuses the engine and renderer. Cost: generalize the pure engine to two shooters, add the protocol/session layer, and sync snapshots. Send snapshots at about 20 Hz while a projectile or effect is alive and on every discrete change; otherwise on-event. The owner renders at 60 Hz from its authoritative world; guests render the latest snapshot. If 20 Hz proves too steppy in the spike, raise to 30 Hz or add a best-effort UDP projectile channel (not planned).

Why it fits: it satisfies "two players together" and "others follow" with one source of truth, works inside the static/no-server constraint, and keeps the existing game feel.

### Option 2 — Not chosen: two boards side by side

Each player runs their own copy of the current game; scores are compared; everyone else watches both. The smallest engine change, but the players run parallel games, not a shared one. The review may still call it not interactive, and it doubles rendering and UI work.

### Option 3 — Not chosen: turn-based on the shared board

Players alternate shots. The smallest sync surface because only one action is in flight at a time, but bubble shooter one shot at a time feels slow, especially on mobile, and is less like playing together.

### Option 4 — Not chosen: peer-to-peer relay or client prediction

Clients exchange shots and simulate locally with no host. Divergence, illegal shots, and ghost shots become possible without reconciliation, and the authority model is unclear. Rejected in favor of one owner.

## 6. Proposed UX

### 6.1 Lobby

A lobby overlay sits over the dimmed board.

- Title "Bubble Shooter", subtitle "Multiplayer".
- Roster list: each participant with a profile name/avatar when available, otherwise "Guest <short id>". Badge "You". Role/seat: "Host · P1", "Player 2", or "Spectator". Ready check for seated players.
- Seat strip: P1 is the host (fixed); P2 is the first guest who joins, or "Open — join to play". If both are filled, new guests are spectators.
- Guest actions: in the open seat, "JOIN AS P2", then "READY"/"NOT READY". If the seat is full, show "Spectator" with no action.
- Host actions: "START" enabled only when both seats are filled and both players are ready; otherwise disabled with the reason ("Waiting for opponent" / "Waiting for both to ready"). Host-only "Reset seats" in the lobby to clear P2 if the wrong guest joined. The host cannot leave P1.
- States: "Connecting to Free4Talk..." before the handshake completes; "Host left — the game has ended" if the host disappears; an error state if the parent/origin check fails.

Text sketch:

```
┌──────────────────────────────┐
│  BUBBLE SHOOTER              │
│  Play with the room          │
│                              │
│  You            Alex         │
│  Host · P1      ready        │
│  Player 2       Sam          │
│  P2             not ready    │
│  Spectator      ...          │
│                              │
│  [   JOIN AS P2   ]          │
│  [    READY      ]           │
│  [  START (host) ]           │
└──────────────────────────────┘
```

### 6.2 In game

- Canvas with two turrets. The local turret is highlighted; the opponent's turret is visible but not controllable. The aim line is drawn for the local shooter only. Each turret shows its current/next bubble.
- HUD: local score, opponent score, round number, and the local player's best. Use labels ("YOU", "P2") and not color alone.
- Input: pointer move/click or drag/release aims and fires the local shooter; arrow keys and space work. The owner fires its own authoritative world. A guest sends `FIRE`; their aim preview is local only, and the board/score update when the owner's `STATE` arrives. There is no optimistic grid or score change on the guest.
- Spectator: board visible, controls hidden/disabled, "Spectator" badge, no aim/fire.
- Pause overlay: reason ("Host paused", "Player 2 left — waiting for them to return"). The host can end the round when paused for an absence; players see "Waiting".
- Game-over overlay: both scores, the winner or draw, and a local "New best" tag when the local score beats their personal best. The owner sees "REMATCH" and "BACK TO LOBBY". Players see "Waiting for the host to start the next round". Spectators see the result. Rematch keeps the same seats/players when both seats are still filled; if a seat is empty, the owner sees "Waiting for players" and can end/reset.
- Result rule: the wall reaching the bottom ends the round; higher score wins; equal scores are a draw. There is no individual elimination.

State machine:

| From | Event | To | Notes |
| --- | --- | --- | --- |
| Lobby | Owner starts (both seated and ready) | Playing | Epoch +1; new world; broadcast `STATE` |
| Lobby | Player toggles ready | Lobby | New revision; broadcast `LOBBY` |
| Lobby | Guest takes the open seat | Lobby | New revision; broadcast `LOBBY` |
| Over | Owner rematches (both seats still the same players) | Playing | Epoch +1; new world; broadcast `STATE` |
| Over | Owner returns to lobby | Lobby | Clear seats; broadcast `LOBBY` |
| Playing | Host hides/minimizes | Paused (host) | Broadcast `STATE` paused; resume on return to NORMAL if seats are still filled |
| Playing | Seated player leaves the roster | Paused (player-left) | Seat stays empty; a new id cannot fill it; broadcast `STATE` paused |
| Paused | Same id returns with `HELLO`/rejoin and the roster includes them, other seat filled | Playing | Resume; broadcast `STATE` |
| Paused | Host ends the round | Lobby | Clear seats; broadcast `LOBBY` |
| Any | Host disappears / no owner | Host-lost/ended | No takeover; clients show the ended state |
| Lobby | New guest arrives when P2 is open | Lobby | Guest can join; existing players unchanged |

## 7. Session, authority, and protocol

### 7.1 Roles and seats

- The Free4Talk `OWNER` is the host and player 1 for the session. The first guest to join an open seat is player 2. Everyone else is an app-level spectator. The app never elects, claims, or promotes ownership.
- Seats are per round. A new participant never fills an empty seat mid-game. Pausing keeps the seat/board; a replacement requires a new game. After a round ends, the host can return to the lobby and clear seats so new guests can take them. A same-id return can reclaim a seat; a new id is a new participant and must not inherit an old seat or empty position.
- If the host leaves, guests see host-lost/ended and there is no takeover. If a new owner appears in a new app instance, it starts a fresh lobby (epoch 1) and does not inherit the old game.

### 7.2 Identity and roster

- `ME` is the local id/role. `PARTICIPANT_LIST` is remote-only in production; synthesize the local entry from `ME` for display and seat logic. Never wait for self in the roster.
- The owner detects a seated-player departure when a seated id disappears from the roster, latches it, and pauses. A stale roster must not resurrect a latched departure. An explicit `HELLO`/rejoin from that id, accepted only when the current roster includes them and the other seat is filled, clears the latch and resyncs. A new id after a departure is a new participant; it cannot take the empty seat mid-game.
- Do not assume a participant id survives a refresh. Same id plus `HELLO` means resync/reclaim if the roster still has them; a new id means a new participant under the lobby/seat rules. The client sends `HELLO` on ready and on reconnect. The owner replies with `LOBBY` (epoch 0) or `STATE` (current epoch).
- Game state is never persisted. A refresh is a resync, not a resume. The existing local personal best may persist, but it is not authoritative and is not part of the shared state.

### 7.3 Message protocol

All app messages use `{cmd:"MESSAGE", protocol:"TCP", to, data}` through `sendTcpMessage`; the host adds `from`. Data messages carry `v:1` and a `kind`. The owner is the only writer of `LOBBY`/`STATE`. Clients send only `HELLO`, `FIRE`, and `READY`.

| Kind | From → To | Payload | Rules |
| --- | --- | --- | --- |
| `HELLO` | any → owner | `{v, kind}` | Sent on ready/reconnect. The owner replies with `LOBBY` or `STATE` for the current epoch. Unknown id: ignore or reply `LOBBY`; the client shows itself as a spectator. |
| `JOIN` | guest → owner | `{v, kind, seat:2}` | Sender must be a remote participant in the roster, not the owner, not already seated, and seat 2 must be free while the session is lobby/epoch 0. Assigns seat 2 with ready false and broadcasts `LOBBY`. Any other case: ignore. A guest does not get a seat by appearing in `PARTICIPANT_LIST`; joining is explicit. |
| `FIRE` | player → owner | `{v, kind, epoch, shooter:0|1, angle}` | Owner validates sender === players[shooter].id, epoch matches, phase is playing and not paused, the shooter has no projectile, and angle is finite within ±`MAX_ANGLE`. On success, fire and broadcast `STATE`. On failure, ignore; the client keeps its last state. |
| `READY` | player → owner | `{v, kind, epoch, ready}` | Sender must be a seated player; epoch 0 (lobby). Updates the ready flag and broadcasts `LOBBY`. Ignored during play. |
| `LOBBY` | owner → others | `{v, kind, epoch:0, revision, players:[{id, seat, ready}]}` | Sent on roster/ready changes and on `HELLO`. Clients overlay seats/ready onto their own roster. |
| `STATE` | owner → others | `{v, kind, epoch, revision, phase:"playing"|"paused"|"over", players, scores:[n,n], world, result?, pausedReason?}` | Sent on every discrete change and at ~20 Hz while a projectile/effect is alive. The owner applies its world locally and does not send `STATE` to itself. Clients accept epoch > current, or epoch === current with revision > lastRevision; ignore older. On an epoch change, reset and apply. |

- **Epoch/revision.** Epoch 0 means lobby/no round; each new round increments it (1, 2, ...). Revision is monotonic per epoch and increments for every `LOBBY`/`STATE` the owner sends. A client keeps the last applied revision per epoch and ignores duplicates/stale messages. A new epoch resets the world and re-reads seats/scores.
- **Snapshot.** `world` is a plain JSON-safe serialization of the two-shooter world: grid, parity, both shooters (x, angle, current, next, projectile, score), shared shot counter, effects, shake. `scores` mirrors the shooter scores. `players` maps seats to ids/ready. `result` carries the winner/draw and reason when phase is `over`. Validate on receipt (grid dimensions, colors 0–6, finite numbers, two shooters, finite scores); an invalid snapshot is ignored and the client requests resync with `HELLO` — never partially apply.
- **Simulation.** The owner's world is authoritative. Its rAF loop steps the world and renders at 60 Hz. Guests do not step the grid or projectiles for authority; they render the latest snapshot and request resync on invalid/stale data. The owner coalesces multiple changes per frame into one `STATE`, sends on discrete events, and at ~20 Hz while a projectile/effect is alive. A guest's `FIRE` reaches the owner and the resulting `STATE` arrives after roughly one round trip; the guest sees a local aim/fire cue but no optimistic board change.
- **Ordering/loss/duplicates.** TCP is reliable/ordered while connected. Revision checks make duplicates no-ops. If the connection drops, the roster/absence rules apply; v1 has no custom reconnect logic. Messages from unknown ids, spectators, or non-seated players are ignored. Never trust a sender id inside a payload.
- **Owner refresh/leave.** The owner is the only simulator. If the owner's tab is hidden/minimized, it pauses (see 7.4). If the owner's app is gone, the host-lost state applies; a new owner is a new session, not a resume.

### 7.4 Pause, absence, and host-lost

- Host hidden/minimized: the owner pauses a playing round and broadcasts `STATE` with phase `paused` and reason `host`. On return to `NORMAL`, it resumes if both seats are still filled and the host is present. A guest minimizing does not pause the round; their input stops, and they remain seated. (If the owner wants guest-hide pause later, it needs an explicit guest pause message; not in v1.)
- Seated player leaves: the owner pauses, keeps the seat logically empty, does not let a new id fill it, and broadcasts `paused` with reason `player-left`. If the same id returns with `HELLO`/rejoin and the current roster includes them, and the other seat is filled, the owner resumes. If not, the host sees "Waiting" and can end the round → lobby (clear seats) to reseat. The host can also end the round from the paused screen.
- Host disappears/roster loses the owner: no takeover. Clients show host-lost/ended. If the platform later assigns `OWNER` to someone else, that is a new session with a fresh lobby, not a resume.
- A new participant never fills an empty seat mid-game. After a round ends, the host can clear seats and new guests can take them for the next round.

## 8. Implementation shape (builder's choice, not fully fixed)

- `src/utils/bubbleShooter.ts`: generalize the pure world to two shooters (or a shooter array), attribute pops/drops to the shooter whose projectile landed, use a shared shot counter for the every-8-shots row, and return a result with both scores and a winner/draw. Keep it pure (no DOM/audio/React). Update the existing single-player tests and add two-shooter/score/row/death/winner/tie tests.
- `src/utils/multiplayer.ts` (new): protocol types/constants, message validation, owner actions and client apply rules, epoch/revision handling, world serialize/deserialize, and a small pure session reducer. Unit-test it separately from React.
- `src/store/sessionStore.ts` (new): lobby/playing/paused/over state, seats/players/ready, the local seat/role, the last snapshot, and connection/handshake status. Zustand is fine; do not persist game state.
- `src/components/Lobby.tsx` (new): roster, seats, join/ready/start/reset, profile name iframes with text fallback, and the lobby overlays.
- `src/components/BubbleShooter.tsx` (extend/rewrite): render two turrets, local input, owner/guest roles, the lobby/paused/over/host-lost/connecting overlays, the rAF loop (owner steps; guests render snapshots), owner-only audio, and MINIMIZED mute.
- `src/App.tsx`: replace the fixed 1-second READY timeout with an explicit handshake state machine; wire Free4Talk events, the relay (owner sends `LOBBY`/`STATE`, handles `HELLO`/`FIRE`/`READY`), the session store, and display-mode mute. Keep the Free4Talk client ref and the non-game shell.
- Tests and docs: unit tests, mock-parent and two-client harnesses, real dev-mode two-profile test, responsive/minimized checks, then update `AGENTS.md`/project docs to describe the multiplayer model and the new pure modules. The existing build/test/lint gates stay green.

## 9. Edge cases and failure modes

- Late join mid-game: gets the current `STATE`, is a spectator, cannot take a seat.
- Refresh/new id: treated as a new participant; same id can resync/reclaim if the roster still includes it; a new id cannot inherit a seat/board/score mid-game.
- Owner refresh/leave, guest leave/return, both leave: covered by the seat/pause/host-lost rules; no takeover and no split-brain.
- Duplicate/stale/out-of-order messages: epoch/revision checks ignore old/duplicate states; malformed snapshots trigger resync, never partial apply.
- `FIRE` during pause/over, with a projectile already in flight, from a non-seat/spectator, or with a bad angle: ignored by the owner; the client stays on the last valid state.
- `READY` during play: ignored; ready is a lobby concept.
- Host hides while a projectile/effect is alive: pause and resend the current snapshot; no catch-up burst that teleports the board.
- Snapshot coalescing and 20 Hz: discrete changes always send immediately; the interval only animates in-flight projectiles/effects.
- No clocks/timers in the shared state; no dependence on wall-clock time for game rules.
- Profile iframe blocked/storage restricted: text fallback; game logic never depends on names.
- `localStorage` blocked: game state still works; only the optional local best may be unavailable.
- Relay slow or a client silent: the owner's pause/absence rules and a clear "waiting"/"reconnecting" state; no custom reconnect in v1.
- Small phone/landscape/minimized: responsive layout, touch aim/fire, no horizontal scroll, audio muted.

## 10. Verification plan

**Phase 0 — handshake spike (before game authority).** Build a tiny app plus mock parent, then test in real Free4Talk developer mode with two browser profiles. Record: which participant gets `OWNER` when two people open the app; whether the second is `GUEST`; how a late joiner receives state and what request it sends; what happens when the owner refreshes or closes and whether a guest can become owner; `READY` ordering/repeats and whether `READY` can arrive before `ME`; TCP latency/lost behavior when a tab is backgrounded; whether profile iframes and storage work inside the iframe; and whether participant ids survive refresh. If the spike contradicts this document (especially the owner/refresh model), revise section 7 before implementation. Do not build game authority on assumptions.

**Phase 1 — unit tests.** Two-shooter rules: per-shooter aim/fire, scoring attribution for pops and drops, shared row pacing, death/winner/draw, snapshot round-trip. Protocol/session: message validation, epoch/revision acceptance/rejection, seat/ready transitions, pause/resume, host-lost, stale/duplicate rejection, and malformed-snapshot handling. Run `pnpm test`, `pnpm lint`, and `pnpm build`.

**Phase 2 — mock-parent harness.** One app instance with `ME`/`PARTICIPANT_LIST`/`READY`; send `LOBBY`/`STATE`. Assert lobby render, join/ready/start gating, spectator read-only behavior, paused overlay, game-over/rematch, and resync. Include negative controls that fail before the fix where practical.

**Phase 3 — two-client harness.** Two iframes of the actual app, relaying `postMessage`. Owner starts, guest joins/ready, both fire, snapshots converge, scores match, rematch, guest leave/pause/rejoin, spectator blocked, host minimize/pause/resume, refresh/resync, small phone. Use the real app code and real game logic; no mocked clock/game state. Read actual DOM/state, not frozen text. Remove temporary debug handles before committing.

**Phase 4 — real dev mode.** Free4Talk room with `?app-store-dev=true`, App Store → Add New App → `http://localhost:5173` (or the configured dev origin), two browser profiles. Verify `free4talk:me`, participant list, ready, owner/guest roles, lobby, game, sync, spectators, refresh, minimize, resize, and no console errors. Test a phone viewport if possible.

**Phase 5 — resubmit.** Update metadata/description if needed, build and preview from the final subpath, verify `index.html` and the 48×48 icon, then email Free4Talk with the same subject/details and note the multiplayer update. Keep the repo public and Pages enabled. The publish email is a separate step after implementation and the owner's go-ahead.

Manual checklist: lobby join/ready/start; both fire; pops/drops score for the shooter; wall ends the round; winner/rematch; spectator read-only; pause/resume; refresh/new id; minimized mute; no console errors; build/test/lint green.

## 11. Calls and open questions

Calls made in this design:

- Exactly two player seats; everyone else is an app-level spectator.
- Simultaneous fire, not turn-based.
- One shared board; score attack; higher score wins; equal scores draw.
- The owner/host is authoritative; no peer-to-peer, no host election, no takeover.
- Owner-only audio in v1; guests may miss SFX.
- About 20 Hz snapshots while a projectile/effect is alive, on-event otherwise; no UDP.
- No clocks/timeouts, chat, persistence, or solo mode.

Open questions, only if the owner cares:

- Should a guest minimizing pause the round, or only the host? Proposed: host only, to keep the pause rule simple.
- Should rematch require the players to re-ready? Proposed: no; rematch starts immediately for the same seated players.
- Are profile names required, or is id/role text acceptable? Proposed: profile iframe with a text fallback, display-only.

These are calls, not blockers. The builder can settle the remaining implementation details.

## 12. Left to the builder

Exact file decomposition, component structure, CSS/layout, snapshot-rate tuning, profile-iframe fallback behavior, error copy, and test-harness details. This document fixes behavior and authority; the builder chooses the cleanest implementation that satisfies it and keeps the existing build/test/lint gates green.
