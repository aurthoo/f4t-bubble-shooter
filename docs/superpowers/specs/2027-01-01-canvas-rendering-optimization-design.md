# Canvas Rendering Optimization Design

## Intent

Improve frame consistency and reduce rendering cost, especially on mobile and
high-density displays, while keeping the current Canvas 2D look and multiplayer
rendering model.

## Goals

- Measure frame and draw cost before and after the changes.
- Reuse pre-rendered bubble artwork instead of rebuilding the same paths for
  every bubble on every frame.
- Avoid redrawing static background details unnecessarily where that can be
  done without making snapshot rendering more complex.
- Bound canvas backing-store resolution on dense displays to control pixel
  fill cost while keeping the game visually sharp.

## Non-goals

- Change game rules, multiplayer authority, snapshot frequency, or interpolation.
- Add a rendering dependency or move to WebGL.
- Add externally sourced image textures. Current bubbles are procedural vector
  shapes, so the cache will be generated locally from the existing artwork.

## Approaches

1. **Canvas 2D caches and bounded pixel ratio (selected).** Cache reusable
   bubble sprites and static scene artwork, keep projectiles and effects on the
   live canvas, and cap backing resolution. This fits the current renderer and
   preserves its appearance with low implementation risk.
2. **Full scene bitmap caching.** Cache the entire board and rebuild only when
   the grid changes. This can reduce draw work further, but adds invalidation
   complexity for effects, parity changes, and interpolated guest snapshots.
3. **WebGL renderer.** Batch bubbles as textured quads. This offers more headroom
   for much denser scenes, but introduces a larger rewrite and is not justified
   by the current board size without profiling evidence.

## Design

- Add lightweight opt-in renderer timing diagnostics alongside the existing
  `?perf=1` counters, separating simulation and draw time without logging each
  frame.
- Build a small per-color bubble sprite cache from the existing vector drawing
  function. Select cache resolution from the effective canvas pixel ratio so
  cached bubbles remain crisp.
- Cache the background and other static canvas details in an offscreen canvas.
  Continue drawing the grid, bubbles, and transient effects from the current
  render world so guest interpolation remains unchanged.
- Clamp the effective canvas pixel ratio to a measured maximum (initially 2),
  while preserving the 480×640 logical coordinate system and CSS sizing.
- Use the current visuals as the visual reference. Tune sprite resolution and
  the pixel-ratio cap based on the existing perf harness at normal and 4× CPU
  throttling, plus a manual mobile check where available.

## Constraints and risks

- Guests must continue rendering only authoritative snapshots; caches are
  presentational and must not change world state or snapshot timing.
- Offscreen APIs vary, so use a standard detached canvas unless profiling shows
  a clear need for `OffscreenCanvas`.
- A pixel-ratio cap trades a small amount of sharpness on high-DPI screens for
  lower fill cost; verify the result at common mobile sizes.
- Keep caches bounded and recreate them only when their resolution or visual
  inputs change.

## Open implementation choices

- The profiling harness should report rolling frame/draw percentiles rather
  than per-frame console output.
- The implementation should retain the existing perf tests and extend them to
  catch regressions in frame rate and draw behavior without enforcing
  hardware-specific timing thresholds.
