# Bubble Shooter — Multiplayer Smoothing Design

Date: 2027-01-01  
Status: Approved by owner  
Scope: Improve scoreboard readability and smooth the guest view of the owner-authoritative shared board.

## Intent

The two-player screenshot shows black score values against a dark HUD and visible differences between the host and guest boards while play is active. The score values inherit the browser's default text color. For motion, the owner broadcasts snapshots about 60 times per second over reliable TCP, while the guest replaces its render world with every accepted snapshot. Reliable delivery can queue old snapshots during network delay, and rendering each arriving snapshot directly exposes delivery jitter as gaps and late updates.

## Goals

- Make score values and labels readable on the dark scoreboard.
- Keep the owner as the only simulator and authority for board changes, scoring, and outcomes.
- Keep actions and discrete session transitions reliable over TCP.
- Move transient live snapshots to best-effort UDP, with revision checks so delayed or reordered snapshots cannot roll the client back.
- Smooth guest-visible projectile and effect motion between received snapshots without simulating the board or changing scores on the guest.
- Add harness coverage for delayed, jittery, and dropped live snapshots, including final board/score convergence after actions settle.

## Non-goals

- Peer-to-peer simulation, guest authority, speculative board edits, new game rules, or new runtime dependencies.
- Replacing the Free4Talk transport or guaranteeing real-room network quality beyond the behavior the client API provides.

## Constraints and invariants

- Existing app protocol version remains v1 unless implementation work demonstrates a wire-format change is unavoidable.
- `FIRE`, `READY`, `JOIN`, `HELLO`, lobby messages, and discrete phase/round results remain TCP messages.
- Only high-frequency `STATE` snapshots during an active projectile/effect use UDP. They remain complete, validated snapshots with monotonic epoch/revision values.
- Revisions are allocated from one owner sequence across TCP and UDP. Clients ignore older or duplicate revisions regardless of transport.
- A newer reliable pause, end, or result state must supersede all older UDP motion snapshots. UDP loss must not prevent the next discrete TCP state from being applied.
- The owner also sends low-rate TCP keyframes during active motion as a delivery fallback. The keyframes are sparse enough not to recreate a per-frame reliable queue; cross-transport revision checks discard them if a newer UDP snapshot arrived first.
- Guests interpolate display-only motion between accepted snapshots. They do not call the game `step` function and do not alter the grid, projectile collision, scores, or result.
- Continue the existing policy of no new runtime dependencies.

## Approaches considered

1. **Chosen: TCP actions and transitions, UDP live snapshots, guest interpolation.** This removes the ordered backlog for transient frames and smooths normal network jitter. It adds transport-aware state delivery and a render buffer, while keeping authoritative gameplay unchanged.
2. **Keep TCP for all messages and add interpolation.** This is a smaller protocol change, but interpolation cannot remove stale frames queued behind reliable TCP delivery. It does not directly address the suspected source of late updates.
3. **Keep TCP for all messages and lower snapshot frequency.** This reduces traffic but makes motion more visibly stepped and can still queue when delivery falls behind. It does not meet the smoothness goal as well as the chosen approach.

## Design

### Scoreboard

Set explicit high-contrast foreground colors for score values and HUD labels. Keep the current layout, local-player highlight, and dark HUD backgrounds. Do not depend on browser defaults for text color.

### Snapshot transport

Use TCP for client actions and discrete state changes. While a projectile or animated effect is moving, the owner sends complete `STATE` snapshots through `sendUdpMessage` at the existing cadence (or a measured cadence chosen during implementation). The owner does not enqueue an additional TCP copy of every transient frame. A TCP state is sent immediately for shot acceptance, grid/score changes, pause/resume, round end, and other discrete transitions.

The owner assigns every state a monotonically increasing revision before it is sent, independent of transport. The guest applies the existing epoch/revision validation to all received states. An older UDP frame arriving after a newer TCP state is discarded. A later UDP state is only accepted when its revision is newer and its epoch is current.

Alongside the high-rate UDP stream, the owner sends sparse TCP keyframes during active motion. This keeps the guest moving at a reduced cadence when UDP is unavailable without needing delivery acknowledgments or a new control message. TCP keyframes share the owner's revision sequence; if they arrive after a newer UDP frame, they are rejected as stale. The implementation should choose a low fallback cadence using the harness and verify it does not build an observable backlog.

### Guest rendering

Keep a small bounded buffer of accepted snapshots with local receive timestamps. Render a short interval behind the newest received sample and interpolate only continuous display fields such as projectile/effect positions when the surrounding samples describe the same epoch and compatible discrete board state. Switch grid, score, phase, and other discrete values atomically from the newest accepted authoritative state. Do not interpolate across a shot landing, grid mutation, phase transition, or incompatible snapshot. If the buffer lacks a valid pair, render the latest authoritative world without extrapolating game rules.

Clear the buffer on epoch changes and non-playing transitions. Use the newest accepted TCP snapshot as an immediate authoritative baseline; reject buffered states at or below its revision. Bound memory and render delay so a lost or slow packet cannot make the guest appear indefinitely behind. Use an initial 32 ms interpolation delay (about two 60 Hz frames) to keep the guest close to the owner while smoothing normal snapshot timing variance.

### Diagnostics and verification

Extend the two-client harness so it can model message loss as well as delay/jitter, and inspect owner/guest snapshots for revision progression, final grid, scores, and phase. Include a scenario where out-of-order UDP snapshots arrive after a newer TCP transition. Verify guest frame rate remains independent of message rate and the render buffer stays bounded. Keep a real Free4Talk two-profile check as a manual follow-up because the local harness cannot establish actual platform transport behavior.

## Builder decisions

- Preserve the existing owner-authoritative model and protocol v1.
- Use the existing client `sendUdpMessage` API only for transient live state snapshots.
- Send low-rate TCP keyframes during active motion as fallback; choose the cadence using harness evidence.
- Use a 32 ms interpolation delay and exact compatible-snapshot rules, while preserving all invariants above.
- Update the project multiplayer guidance and protocol tests to describe mixed TCP/UDP delivery and cross-transport revision handling.

