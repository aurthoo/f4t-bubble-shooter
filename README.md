# Bubble Shooter - Free4Talk External App

**Bubble Shooter** is a React-based puzzle arcade game built as an External App for [Free4Talk](https://free4talk.com). Shoot colored bubbles from a turret, match 3 or more of the same color to pop them, and watch clusters left hanging fall. It runs inside an iframe within Free4Talk rooms, communicating through the Free4Talk Integration Protocol.

## Overview

Bubble Shooter is an endless puzzle game. Aim with the mouse, touch, or arrow keys, then fire the current bubble. It sticks to the nearest supported empty cell, and any group of 3 or more same-colored bubbles pops. Anything left without a path to the top falls, adding bonus score. The game ends when bubbles reach the bottom line.

The app features:

- **Endless play** with a new random row every 8 shots
- **Snap-to-grid shooting** — every bubble lands supported, so the board never gets floating debris before the drop check
- **Match-3 popping** with cluster clearance and falling-cluster bonus scoring
- **Score and best HUD**, new-record badge, and medal on game over
- **Sound toggle** and automatic muting when the room is minimized
- **Share score** via clipboard
- **Responsive canvas** for desktop and mobile

The app follows the [Free4Talk External App Integration Protocol](https://github.com/daoquangphuong/app-store), communicating with Free4Talk via `window.postMessage` and rendering participant profiles using iframes.

## Development

### Prerequisites

- Node.js 18+ and pnpm
- Free4Talk account with Developer Mode enabled
- The app runs inside an iframe within Free4Talk rooms

### Local Development

```bash
# Start development server
pnpm dev

# Build for production
pnpm build

# Lint code
pnpm lint

# Run unit tests
pnpm test

# Preview production build
pnpm preview
```

### Project Structure

```
f4t-bubble-shooter/
├── src/
│   ├── App.tsx               # Root component with Free4Talk integration
│   ├── App.css               # Layout, canvas, HUD, overlays
│   ├── main.tsx              # React root rendering
│   ├── components/BubbleShooter.tsx # Canvas, input, loop, HUD, audio
│   ├── store/free4talkStore.ts # Free4Talk participant and room state
│   ├── store/gameStore.ts     # Zustand store (best score, mute state)
│   └── utils/bubbleShooter.ts # Pure game constants, types, and logic
├── public/
│   ├── free4talk.js          # Free4Talk API library
│   ├── icon.png              # 48×48 app icon
│   └── favicon.svg
├── tests/
│   ├── bubbleShooter.test.ts      # Pure logic tests
│   ├── free4talkStore.test.mjs
│   └── responsive-layout.test.mjs
├── vite.config.ts            # Vite configuration
├── eslint.config.js          # ESLint configuration
├── tsconfig.json             # TypeScript config
├── tsconfig.app.json         # App TypeScript config
├── tsconfig.node.json        # Node TypeScript config
└── package.json              # Dependencies
```

### Free4Talk Integration

The app integrates with Free4Talk using the official protocol:

1. **Initialization**: `window.Free4Talk()` is called in `App.tsx` to initialize the Free4Talk context
2. **Ready state**: `free4Talk.sendReady()` sends the initialization complete signal
3. **Participant info**: Receives `ME`, `PARTICIPANT_LIST`, and `DISPLAY_MODE` events
4. **Message handling**: Sends and receives TCP/UDP messages between participants
5. **Profile rendering**: Renders participant name and avatar iframes
6. **Display mode handling**: Mutes audio when the display mode is `MINIMIZED`

Key event listeners in `App.tsx`:

- `free4talk:me` - Current participant info `{ id, role }`
- `free4talk:participant-list` - Array of participant objects
- `free4talk:display-mode` - `'NORMAL'` or `'MINIMIZED'`
- `free4talk:ready` - Initialization complete
- `free4talk:message` - Message from another participant

The pure game logic lives in `src/utils/bubbleShooter.ts`; `BubbleShooter.tsx` owns only the canvas, rAF loop, input, HUD, overlays, and audio. This keeps the rules testable with `pnpm test`.

### Testing Locally

1. Open Free4Talk with developer mode:
   ```
   https://www.free4talk.com/room/abcde?app-store-dev=true
   ```
2. Open App Store and Add New App
3. Load your app at `http://localhost:5173/`
4. Verify:
   - `free4talk:ready` event received
   - `free4talk:me` event received with participant ID
   - `free4talk:participant-list` updated correctly
   - `free4talk:display-mode` handled (audio mutes when minimized)
   - START starts the shooter; mouse/touch/arrow keys aim and fire
   - Score increases when 3+ bubbles pop; hanging clusters fall and add score
   - Bubbles reaching the bottom show the game-over overlay with medal, score, new-record badge, and best
   - PLAY AGAIN resets the board; SHARE SCORE copies the score
   - Mute toggles and persists; best persists across reload

### Publishing Requirements

#### Required Files

- `index.html` - Main application entry point
- `icon.png` - 48×48 pixel PNG icon (must exist in `public/`)

#### Hosting

- Public GitHub repository with GitHub Pages enabled
- App accessible via `https://username.github.io/repo/path/`

#### Publishing Request

Send email to: `free4talk.help@gmail.com`

```
Subject: Request to Publish an External App on Free4Talk

App Name: Bubble Shooter
App Description: A React-based bubble shooter where you aim, fire and match 3+ bubbles to pop them.
GitHub Username: your-username
GitHub Repository: your-repo
App Path: /
Contact Email: developer@example.com
```

#### Content Policy

- ✅ Free and non-commercial
- ✅ No advertisements or monetization
- ✅ No personal information collection
- ✅ Follow Integration Protocol
- ✅ No negative performance impact on Free4Talk

#### Important Notes

- Keep GitHub repository public
- Do not rename/move app directory after publication
- Do not remove `index.html` or `icon.png`
- Contact Free4Talk if changing repository or app path

## Available Scripts

| Script         | Description                                       |
| -------------- | ------------------------------------------------- |
| `pnpm dev`     | Start development server at http://localhost:5173 |
| `pnpm build`   | Build production bundle                           |
| `pnpm lint`    | Run ESLint                                        |
| `pnpm test`    | Run unit tests                                    |
| `pnpm preview` | Preview production build                          |

## License

MIT License - feel free to use this code for your own Free4Talk External App.