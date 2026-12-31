import {
  BUBBLE_COLORS,
  BUBBLE_R,
  DEATH_Y,
  H,
  W,
  bubbleColor,
  type BubbleColorId,
} from "./bubbleShooter";

const BUBBLE_RADII = [BUBBLE_R - 1, BUBBLE_R - 3, 15] as const;

export interface BubbleSpriteCache {
  pixelRatio: number;
  sprites: Map<string, HTMLCanvasElement>;
  buildCount: number;
}

function spriteKey(radius: number, color: BubbleColorId): string {
  return `${radius}:${color}`;
}

function drawBubbleArtwork(
  ctx: CanvasRenderingContext2D,
  radius: number,
  color: BubbleColorId,
): void {
  ctx.beginPath();
  ctx.arc(radius, radius, radius, 0, Math.PI * 2);
  ctx.fillStyle = bubbleColor(color);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(radius - radius * 0.3, radius - radius * 0.34, radius * 0.3, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,255,255,.5)";
  ctx.fill();

  ctx.beginPath();
  ctx.arc(radius, radius, radius - 1.2, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(0,0,0,.18)";
  ctx.lineWidth = 2;
  ctx.stroke();
}

export function drawBubbleVector(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: BubbleColorId,
  alpha = 1,
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x - radius, y - radius);
  drawBubbleArtwork(ctx, radius, color);
  ctx.restore();
}

export function createBubbleSpriteCache(pixelRatio: number): BubbleSpriteCache {
  const ratio = Math.max(1, pixelRatio);
  const cache: BubbleSpriteCache = {
    pixelRatio: ratio,
    sprites: new Map(),
    buildCount: 0,
  };

  for (const radius of BUBBLE_RADII) {
    for (const color of BUBBLE_COLORS.keys()) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(radius * 2 * ratio);
      canvas.height = Math.ceil(radius * 2 * ratio);
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;
      ctx.scale(ratio, ratio);
      drawBubbleArtwork(ctx, radius, (color + 1) as BubbleColorId);
      cache.sprites.set(spriteKey(radius, (color + 1) as BubbleColorId), canvas);
      cache.buildCount += 1;
    }
  }

  return cache;
}

export function drawCachedBubble(
  ctx: CanvasRenderingContext2D,
  cache: BubbleSpriteCache,
  x: number,
  y: number,
  radius: number,
  color: BubbleColorId,
  alpha = 1,
): boolean {
  const sprite = cache.sprites.get(spriteKey(radius, color));
  if (!sprite) return false;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
  return true;
}

export function drawStaticScene(ctx: CanvasRenderingContext2D): void {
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
}

export function createStaticSceneLayer(
  pixelRatio: number,
): HTMLCanvasElement | null {
  const ratio = Math.max(1, pixelRatio);
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil((W + 60) * ratio);
  canvas.height = Math.ceil((H + 60) * ratio);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.scale(ratio, ratio);
  ctx.translate(30, 30);
  drawStaticScene(ctx);
  return canvas;
}

export function drawStaticSceneLayer(
  ctx: CanvasRenderingContext2D,
  layer: HTMLCanvasElement,
): void {
  ctx.drawImage(layer, -30, -30, W + 60, H + 60);
}
