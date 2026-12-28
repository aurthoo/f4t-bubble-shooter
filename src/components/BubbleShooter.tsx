import { useCallback, useEffect, useRef, useState } from "react";
import {
  BUBBLE_R,
  DEATH_Y,
  H,
  SHOOTER_Y,
  W,
  aimAt,
  bubbleColor,
  cellX,
  createWorld,
  fire,
  nudgeAngle,
  rowLength,
  cellY,
  startWorld,
  step,
  type BubbleColorId,
  type BubbleShooterEvent,
  type BubbleShooterWorld,
  type GameResult,
  type GamePhase,
} from "../utils/bubbleShooter";
import { useGameStore } from "../store/gameStore";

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
  ctx.arcTo(x, y, x + width, y, cornerRadius);
  ctx.closePath();
}

function drawBubble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: BubbleColorId,
  alpha = 1,
): void {
  ctx.save();
  ctx.globalAlpha = alpha;

  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = bubbleColor(color);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(x - radius * 0.3, y - radius * 0.34, radius * 0.3, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,255,255,.5)";
  ctx.fill();

  ctx.beginPath();
  ctx.arc(x, y, radius - 1.2, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(0,0,0,.18)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.restore();
}

function drawBubbleShooter(
  ctx: CanvasRenderingContext2D,
  world: BubbleShooterWorld,
): void {
  ctx.save();

  if (world.shake > 0) {
    ctx.translate(
      (Math.random() - 0.5) * world.shake,
      (Math.random() - 0.5) * world.shake,
    );
  }

  const background = ctx.createLinearGradient(0, 0, 0, H);
  background.addColorStop(0, "#122a44");
  background.addColorStop(1, "#08111c");
  ctx.fillStyle = background;
  ctx.fillRect(-30, -30, W + 60, H + 60);

  ctx.strokeStyle = "rgba(255,90,110,.55)";
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(0, DEATH_Y);
  ctx.lineTo(W, DEATH_Y);
  ctx.stroke();
  ctx.setLineDash([]);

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
    );
  }

  if (world.phase === "playing" && !world.projectile) {
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,.5)";
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 10]);
    ctx.beginPath();
    ctx.moveTo(
      world.shooterX + Math.sin(world.angle) * 26,
      SHOOTER_Y - Math.cos(world.angle) * 26,
    );
    ctx.lineTo(
      world.shooterX + Math.sin(world.angle) * 210,
      SHOOTER_Y - Math.cos(world.angle) * 210,
    );
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(world.shooterX, SHOOTER_Y);
  ctx.rotate(world.angle);
  ctx.fillStyle = "#1b3550";
  roundedRect(ctx, -11, -34, 22, 40, 8);
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(world.shooterX, SHOOTER_Y, 21, 0, Math.PI * 2);
  ctx.fillStyle = "#16304a";
  ctx.fill();

  drawBubble(
    ctx,
    world.shooterX,
    SHOOTER_Y,
    BUBBLE_R - 3,
    world.current,
    world.projectile ? 0.35 : 1,
  );

  ctx.fillStyle = "rgba(255,255,255,.55)";
  ctx.font = "700 11px -apple-system, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("NEXT", W - 48, H - 78);
  drawBubble(ctx, W - 48, H - 46, 15, world.next);

  if (world.projectile) {
    drawBubble(
      ctx,
      world.projectile.x,
      world.projectile.y,
      BUBBLE_R - 1,
      world.projectile.color,
    );
  }

  ctx.restore();
}

