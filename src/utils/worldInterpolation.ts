import type { BubbleShooterWorld, PopEffect } from "./bubbleShooter";

export interface WorldSnapshot {
  world: BubbleShooterWorld;
  receivedAt: number;
}

const MAX_SNAPSHOTS = 12;
const RENDER_DELAY_MS = 80;

export function pushWorldSnapshot(
  buffer: WorldSnapshot[],
  world: BubbleShooterWorld,
  receivedAt: number,
): void {
  buffer.push({ world: cloneWorld(world), receivedAt });
  if (buffer.length > MAX_SNAPSHOTS) {
    buffer.splice(0, buffer.length - MAX_SNAPSHOTS);
  }
}

export function sampleWorldSnapshots(
  buffer: WorldSnapshot[],
  now: number,
): BubbleShooterWorld | null {
  const newest = buffer.at(-1);
  if (!newest) return null;

  const targetTime = now - RENDER_DELAY_MS;
  let before: WorldSnapshot | undefined;
  let after: WorldSnapshot | undefined;
  for (const snapshot of buffer) {
    if (snapshot.receivedAt <= targetTime) before = snapshot;
    if (snapshot.receivedAt >= targetTime) {
      after = snapshot;
      break;
    }
  }

  if (!before || !after) return cloneWorld(newest.world);
  if (before === after || !canInterpolate(before.world, after.world)) {
    return cloneWorld(after.world);
  }

  const duration = after.receivedAt - before.receivedAt;
  if (duration <= 0) return cloneWorld(after.world);
  const amount = (targetTime - before.receivedAt) / duration;
  const world = cloneWorld(before.world);

  for (let index = 0; index < world.shooters.length; index += 1) {
    const from = before.world.shooters[index].projectile;
    const to = after.world.shooters[index].projectile;
    if (from && to && world.shooters[index].projectile) {
      world.shooters[index].projectile = {
        x: interpolate(from.x, to.x, amount),
        y: interpolate(from.y, to.y, amount),
        vx: interpolate(from.vx, to.vx, amount),
        vy: interpolate(from.vy, to.vy, amount),
        color: from.color,
      };
    }
  }

  world.effects = before.world.effects.map((effect, index) => {
    const next = after.world.effects[index];
    return interpolateEffect(effect, next, amount);
  });

  return world;
}

function canInterpolate(
  before: BubbleShooterWorld,
  after: BubbleShooterWorld,
): boolean {
  if (
    before.phase !== after.phase ||
    before.parity !== after.parity ||
    before.shots !== after.shots ||
    before.lastRowShot !== after.lastRowShot ||
    before.grid.length !== after.grid.length ||
    before.effects.length !== after.effects.length
  ) {
    return false;
  }

  for (let row = 0; row < before.grid.length; row += 1) {
    if (before.grid[row].length !== after.grid[row].length) return false;
    for (let column = 0; column < before.grid[row].length; column += 1) {
      if (before.grid[row][column] !== after.grid[row][column]) return false;
    }
  }

  for (let index = 0; index < before.shooters.length; index += 1) {
    const from = before.shooters[index];
    const to = after.shooters[index];
    if (
      from.score !== to.score ||
      from.current !== to.current ||
      from.next !== to.next ||
      Boolean(from.projectile) !== Boolean(to.projectile) ||
      (from.projectile &&
        to.projectile &&
        from.projectile.color !== to.projectile.color)
    ) {
      return false;
    }
  }

  return before.effects.every((effect, index) => {
    const next = after.effects[index];
    return effect.color === next.color && effect.fall === next.fall;
  });
}

function interpolateEffect(
  from: PopEffect,
  to: PopEffect,
  amount: number,
): PopEffect {
  return {
    ...from,
    x: interpolate(from.x, to.x, amount),
    y: interpolate(from.y, to.y, amount),
    life: interpolate(from.life, to.life, amount),
  };
}

function interpolate(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

function cloneWorld(world: BubbleShooterWorld): BubbleShooterWorld {
  return {
    ...world,
    grid: world.grid.map((row) => [...row]),
    shooters: world.shooters.map((shooter) => ({
      ...shooter,
      projectile: shooter.projectile ? { ...shooter.projectile } : null,
    })) as BubbleShooterWorld["shooters"],
    effects: world.effects.map((effect) => ({ ...effect })),
  };
}
