import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MutableRefObject } from "react";
import {
  BUBBLE_R,
  H,
  MAX_ANGLE,
  PROJECTILE_SPEED,
  SHOOTER_Y,
  W,
  cellX,
  cellY,
  rowLength,
  step,
  type BubbleColorId,
  type BubbleShooterEvent,
  type BubbleShooterWorld,
  type MultiplayerResult,
} from "../utils/bubbleShooter";
import {
  createBubbleSpriteCache,
  createStaticSceneLayer,
  drawBubbleVector,
  drawCachedBubble,
  drawStaticScene,
  drawStaticSceneLayer,
  type BubbleSpriteCache,
} from "../utils/canvasRenderer";
import { aimAngleFromPoint } from "../utils/aim";
import { useGameStore } from "../store/gameStore";
import { selectSessionUiVersion, useSessionStore } from "../store/sessionStore";
import Overlays from "./Overlays";

type GameActions = {
  aim: (angle: number) => void;
  fire: () => void;
  swap: () => void;
  rematch: () => void;
  endRound: () => void;
  resetSeats: () => void;
  finishRound: (result: MultiplayerResult) => void;
};

interface BubbleShooterProps {
  worldRef: MutableRefObject<BubbleShooterWorld | null>;
  onFrame: (world: BubbleShooterWorld, events: BubbleShooterEvent[]) => void;
  getRenderWorld: (now: number) => BubbleShooterWorld | null;
  getRenderBufferDepth: () => number;
  actions: GameActions;
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const cornerRadius = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + cornerRadius, y);
  ctx.arcTo(x + width, y, x + width, y + height, cornerRadius);
  ctx.arcTo(x + width, y + height, x, y + height, cornerRadius);
  ctx.arcTo(x, y + height, x, y, cornerRadius);
  ctx.arcTo(x, y, x, y, cornerRadius);
  ctx.closePath();
}

function drawBubble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: BubbleColorId,
  alpha = 1,
  cache: BubbleSpriteCache | null = null,
): void {
  if (cache && drawCachedBubble(ctx, cache, x, y, radius, color, alpha)) return;
  drawBubbleVector(ctx, x, y, radius, color, alpha);
}

