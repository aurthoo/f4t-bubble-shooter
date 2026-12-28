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

### Game Logic

- Pure module: `src/utils/bubbleShooter.ts` (no DOM, no audio, no React)
- Constants: canvas 480×640, 11-column staggered grid, bubble radius, row height, shooter/death lines, projectile speed, max angle, and bubble colors
- Types: `GamePhase`, `BubbleCell`, `BubbleShooterWorld`, `Projectile`, `PopEffect`, `PlacedCell`, `BubbleShooterEvent`, `GameResult`
- Functions: `createWorld`, `startWorld`, `aimAt`, `nudgeAngle`, `fire`, `snapTo`, `resolveMatch`, `addRow`, `hasReachedDeath`, `medalFor`, `finishGame`, `step`
- `step(world, dt)` mutates the world and returns `{ events, result }`. `dt` is in 60fps frames (capped at 2.5); events drive sound effects, and `result` carries the game-over payload
- A shot is placed in the nearest empty cell that is supported by existing bubbles, so no bubble is ever left floating before the post-shot drop check
- `BubbleShooter.tsx` owns the canvas, DPR scaling, rAF loop, pointer/keyboard input, HUD/overlays, and Web Audio

## Project Structure

```
f4t-bubble-shooter/
├── src/
│   ├── App.tsx               # Root with Free4Talk integration and mute-on-minimize
│   ├── App.css               # Layout, canvas, HUD, overlays
│   ├── main.tsx              # React root
│   ├── components/
│   │   └── BubbleShooter.tsx # Bubble shooter canvas component (input, loop, HUD, audio)
│   ├── store/
│   │   ├── free4talkStore.ts # Free4Talk participant and room state
│   │   └── gameStore.ts      # Best score and mute state (persisted)
│   └── utils/
│       └── bubbleShooter.ts  # Pure game logic, constants, types
├── public/
│   ├── free4talk.js          # Free4Talk API client
│   ├── icon.png              # 48×48 app icon
│   └── favicon.svg
├── tests/
│   ├── bubbleShooter.test.ts # Pure logic tests (Vitest)
│   ├── free4talkStore.test.mjs
│   └── responsive-layout.test.mjs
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

- Free4Talk handshake, event store, best-score sync, responsive canvas sizing, footer, and share button stay outside the game logic
- `App.tsx` owns the Free4Talk client ref and event listeners; `BubbleShooter.tsx` owns only the game

## Testing

### Unit Tests

- `pnpm test` runs the Node test runner for stores/layout and Vitest for the pure Bubble Shooter logic
- Logic tests cover board setup, aiming/firing, snapping, 3+ matches, floating drops, the every-8-shots row addition, the death line, and game over/best

### Local Testing

1. Open Free4Talk with developer mode:
   ```
   https://www.free4talk.com/room/abcde?app-store-dev=true
   ```
2. Load app at `http://localhost:5173/`
3. Verify all Free4Talk events fire correctly

### Manual Checklist

- [ ] `free4talk:ready` event received
- [ ] `free4talk:me` event received with participant ID
- [ ] `free4talk:participant-list` updated correctly
- [ ] `free4talk:display-mode` handled (audio mutes when minimized)
- [ ] START starts the shooter; mouse/touch/arrow keys aim and fire
- [ ] Score increases when 3+ bubbles pop; hanging clusters fall and add score
- [ ] Bubbles reaching the bottom show the game-over overlay with medal, score, new-record badge, and best
- [ ] PLAY AGAIN resets the board; SHARE SCORE copies the score
- [ ] Mute toggles and persists; best persists across reload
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
App Description: A React-based bubble shooter where you aim, fire and match 3+ bubbles to pop them.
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