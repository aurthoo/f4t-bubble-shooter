# Bubble Shooter - Agents Documentation

This document provides guidelines and instructions for agents working on the Bubble Shooter Free4Talk External App project.

## Project Overview

Bubble Shooter is a React + TypeScript + Vite-based puzzle arcade game that runs as an External App within Free4Talk rooms. Shoot colored bubbles from a turret, match 3 or more same-colored bubbles to pop them, and watch clusters left hanging fall. The game is endless and ends when bubbles reach the bottom line.

## Development Commands

| Command        | Description                                       |
| -------------- | ------------------------------------------------- |
| `pnpm dev`     | Start development server at http://localhost:5173 |
| `pnpm build`   | Build production bundle (`tsc -b && vite build`)  |
| `pnpm preview` | Preview production build                          |
| `pnpm lint`    | Run ESLint                                        |
| `pnpm test`    | Unit tests (Node test runner + Vitest)            |

## Code Style Guidelines

### TypeScript

- Use TypeScript with strict mode enabled
- `tsconfig.json` includes `noUnusedLocals`, `noUnusedParameters`, `erasableSyntaxOnly`
- Import extensions are allowed (`allowImportingTsExtensions: true`)
- Use `global.d.ts` for global type declarations

### React Components

- Functional components with hooks
- Use `useEffect` for side effects
- Use `useRef` for DOM references and mutable values
- Components should be pure where possible
- Export default for component usage

### Game Store (Zustand)

- Store located at `src/store/gameStore.ts`
- Uses `persist` middleware with name `bubble-shooter-store`
- State: `best` (number, all-time high score in points), `muted` (boolean)
- Actions: `setBest`, `setMuted`, `toggleMuted`
- The persisted `best` is a score in points. The old Ant Jump store (`antjump-store`, heights in pixels) is not read; its saved value is orphaned. The previous Breakout store key is also not read, so an old Breakout high score will not carry over.

### Free4Talk Store (Zustand)