function drawWorld(
  ctx: CanvasRenderingContext2D,
  world: BubbleShooterWorld,
  localSeat: number,
  localAngle: number,
  isSpectator: boolean,
  spriteCache: BubbleSpriteCache | null,
  staticScene: HTMLCanvasElement | null,
  pendingShooter: number | null = null,
): void {
  ctx.save();

  if (world.shake > 0) {
    ctx.translate(
      (Math.random() - 0.5) * world.shake,
      (Math.random() - 0.5) * world.shake,
    );
  }

  if (staticScene) drawStaticSceneLayer(ctx, staticScene);
  else drawStaticScene(ctx);

  for (let row = 0; row < world.grid.length; row++) {
    for (let col = 0; col < rowLength(row, world.parity); col++) {
      const color = world.grid[row][col];
      if (color === 0) continue;
      drawBubble(
        ctx,
        cellX(row, col, world.parity),
        cellY(row),
        BUBBLE_R - 1,
        color,
        1,
        spriteCache,
      );
    }
  }

  for (const effect of world.effects) {
    drawBubble(
      ctx,
      effect.x,
      effect.y,
      (BUBBLE_R - 1) * Math.max(0.15, effect.life),
      effect.color,
      effect.life,
      spriteCache,
    );
  }

  for (const shooter of [0, 1] as const) {
    const state = world.shooters[shooter];
    const isLocal = !isSpectator && shooter === localSeat;
    const isPending = shooter === pendingShooter;

    if (
      world.phase === "playing" &&
      isLocal &&
      !state.projectile &&
      !isPending
    ) {
      ctx.save();
      ctx.strokeStyle = isLocal
        ? "rgba(140,255,190,.75)"
        : "rgba(255,255,255,.45)";
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 10]);
      ctx.beginPath();
      ctx.moveTo(
        state.shooterX + Math.sin(localAngle) * 26,
        SHOOTER_Y - Math.cos(localAngle) * 26,
      );
      ctx.lineTo(
        state.shooterX + Math.sin(localAngle) * 210,
        SHOOTER_Y - Math.cos(localAngle) * 210,
      );
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(state.shooterX, SHOOTER_Y);
    ctx.rotate(isLocal ? localAngle : state.angle);
    ctx.fillStyle = isLocal ? "#2b6b52" : "#1b3550";
    roundedRect(ctx, -11, -34, 22, 40, 8);
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(state.shooterX, SHOOTER_Y, 21, 0, Math.PI * 2);
    ctx.fillStyle = isLocal ? "#1d4a3a" : "#16304a";
    ctx.fill();

    if (isLocal) {
      ctx.beginPath();
      ctx.arc(state.shooterX, SHOOTER_Y, 27, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(125,255,176,.85)";
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    drawBubble(
      ctx,
      state.shooterX,
      SHOOTER_Y,
      BUBBLE_R - 3,
      state.current,
      state.projectile || isPending ? 0.35 : 1,
      spriteCache,
    );
    drawBubble(
      ctx,
      state.shooterX + (shooter === 0 ? -52 : 52),
      SHOOTER_Y,
      15,
      state.next,
      1,
      spriteCache,
    );

    if (state.projectile && !isPending) {
      drawBubble(
        ctx,
        state.projectile.x,
        state.projectile.y,
        BUBBLE_R - 1,
        state.projectile.color,
        1,
        spriteCache,
      );
    }
  }

  ctx.restore();
}

type BubblePerf = {
  loops: number;
  steps: number;
  renders: number;
  frames: number;
  shots: number;
  swaps: number;
  shooterColors: [BubbleColorId, BubbleColorId, BubbleColorId, BubbleColorId];
  snapshotBufferDepth: number;
  renderedGridHash: number;
  predictedShotRenderAt: number;
  pendingShotActive: boolean;
  simulationP95Ms: number;
  drawP95Ms: number;
  frameP95Ms: number;
  spriteCacheSize: number;
  spriteCacheBuilds: number;
  staticLayerBuilds: number;
  effectivePixelRatio: number;
  spriteCachePixelRatio: number;
  staticLayerWidth: number;
  staticLayerHeight: number;
};

type TimingWindow = {
  samples: Float64Array;
  sorted: Float64Array;
  index: number;
  count: number;
};

type RendererTiming = {
  simulation: TimingWindow;
  draw: TimingWindow;
  frame: TimingWindow;
  framesSincePercentile: number;
};

const TIMING_WINDOW_SIZE = 120;
const PERCENTILE_UPDATE_INTERVAL = 30;

function createTimingWindow(): TimingWindow {
  return {
    samples: new Float64Array(TIMING_WINDOW_SIZE),
    sorted: new Float64Array(TIMING_WINDOW_SIZE),
    index: 0,
    count: 0,
  };
}

function recordTimingSample(window: TimingWindow, value: number): void {
  window.samples[window.index] = value;
  window.index = (window.index + 1) % TIMING_WINDOW_SIZE;
  window.count = Math.min(TIMING_WINDOW_SIZE, window.count + 1);
}

function percentile95(window: TimingWindow): number {
  window.sorted.set(window.samples.subarray(0, window.count));
  window.sorted.subarray(0, window.count).sort();
  const index = Math.max(0, Math.ceil(window.count * 0.95) - 1);
  return window.count > 0 ? window.sorted[index] : 0;
}

type PendingShotPreview = {
  shooter: 0 | 1;
  angle: number;
  color: BubbleColorId;
  startedAt: number;
  acknowledged: boolean;
};

const PENDING_SHOT_TIMEOUT_MS = 1500;

function gridHash(world: BubbleShooterWorld): number {
  let hash = 2166136261;
  hash = Math.imul(hash ^ world.parity, 16777619);
  for (const row of world.grid) {
    hash = Math.imul(hash ^ row.length, 16777619);
    for (const cell of row) hash = Math.imul(hash ^ cell, 16777619);
  }
  return hash >>> 0;
}

const perfEnabled =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).has("perf");