export default function BubbleShooter() {
  const best = useGameStore((state) => state.best);
  const muted = useGameStore((state) => state.muted);
  const setBest = useGameStore((state) => state.setBest);
  const toggleMuted = useGameStore((state) => state.toggleMuted);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<BubbleShooterWorld | null>(null);
  if (worldRef.current === null) {
    worldRef.current = createWorld(best);
  }

  const bestRef = useRef(best);
  const mutedRef = useRef(muted);
  const audioRef = useRef<AudioContext | null>(null);
  const keysRef = useRef({ left: false, right: false });

  const [score, setScore] = useState(0);
  const [phase, setPhase] = useState<GamePhase>("ready");
  const [final, setFinal] = useState<GameResult | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    bestRef.current = best;
  }, [best]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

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

  const sync = useCallback((world: BubbleShooterWorld) => {
    setScore((previous) => (previous === world.score ? previous : world.score));
  }, []);

  const startGame = useCallback(() => {
    const world = startWorld(bestRef.current);
    worldRef.current = world;
    setFinal(null);
    setCopied(false);
    setScore(0);
    setPhase("playing");
  }, []);

  const shareScore = useCallback(async () => {
    const world = worldRef.current;
    if (!world) return;

    const text = `Bubble Shooter — ${world.score} points\n${window.location.href}`;

    const done = () => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    };

    const fallback = () => {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand("copy");
        done();
      } catch {
        // Clipboard unavailable; leave the score on screen.
      }
      document.body.removeChild(area);
    };

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        done();
      } else {
        fallback();
      }
    } catch {
      fallback();
    }
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const fit = () => {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();
    window.addEventListener("resize", fit);

    let last = performance.now();
    let raf = 0;

    const loop = (time: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min((time - last) / 16.666, 2.5);
      last = time;

      const world = worldRef.current;
      if (!world) return;

      if (world.phase === "playing") {
        const direction =
          (keysRef.current.right ? 1 : 0) - (keysRef.current.left ? 1 : 0);
        if (direction !== 0) nudgeAngle(world, direction * 0.045 * dt);
      }

      const { events, result } = step(world, dt);
      for (const event of events) playEvent(event);

      if (result) {
        setFinal(result);
        setBest(result.best);
        setPhase("over");
      }

      sync(world);
      drawBubbleShooter(ctx, world);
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
  }, [playEvent, setBest, sync]);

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

  const aimAtPoint = (
    world: BubbleShooterWorld,
    x: number,
    y: number,
  ): void => {
    aimAt(world, x, Math.min(y, SHOOTER_Y - 6));
  };

  const handlePointerMove = (
    event: React.PointerEvent<HTMLDivElement>,
  ): void => {
    const world = worldRef.current;
    if (!world || world.phase !== "playing") return;

    const point = pointerPosition(event);
    if (!point) return;
    aimAtPoint(world, point.x, point.y);
  };

  const handlePointerDown = (
    event: React.PointerEvent<HTMLDivElement>,
  ): void => {
    if ((event.target as HTMLElement).closest("button")) return;

    const world = worldRef.current;
    if (!world) return;

    if (world.phase === "ready" || world.phase === "over") {
      startGame();
      return;
    }
    if (world.phase !== "playing") return;

    const point = pointerPosition(event);
    if (point) aimAtPoint(world, point.x, point.y);

    if (event.pointerType !== "touch") {
      for (const gameEvent of fire(world)) playEvent(gameEvent);
    }
  };

  const handlePointerUp = (
    event: React.PointerEvent<HTMLDivElement>,
  ): void => {
    if ((event.target as HTMLElement).closest("button")) return;

    const world = worldRef.current;
    if (!world || world.phase !== "playing") return;
    if (event.pointerType !== "touch") return;

    for (const gameEvent of fire(world)) playEvent(gameEvent);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();

      if (key === " " || key === "enter") {
        event.preventDefault();
        const world = worldRef.current;
        if (!world) return;

        if (world.phase === "ready" || world.phase === "over") {
          startGame();
        } else if (world.phase === "playing") {
          for (const gameEvent of fire(world)) playEvent(gameEvent);
        }
        return;
      }

      const world = worldRef.current;
      if (!world || world.phase !== "playing") return;

      if (key === "arrowleft" || key === "a") {
        event.preventDefault();
        keysRef.current.left = true;
      }
      if (key === "arrowright" || key === "d") {
        event.preventDefault();
        keysRef.current.right = true;
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (key === "arrowleft" || key === "a") keysRef.current.left = false;
      if (key === "arrowright" || key === "d") keysRef.current.right = false;
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [startGame, playEvent]);

  return (
    <div
      className="wrap"
      id="wrap"
      ref={wrapRef}
      onPointerMove={handlePointerMove}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      <canvas ref={canvasRef} width={W} height={H} />

      <div className="hud">
        <div className="hud-item">
          <small>SCORE</small>
          <span>{score}</span>
        </div>
        <div className="hud-item">
          <small>BEST</small>
          <span>{best}</span>
        </div>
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

      {phase === "ready" && (
        <div className="overlay">
          <div className="icon-big">🫧</div>
          <div className="title">
            <span>BUBBLE SHOOTER</span>
            <span className="sub">AIM · MATCH 3 · POP</span>
          </div>
          <div className="tip">
            Match <b>3 or more</b> bubbles of the same colour to pop them.
            <br />
            Anything left hanging with nothing above it falls too.
            <br />
            Mouse: move to aim, click to fire. Touch: drag to aim, release to
            fire. Keyboard: <b>← →</b> and <b>Space</b>.
          </div>
          <div className="best">
            {best > 0 ? `Best: ${best}` : "First time!"}
          </div>
          <div className="btn-row">
            <button
              className="btn-primary"
              type="button"
              onClick={(event) => {
                event.currentTarget.blur();
                startGame();
              }}
            >
              START
            </button>
          </div>
        </div>
      )}

      {phase === "over" && final && (
        <div className="overlay">
          <div className="medal">{final.medal}</div>
          <div className="title" style={{ fontSize: 30 }}>
            GAME OVER
          </div>
          <div className="over-reason">The bubbles reached the bottom.</div>
          <div className="score-final">{final.score}</div>
          {final.isRecord && <div className="new-record">🏆 NEW RECORD!</div>}
          <div className="best">Best: {final.best}</div>
          <div className="btn-row">
            <button
              className="btn-primary"
              type="button"
              onClick={(event) => {
                event.currentTarget.blur();
                startGame();
              }}
            >
              PLAY AGAIN
            </button>
            <button
              className="btn-ghost"
              type="button"
              onClick={(event) => {
                event.currentTarget.blur();
                void shareScore();
              }}
            >
              {copied ? "Copied!" : "SHARE SCORE"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}