- Store located at `src/store/free4talkStore.ts`
- In-memory shared state: `me`, `participantList`, `participantScores`, `displayMode`, `isReady`, and `myBestScore` (local player's best score in points)
- Actions: `setMe`, `setParticipantList`, `setParticipantScore`, `setMyBestScore`, `setDisplayMode`, `setReady`
- The Free4Talk client stays outside the store and is cached in `App.tsx` with a ref

### Multiplayer Model

Exactly two seats: the host/owner is P1 and the first guest who JOINs is P2; everyone else is a spectator. The owner is the only authority: it owns the world, validates FIRE/SWAP/READY/JOIN, and broadcasts session transitions over TCP. Guests never simulate the grid or scores and render snapshots. There is no peer-to-peer, no host election, and no takeover.

- Protocol (`src/utils/multiplayer.ts`, v1): client messages HELLO/JOIN/READY/FIRE/SWAP; server states LOBBY/STATE with epoch/revision/players/scores/serialized world/result/pausedReason. Epoch 0 is the lobby; each round increments the epoch; revision is monotonic per epoch; clients ignore older/duplicate STATE and malformed snapshots. Trust the forwarded `from`, never a sender id inside a payload.
- Authority (`reduceOwnerMessage`, `startRound`, `pause`/`resume`, `endRound`, `finishRound`, `rematch`, `serializeOwnerState`): a guest may only seat at 2 in the lobby/epoch 0, READY only its own seat, FIRE and SWAP only its own shooter in the current epoch with no projectile live; a spectator/non-seat FIRE or SWAP is ignored. A departing seated player pauses the round (`player-left`) and a new id must wait for RESET SEATS; host hide/minimize pauses (`host`) and resume requires both seats.
- Transport (`src/hooks/useMultiplayerSession.ts`): client actions and discrete session states use TCP; the owner broadcasts active motion snapshots over UDP at ~60 Hz plus sparse TCP keyframes at 5 Hz. Revisions are monotonic across both transports, so clients ignore stale or duplicate snapshots. The owner renders at 60 Hz. Audio is owner-only, muted on MINIMIZED, never auto-unmuted. No new runtime dependencies and no game-state persistence; the persisted `best` is a local personal best.
- Helpers: `src/utils/lobby.ts` (`startReason`, `shortId`) and `src/utils/aim.ts` (`aimAngleFromPoint`).
- UI: `Lobby.tsx` (P1/P2 seats, roster/spectators, ready/join/start/reset; START renders only when both players are ready), `ProfileName.tsx` (profile iframe with a `Guest <shortId>` text fallback), `Overlays.tsx` (pause/game over/rematch/spectator/host-lost/error), and the rewritten `BubbleShooter.tsx` (two turrets, local input, HUD, owner-only stepping; guests render the last authoritative snapshot). Snapshots update the world ref, not React state: components subscribe to `sessionUiSignature` (phase/epoch/result/players) and read the latest session, so 60 Hz snapshots never re-render the app.

### Game Logic

- Pure module: `src/utils/bubbleShooter.ts` (no DOM, no audio, no React)
- Constants: canvas 480×640, 11-column staggered grid, bubble radius, row height, shooter/death lines, projectile speed, max angle, and bubble colors
- Two shooters: `BubbleShooterWorld` holds `shooters: [ShooterState, ShooterState]` with per-shooter current/next/projectile/score plus `shots`, `lastRowShot`, effects, and shake; `step(world, dt)` mutates the world and returns `{ events, result }`. `dt` is in 60fps frames (capped at 2.5); events drive sound effects, and `result` carries the game-over payload (`winner` 0/1/"draw", scores, reason "wall")
- A shot is placed in the nearest empty cell that is supported by existing bubbles, so no bubble is ever left floating before the post-shot drop check; a row is added every `SHOTS_BEFORE_ROW` (8) shots tracked by `lastRowShot` so simultaneous fire cannot skip the milestone
- `BubbleShooter.tsx` owns the canvas, DPR scaling, rAF loop, pointer/keyboard input, HUD/overlays, and Web Audio; the owner steps the world, while a guest renders the last authoritative snapshot

## Project Structure

```
f4t-bubble-shooter/
├── src/
│   ├── App.tsx               # Root: session wiring, lobby/game gate, mute-on-minimize
│   ├── App.css               # Layout, canvas, HUD, lobby, overlays
│   ├── main.tsx              # React root
│   ├── components/
│   │   ├── BubbleShooter.tsx # Two-turret canvas component (input, loop, HUD, audio)
│   │   ├── Lobby.tsx         # Lobby seats, roster, join/ready/start/reset
│   │   ├── Overlays.tsx      # Pause/game over/rematch/spectator/host-lost/error
│   │   └── ProfileName.tsx   # Profile name iframe with text fallback
│   ├── store/
│   │   ├── free4talkStore.ts # Free4Talk participant and room state
│   │   ├── gameStore.ts      # Best score and mute state (persisted)
│   │   └── sessionStore.ts   # Multiplayer handshake/roster/session/seat/role
│   └── utils/
│       ├── aim.ts            # Pointer-to-angle helper
│       ├── bubbleShooter.ts  # Pure two-shooter game logic, constants, types
│       ├── lobby.ts          # Start reasons and short ids
│       └── multiplayer.ts    # Protocol v1, snapshots, owner authority/reducers
├── e2e/
│   ├── harness.html          # Two-app relay harness (owner/guest/late join)
│   ├── multiplayer.spec.js   # Two-client E2E scenarios
│   ├── mock-parent.html      # Single-app scripted parent harness
│   └── mock-parent.spec.js   # Mock lobby/spectator/pause/over/stale resync
├── public/
│   ├── free4talk.js          # Free4Talk API client (configurable parent origin)
│   ├── icon.png              # 48×48 app icon
│   └── favicon.svg
├── tests/
│   ├── bubbleShooter.test.ts # Pure logic tests (Vitest)
│   ├── multiplayer.test.ts   # Protocol/owner/reducer/lobby tests (Vitest)
│   ├── free4talkStore.test.mjs
│   └── responsive-layout.test.mjs
├── playwright.config.ts
├── vite.config.ts
├── eslint.config.js
├── tsconfig*.json
└── package.json
```

## Free4Talk Integration Guidelines

### Initialization

```typescript
const free4Talk = window.Free4Talk();
// After setting up event listeners:
free4Talk.sendReady();
```

### Event Handling

Listen for these CustomEvents on `window`:

| Event                        | Detail                                    | Description                      |
| ---------------------------- | ----------------------------------------- | -------------------------------- |
| `free4talk:me`               | `{ from, data: { id, role } }`            | Current participant info         |
| `free4talk:participant-list` | `{ from, data: [{ id, role }] }`          | Updated participant list         |
| `free4talk:display-mode`     | `{ from, data: 'NORMAL' \| 'MINIMIZED' }` | Display mode change              |
| `free4talk:ready`            | `{ from, data }`                          | Initialization complete          |
| `free4talk:message`          | `{ from, data: string }`                  | Message from another participant |

### Display Mode Handling

When display mode is `MINIMIZED`, the app must be silent. `App.tsx` stores the mode and mutes the game audio; it does not auto-unmute on return to `NORMAL` so a user's explicit mute is respected.

### App Shell

- Free4Talk handshake, event store, best-score sync, responsive canvas sizing, and footer stay outside the game logic
- `App.tsx` owns the Free4Talk client ref and event listeners and gates the Lobby/game view; `BubbleShooter.tsx` owns only the game

## Testing

### Unit Tests

- `pnpm test` runs the Node test runner for stores/layout and Vitest for the pure Bubble Shooter and multiplayer logic
- Logic tests cover board setup, aiming/firing, snapping, 3+ matches, floating drops, the every-8-shots row addition, the death line, and game over/best
- Multiplayer tests cover protocol v1 wire/snapshot validation, revision/epoch rules (stale/duplicate STATE ignored), seat/ready/fire/swap authorization (spectator and non-seat FIRE/SWAP ignored, FIRE angle applied), join/ready/start/pause/resume/endRound/rematch, lobby helpers, and aim clamping

### End-to-End Tests

- `pnpm test:e2e` runs Playwright (dev-only `@playwright/test`) against a production build served on `http://localhost:4173`; the webServer builds, copies `e2e/harness.html` and `e2e/mock-parent.html` into `dist/e2e`, and serves `dist/`
- Two-client harness (`e2e/harness.html` + `multiplayer.spec.js`): real app iframes with a relay; covers lobby gating, join/ready/start, both-fire score convergence, host minimize/restore pause, guest leave → player-left pause → reset → new id joins, late join as a non-firing spectator, and a 390px phone viewport with no horizontal overflow
- Mock-parent harness (`e2e/mock-parent.html` + `mock-parent.spec.js`): one real app guest scripted by a parent; covers lobby gating for a non-owner, spectator read-only, paused overlay, game-over with "waiting for host", stale/duplicate STATE resync (older and same-revision snapshots ignored), and the no-REMATCH-for-guests rule
- Perf harness (`e2e/perf-check.spec.js` + `e2e/harness.html?perf=1`): the harness loads the app with `?perf=1`, and BubbleShooter exposes `window.__bubblePerf` (loops/steps/renders/frames) only in that mode. It asserts ~60 owner steps/frames, ~60 guest frames, no loop restarts, and <1 render/s, both normally and under 4x CPU throttling
- Real Free4Talk dev-mode verification with two browser profiles is an owner-run checklist (no app credentials/room in this environment); the E2E harnesses use a mock parent that follows the same handshake and relay rules

### Local Testing

1. Open Free4Talk with developer mode:
   ```
   https://www.free4talk.com/room/abcde?app-store-dev=true
   ```
2. Load app at `http://localhost:5173/`
3. Verify all Free4Talk events fire correctly

### Manual Checklist

Real Free4Talk dev mode (owner-run, two profiles):
- [ ] `free4talk:ready` / `me` / `participant-list` / `display-mode` fire correctly in both profiles
- [ ] Lobby renders with P1 host and P2 guest seats; a guest sees JOIN AS P2 only while seat 2 is open; START is absent/disabled for a guest
- [ ] Both READY enables START for the host only; START starts the round and both profiles show the same board and scores
- [ ] Both players fire; scores and board converge; a late joiner is a spectator and cannot fire or take seat 2
- [ ] Game over shows the result overlay; the guest sees "Waiting for the host" and no REMATCH; the host's REMATCH starts a new epoch with a fresh board
- [ ] Guest refresh/new id pauses the round (player-left); the host ends/backs to the lobby and the new id can then join
- [ ] Host minimize/hide pauses and resume restores without teleporting; leaving a seated player pauses and a new id cannot fill the seat
- [ ] Mute toggles and persists; best persists across reload; audio is silent when minimized and never auto-unmutes
- [ ] Small phone viewport has no horizontal overflow; no console errors

Single-player smoke:
- [ ] START starts the shooter; mouse/touch/arrow keys aim and fire
- [ ] Score increases when 3+ bubbles pop; hanging clusters fall and add score
- [ ] Bubbles reaching the bottom show the game-over overlay with the result, best, and new-record badge where applicable
- [ ] REMATCH / BACK TO LOBBY behave as intended; mute toggles and persists
- [ ] No console errors

## Publishing

### Required Files

- `index.html` must exist at the app root
- `icon.png` (48×48px) must exist in `public/`

### Hosting

- Public GitHub repository
- GitHub Pages enabled
- App accessible via `https://username.github.io/repo/path/`

### Publish Request

Send email to `free4talk.help@gmail.com` with:

```
Subject: Request to Publish an External App on Free4Talk

App Name: Bubble Shooter
App Description: A React-based bubble shooter where you aim, fire and match 3+ bubbles to pop them — now with a shared-room lobby: the host and first guest play one board simultaneously, and everyone else spectates.
GitHub Username: your-username
GitHub Repository: your-repo
App Path: /
Contact Email: developer@example.com
```

### Content Policy

- ✅ Free and non-commercial
- ✅ No advertisements or monetization
- ✅ No personal information collection
- ✅ Follow Integration Protocol
- ✅ No negative performance impact

## License

MIT License - feel free to use this code for your own Free4Talk External App.