export default function BubbleShooter({
  worldRef,
  onFrame,
  getRenderWorld,
  getRenderBufferDepth,
  actions,
}: BubbleShooterProps) {
  const best = useGameStore((state) => state.best);
  const muted = useGameStore((state) => state.muted);
  const toggleMuted = useGameStore((state) => state.toggleMuted);
  const sessionUiVersion = useSessionStore(selectSessionUiVersion);
  const session = useMemo(
    () => (sessionUiVersion ? useSessionStore.getState().session : null),
    [sessionUiVersion],
  );
  const mySeat = useSessionStore((state) => state.mySeat);
  const isOwner = useSessionStore((state) => state.isOwner);
  const isSpectator = useSessionStore((state) => state.isSpectator);
  const handshake = useSessionStore((state) => state.handshake);
  const error = useSessionStore((state) => state.error);

  const liveSession = session && "phase" in session ? session : null;
  const localSeat = mySeat !== null ? mySeat - 1 : -1;
  const canPlay =
    !isSpectator && localSeat >= 0 && liveSession?.phase === "playing";

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const bubbleSpriteCacheRef = useRef<BubbleSpriteCache | null>(null);
  const staticSceneRef = useRef<HTMLCanvasElement | null>(null);
  const effectivePixelRatioRef = useRef(0);
  const aimRef = useRef(0);
  const pendingShotRef = useRef<PendingShotPreview | null>(null);
  const [hud, setHud] = useState({ scores: [0, 0], epoch: 0 });
  const [newBest, setNewBest] = useState(false);
  const audioRef = useRef<AudioContext | null>(null);
  const mutedRef = useRef(muted);
  const lastEpochRef = useRef(-1);
  const perfRef = useRef<BubblePerf | null>(null);
  const rendererTimingRef = useRef<RendererTiming | null>(null);

  useEffect(() => {
    if (!perfEnabled) return;
    const perfWindow = window as Window & { __bubblePerf?: BubblePerf };
    perfRef.current = perfWindow.__bubblePerf ??= {
      loops: 0,
      steps: 0,
      renders: 0,
      frames: 0,
      shots: 0,
      swaps: 0,
      shooterColors: [1, 1, 1, 1],
      snapshotBufferDepth: 0,
      renderedGridHash: 0,
      predictedShotRenderAt: 0,
      pendingShotActive: false,
      simulationP95Ms: 0,
      drawP95Ms: 0,
      frameP95Ms: 0,
      spriteCacheSize: 0,
      spriteCacheBuilds: 0,
      staticLayerBuilds: 0,
      effectivePixelRatio: 0,
      spriteCachePixelRatio: 0,
      staticLayerWidth: 0,
      staticLayerHeight: 0,
    };
    rendererTimingRef.current ??= {
      simulation: createTimingWindow(),
      draw: createTimingWindow(),
      frame: createTimingWindow(),
      framesSincePercentile: 0,
    };
  }, []);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    if (perfRef.current) perfRef.current.renders += 1;
  });

  const beep = useCallback(
    (
      frequency: number,
      duration: number,
      type: OscillatorType = "sine",
      volume = 0.12,
    ) => {
      if (mutedRef.current) return;

      try {
        const AudioCtor =
          window.AudioContext ??
          (window as Window & { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtor) return;

        audioRef.current ??= new AudioCtor();
        const audio = audioRef.current;
        if (audio.state === "suspended") void audio.resume();

        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        oscillator.type = type;
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(volume, audio.currentTime);
        gain.gain.exponentialRampToValueAtTime(
          0.001,
          audio.currentTime + duration,
        );
        oscillator.connect(gain).connect(audio.destination);
        oscillator.start();
        oscillator.stop(audio.currentTime + duration);
      } catch {
        // Audio is optional; play continues without it.
      }
    },
    [],
  );

  const playEvent = useCallback(
    (event: BubbleShooterEvent) => {
      switch (event.type) {
        case "shoot":
          beep(680, 0.06, "square", 0.06);
          break;
        case "snap":
          beep(420, 0.05, "sine", 0.07);
          break;
        case "pop":
          beep(520 + Math.min(8, event.count) * 55, 0.16, "triangle", 0.1);
          break;
        case "drop":
        case "row":
          beep(240, 0.18, "sine", 0.08);
          break;
        case "over":
          beep(170, 0.28, "square", 0.12);
          window.setTimeout(() => beep(110, 0.34, "square", 0.1), 140);
          break;
        case "miss":
          break;
      }
    },
    [beep],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    if (perfRef.current) perfRef.current.loops += 1;

    const fit = () => {
      const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2);
      if (effectivePixelRatioRef.current === dpr) return;
      effectivePixelRatioRef.current = dpr;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      bubbleSpriteCacheRef.current = createBubbleSpriteCache(dpr);
      staticSceneRef.current = createStaticSceneLayer(dpr);
      if (perfRef.current && staticSceneRef.current) {
        perfRef.current.staticLayerBuilds += 1;
      }
    };
    fit();
    window.addEventListener("resize", fit);

    let last = performance.now();
    let raf = 0;

    const loop = (time: number) => {
      raf = requestAnimationFrame(loop);
      const frameStartedAt = perfRef.current ? performance.now() : 0;
      if (perfRef.current) perfRef.current.frames += 1;
      const dt = Math.min((time - last) / 16.666, 2.5);
      last = time;

      const authoritativeWorld = worldRef.current;
      if (!authoritativeWorld) {
        ctx.clearRect(0, 0, W, H);
        return;
      }

      if (isOwner && liveSession?.phase === "playing") {
        if (perfRef.current) perfRef.current.steps += 1;
        const simulationStartedAt = perfRef.current ? performance.now() : 0;
        const { events, result } = step(authoritativeWorld, dt);
        if (rendererTimingRef.current) {
          recordTimingSample(
            rendererTimingRef.current.simulation,
            performance.now() - simulationStartedAt,
          );
        }
        for (const event of events) playEvent(event);
        if (result) actions.finishRound(result);
        onFrame(authoritativeWorld, events);
      }

      let renderWorld = getRenderWorld(time) ?? authoritativeWorld;

      let pendingShot = pendingShotRef.current;
      if (pendingShot) {
        const authoritativeProjectile =
          authoritativeWorld.shooters[pendingShot.shooter].projectile;
        if (authoritativeProjectile) pendingShot.acknowledged = true;
        if (
          !canPlay ||
          time - pendingShot.startedAt > PENDING_SHOT_TIMEOUT_MS ||
          (pendingShot.acknowledged && !authoritativeProjectile)
        ) {
          if (pendingShot.acknowledged && !authoritativeProjectile) {
            renderWorld = authoritativeWorld;
          }
          pendingShotRef.current = null;
          pendingShot = null;
        }
      }

      const localAngle =
        isOwner && localSeat >= 0
          ? authoritativeWorld.shooters[localSeat].angle
          : aimRef.current;
      const drawStartedAt = perfRef.current ? performance.now() : 0;
      drawWorld(
        ctx,
        renderWorld,
        localSeat,
        localAngle,
        isSpectator,
        bubbleSpriteCacheRef.current,
        staticSceneRef.current,
        pendingShot?.shooter ?? null,
      );
      if (pendingShot) {
        const elapsedFrames = Math.max(
          0,
          (time - pendingShot.startedAt) / 16.666,
        );
        const distance = PROJECTILE_SPEED * elapsedFrames;
        const shooterX = renderWorld.shooters[pendingShot.shooter].shooterX;
        drawBubble(
          ctx,
          shooterX + Math.sin(pendingShot.angle) * distance,
          SHOOTER_Y - Math.cos(pendingShot.angle) * distance,
          BUBBLE_R - 1,
          pendingShot.color,
          0.9,
          bubbleSpriteCacheRef.current,
        );
      }
      if (rendererTimingRef.current) {
        recordTimingSample(
          rendererTimingRef.current.draw,
          performance.now() - drawStartedAt,
        );
      }

      const scores: [number, number] = [
        authoritativeWorld.shooters[0].score,
        authoritativeWorld.shooters[1].score,
      ];
      if (perfRef.current) {
        perfRef.current.snapshotBufferDepth = getRenderBufferDepth();
        perfRef.current.renderedGridHash = gridHash(renderWorld);
        perfRef.current.pendingShotActive = pendingShot !== null;
        perfRef.current.shooterColors = [
          renderWorld.shooters[0].current,
          renderWorld.shooters[0].next,
          renderWorld.shooters[1].current,
          renderWorld.shooters[1].next,
        ];
        perfRef.current.spriteCacheSize =
          bubbleSpriteCacheRef.current?.sprites.size ?? 0;
        perfRef.current.spriteCacheBuilds =
          bubbleSpriteCacheRef.current?.buildCount ?? 0;
        perfRef.current.effectivePixelRatio = effectivePixelRatioRef.current;
        perfRef.current.spriteCachePixelRatio =
          bubbleSpriteCacheRef.current?.pixelRatio ?? 0;
        perfRef.current.staticLayerWidth = staticSceneRef.current?.width ?? 0;
        perfRef.current.staticLayerHeight = staticSceneRef.current?.height ?? 0;
        if (pendingShot && !perfRef.current.predictedShotRenderAt) {
          perfRef.current.predictedShotRenderAt = Date.now();
        }
        const timing = rendererTimingRef.current;
        if (timing) {
          recordTimingSample(timing.frame, performance.now() - frameStartedAt);
          timing.framesSincePercentile += 1;
          if (timing.framesSincePercentile >= PERCENTILE_UPDATE_INTERVAL) {
            perfRef.current.simulationP95Ms = percentile95(timing.simulation);
            perfRef.current.drawP95Ms = percentile95(timing.draw);
            perfRef.current.frameP95Ms = percentile95(timing.frame);
            timing.framesSincePercentile = 0;
          }
        }
      }
      const epoch = liveSession?.epoch ?? 0;
      setHud((previous) =>
        previous.scores[0] === scores[0] &&
        previous.scores[1] === scores[1] &&
        previous.epoch === epoch
          ? previous
          : { scores, epoch },
      );

      if (epoch !== lastEpochRef.current) {
        lastEpochRef.current = epoch;
        setNewBest(false);
      }
      if (liveSession?.phase === "over" && liveSession.result) {
        const score = localSeat >= 0 ? liveSession.result.scores[localSeat] : 0;
        if (score > useGameStore.getState().best) {
          useGameStore.getState().setBest(score);
          setNewBest(true);
        }
      }
    };

    raf = requestAnimationFrame(loop);

    const onVisibility = () => {
      last = performance.now();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", fit);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [
    worldRef,
    onFrame,
    getRenderWorld,
    getRenderBufferDepth,
    actions,
    isOwner,
    liveSession?.phase,
    liveSession?.epoch,
    liveSession?.result,
    localSeat,
    isSpectator,
    playEvent,
  ]);

  const isOverHud = (target: EventTarget | null): boolean =>
    target instanceof HTMLElement && target.closest(".hud") !== null;

  const pointerPosition = (
    event: React.PointerEvent<HTMLDivElement>,
  ): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;

    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return null;

    return {
      x: ((event.clientX - rect.left) / rect.width) * W,
      y: ((event.clientY - rect.top) / rect.height) * H,
    };
  };

  const aimAtPoint = (x: number, y: number): void => {
    const world = worldRef.current;
    if (!world || localSeat < 0) return;
    const angle = aimAngleFromPoint(world.shooters[localSeat].shooterX, x, y);
    aimRef.current = angle;
    actions.aim(angle);
  };

  const fireLocal = useCallback((): void => {
    if (!canPlay) return;
    if (!isOwner) {
      const world = worldRef.current;
      if (!world || localSeat < 0 || localSeat > 1) return;
      const shooter = localSeat as 0 | 1;
      if (world.shooters[shooter].projectile || pendingShotRef.current) return;
      pendingShotRef.current = {
        shooter,
        angle: aimRef.current,
        color: world.shooters[shooter].current,
        startedAt: performance.now(),
        acknowledged: false,
      };
    }
    actions.fire();
  }, [actions, canPlay, isOwner, localSeat, worldRef]);

  const swapAtPoint = (x: number, y: number): boolean => {
    const world = worldRef.current;
    if (!world || !canPlay || localSeat < 0 || localSeat > 1) return false;
    const nextX = world.shooters[localSeat].shooterX +
      (localSeat === 0 ? -52 : 52);
    if (Math.hypot(x - nextX, y - SHOOTER_Y) > BUBBLE_R) return false;
    if (perfRef.current) perfRef.current.swaps += 1;
    actions.swap();
    return true;
  };

  const handlePointerMove = (
    event: React.PointerEvent<HTMLDivElement>,
  ): void => {
    if (isOverHud(event.target)) return;
    if (!canPlay) return;
    const point = pointerPosition(event);
    if (point) aimAtPoint(point.x, point.y);
  };

  const handlePointerDown = (
    event: React.PointerEvent<HTMLDivElement>,
  ): void => {
    if (isOverHud(event.target)) return;
    if ((event.target as HTMLElement).closest("button")) return;
    if (!canPlay) return;
    const point = pointerPosition(event);
    if (
      event.pointerType !== "touch" &&
      point &&
      swapAtPoint(point.x, point.y)
    ) {
      return;
    }
    if (point) aimAtPoint(point.x, point.y);
    if (event.pointerType !== "touch") {
      if (perfRef.current) perfRef.current.shots += 1;
      fireLocal();
    }
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (isOverHud(event.target)) return;
    if ((event.target as HTMLElement).closest("button")) return;
    if (!canPlay || event.pointerType !== "touch") return;
    const point = pointerPosition(event);
    if (point && swapAtPoint(point.x, point.y)) return;
    if (perfRef.current) perfRef.current.shots += 1;
    fireLocal();
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();

      if (key === " " || key === "enter") {
        if (!canPlay) return;
        event.preventDefault();
        if (perfRef.current) perfRef.current.shots += 1;
        fireLocal();
        return;
      }

      if (key === "arrowleft" || key === "a") {
        event.preventDefault();
        const next = Math.max(
          -MAX_ANGLE,
          Math.min(MAX_ANGLE, aimRef.current - 0.045),
        );
        aimRef.current = next;
        actions.aim(next);
        return;
      }

      if (key === "arrowright" || key === "d") {
        event.preventDefault();
        const next = Math.max(
          -MAX_ANGLE,
          Math.min(MAX_ANGLE, aimRef.current + 0.045),
        );
        aimRef.current = next;
        actions.aim(next);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canPlay, fireLocal, actions]);

  const showOverlays =
    handshake === "host-lost" ||
    handshake === "connecting" ||
    liveSession?.phase === "paused" ||
    liveSession?.phase === "over";

  return (
    <>
      <div className="hud hud-scores">
        <div className={"hud-player" + (localSeat === 0 ? " is-local" : "")}>
          <small>{isSpectator ? "P1" : mySeat === 1 ? "YOU" : "P1"}</small>
          <span>{hud.scores[0]}</span>
        </div>
        <div className={"hud-player" + (localSeat === 1 ? " is-local" : "")}>
          <small>{isSpectator ? "P2" : mySeat === 2 ? "YOU" : "P2"}</small>
          <span>{hud.scores[1]}</span>
        </div>
        <div className="hud-round">
          <small>ROUND</small>
          <span>{liveSession?.epoch ?? 0}</span>
        </div>
        <div className="hud-best">
          <small>BEST</small>
          <span>{best}</span>
        </div>
        <button
          id="mute-btn"
          type="button"
          title="Toggle sound"
          aria-label={muted ? "Unmute sound" : "Mute sound"}
          onClick={(event) => {
            event.currentTarget.blur();
            toggleMuted();
          }}
        >
          {muted ? "🔇" : "🔊"}
        </button>
      </div>
      <div
        className="wrap"
        id="wrap"
        ref={wrapRef}
        onPointerMove={handlePointerMove}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
      >
        <canvas ref={canvasRef} width={W} height={H} />

        {showOverlays && (
          <Overlays
            session={session}
            mySeat={mySeat}
            isOwner={isOwner}
            isSpectator={isSpectator}
            best={best}
            newBest={newBest}
            actions={actions}
            handshake={handshake}
            error={error}
          />
        )}
      </div>
    </>
  );
}
