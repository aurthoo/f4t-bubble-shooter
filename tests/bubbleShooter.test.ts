import { afterEach, describe, expect, test, vi } from "vitest";
import {
  MAX_ANGLE,
  SHOOTER_Y,
  W,
  aimAt,
  cellX,
  cellY,
  createWorld,
  fire,
  finishGame,
  hasReachedDeath,
  medalFor,
  resolveMatch,
  rowLength,
  snapTo,
  startWorld,
  step,
  type BubbleCell,
  type BubbleShooterWorld,
} from "../src/utils/bubbleShooter";

afterEach(() => {
  vi.restoreAllMocks();
});

function seededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function useRandom(seed: number): void {
  vi.spyOn(Math, "random").mockImplementation(seededRandom(seed));
}

function rowOf(row: number, values: number[] = []): BubbleCell[] {
  const cells = Array<BubbleCell>(rowLength(row, 0)).fill(0);
  values.forEach((value, index) => {
    cells[index] = value as BubbleCell;
  });
  return cells;
}

function makeWorld(rows: BubbleCell[][], best = 0): BubbleShooterWorld {
  const world = createWorld(best);
  world.grid = rows;
  world.phase = "ready";
  world.parity = 0;
  world.angle = 0;
  world.shooterX = W / 2;
  world.current = 1;
  world.next = 2;
  world.projectile = null;
  world.shots = 0;
  world.score = 0;
  world.effects = [];
  world.shake = 0;
  return world;
}

describe("bubble shooter setup", () => {
  test("creates a five-row staggered board and picks colors present on it", () => {
    useRandom(11);

    const world = createWorld(42);

    expect(world.phase).toBe("ready");
    expect(world.score).toBe(0);
    expect(world.best).toBe(42);
    expect(world.grid).toHaveLength(5);
    expect(world.grid[0]).toHaveLength(11);
    expect(world.grid[1]).toHaveLength(10);
    expect(world.grid[2]).toHaveLength(11);
    expect(
      world.grid.every((row) =>
        row.every((cell) => cell >= 1 && cell <= 6),
      ),
    ).toBe(true);
    expect(
      [world.current, world.next].every((color) =>
        world.grid.flat().includes(color),
      ),
    ).toBe(true);
  });

  test("startWorld begins a fresh playable board", () => {
    useRandom(12);

    const world = startWorld(7);

    expect(world.phase).toBe("playing");
    expect(world.projectile).toBeNull();
    expect(world.shots).toBe(0);
    expect(world.score).toBe(0);
    expect(world.best).toBe(7);
  });
});

describe("aiming and shooting", () => {
  test("aim is clamped to the maximum angle", () => {
    const world = startWorld(0);

    aimAt(world, -500, SHOOTER_Y - 10);
    expect(world.angle).toBeCloseTo(-MAX_ANGLE, 5);

    aimAt(world, W + 500, SHOOTER_Y - 10);
    expect(world.angle).toBeCloseTo(MAX_ANGLE, 5);
  });

  test("fire launches the current bubble and ignores a second shot", () => {
    const world = startWorld(0);
    aimAt(world, W / 2, SHOOTER_Y - 200);
    expect(world.angle).toBeCloseTo(0, 5);

    expect(fire(world)).toEqual([{ type: "shoot" }]);
    expect(world.projectile).not.toBeNull();
    expect(world.projectile?.color).toBe(world.current);
    expect(world.projectile?.vy).toBeLessThan(0);
    expect(world.shots).toBe(1);

    expect(fire(world)).toEqual([]);
    expect(world.shots).toBe(1);
  });

  test("fire does nothing before the game starts", () => {
    const world = createWorld(0);

    expect(fire(world)).toEqual([]);
    expect(world.projectile).toBeNull();
  });
});

describe("snapping", () => {
  test("snapTo places in the nearest supported cell and swaps the next color", () => {
    const world = makeWorld([
      rowOf(0, [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2]),
      rowOf(1),
      rowOf(2),
    ]);
    world.projectile = {
      x: cellX(0, 5, 0),
      y: cellY(0),
      color: 4,
      vx: 0,
      vy: -1,
    };

    const placed = snapTo(world, cellX(0, 5, 0), cellY(0));

    expect(placed).toEqual({ r: 0, c: 5, color: 4 });
    expect(world.grid[0][5]).toBe(4);
    expect(world.projectile).toBeNull();
    expect(world.current).toBe(2);
    expect(world.next).not.toBe(2);
  });

  test("snapTo swaps colors when the board has no supported empty cell", () => {
    const world = makeWorld(
      Array.from({ length: 22 }, (_, row) =>
        Array<BubbleCell>(rowLength(row, 0)).fill(1),
      ),
    );
    world.projectile = { x: W / 2, y: 100, color: 3, vx: 0, vy: -1 };

    expect(snapTo(world, W / 2, 100)).toBeNull();
    expect(world.projectile).toBeNull();
    expect(world.current).toBe(2);
    expect(world.next).not.toBe(2);
  });
});

