# Bubble Swap Design

## Intent

Let either seated player exchange their current bubble with their displayed next bubble before firing, so they can choose a better color.

## Design

Clicking or tapping the visible next bubble requests a per-player swap. The owner remains authoritative: swaps are accepted only during play, for the sender's own seat, and while that shooter has no projectile in flight. A valid swap exchanges `current` and `next` and is broadcast through the existing state snapshot. Spectators and invalid or in-flight swaps have no effect.

The next bubble remains the visual control; no additional control or dependency is introduced. Existing owner/guest rendering and the protocol's v1 envelope remain in place, with a new `SWAP` client message kind.

## Approaches

- Local-only swap: immediate but diverges from the authoritative multiplayer model.
- Owner-authorized `SWAP` message (chosen): consistent with FIRE validation and state broadcast, with modest protocol and input-handler changes.
- Make next bubble a DOM button: adds accessibility semantics but complicates responsive canvas positioning; the current board already renders this target in canvas.

## Constraints

- Each seat can only swap its own colors.
- A swap is rejected while that seat has a projectile in flight.
- Owner and guest use the same visible next-bubble target.
- No new runtime dependencies.