describe("matching and falling", () => {
  test("resolveMatch removes a group of three and scores", () => {
    const world = makeWorld([
      rowOf(0, [1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 2]),
      rowOf(1),
      rowOf(2),
    ]);

    const events = resolveMatch(world, 0, 0);

    expect(world.score).toBe(30);
    expect(
      events.some(
        (event) => event.type === "pop" && event.count === 3,
      ),
    ).toBe(true);
    expect(world.grid[0][0]).toBe(0);
    expect(world.grid[0][1]).toBe(0);
    expect(world.grid[0][2]).toBe(0);
    expect(world.grid[0][10]).toBe(2);
  });

  test("resolveMatch ignores groups smaller than three", () => {
    const world = makeWorld([
      rowOf(0, [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 2]),
      rowOf(1),
      rowOf(2),
    ]);

    const score = world.score;

    expect(resolveMatch(world, 0, 0)).toEqual([]);
    expect(world.score).toBe(score);
  });

  test("resolveMatch drops clusters that lose their anchor", () => {
    const world = makeWorld([
      rowOf(0, [2, 2, 2, 0, 0, 0, 0, 0, 0, 0, 0]),
      rowOf(1),
      rowOf(2),
      rowOf(3, [1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0]),
      rowOf(4, [0, 0, 0, 0, 0, 1]),
    ]);

    const events = resolveMatch(world, 3, 0);

    expect(world.score).toBe(50);
    const drop = events.find((event) => event.type === "drop");
    expect(drop?.type).toBe("drop");
    if (drop?.type === "drop") {
      expect(drop.count).toBe(1);
      expect(drop.cells).toEqual([{ r: 4, c: 5, color: 1 }]);
    }
  });
});

describe("stepping", () => {
  test("step adds a row every eight shots", () => {
    const world = startWorld(0);
    world.grid = [
      rowOf(0, [1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1]),
      rowOf(1, Array(10).fill(2)),
      rowOf(2, Array(11).fill(3)),
      rowOf(3, Array(10).fill(4)),
      rowOf(4, Array(11).fill(5)),
    ];
    world.phase = "playing";
    world.shots = 8;
    world.projectile = { x: W / 2, y: 20, color: 6, vx: 0, vy: -1 };

    const { events } = step(world, 1);

    expect(world.grid).toHaveLength(6);
    expect(world.parity).toBe(1);
    expect(events.some((event) => event.type === "row")).toBe(true);
  });

  test("step snaps a projectile onto the board and clears it", () => {
    const world = makeWorld([
      rowOf(0),
      rowOf(1),
      rowOf(2),
    ]);
    world.phase = "playing";
    world.projectile = {
      x: cellX(0, 3, 0),
      y: cellY(0) - 100,
      color: 2,
      vx: 0,
      vy: -1,
    };

    const { events } = step(world, 10);

    expect(world.projectile).toBeNull();
    expect(events.some((event) => event.type === "snap")).toBe(true);
    expect(world.effects).toHaveLength(0);
    expect(world.grid.some((row) => row.includes(2))).toBe(true);
  });

  test("hasReachedDeath triggers at the bottom row", () => {
    const rows = Array.from({ length: 16 }, (_, row) =>
      row === 15 ? rowOf(row, [1]) : rowOf(row),
    );
    expect(hasReachedDeath(makeWorld(rows))).toBe(true);

    const safeRows = Array.from({ length: 15 }, (_, row) =>
      row === 14 ? rowOf(row, [1]) : rowOf(row),
    );
    expect(hasReachedDeath(makeWorld(safeRows))).toBe(false);
  });
});

describe("game over", () => {
  test("finishGame records a new best and picks the crown", () => {
    const world = startWorld(100);
    world.score = 250;

    const result = finishGame(world);

    expect(result).toEqual({
      score: 250,
      best: 250,
      isRecord: true,
      medal: "👑",
    });
    expect(world.phase).toBe("over");
  });

  test("medals scale with score and records", () => {
    expect(medalFor(100)).toBe("🥉");
    expect(medalFor(600)).toBe("🥇");
    expect(medalFor(10, true)).toBe("👑");
  });
});