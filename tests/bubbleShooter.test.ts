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
  resolveMatch,
  rowLength,
  snapTo,
  swapBubbles,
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

function makeWorld(rows: BubbleCell[][]): BubbleShooterWorld {
  const world = createWorld();
  world.grid = rows;
  world.phase = "ready";
  world.parity = 0;
  world.shooters = [
    {
      shooterX: W / 2 - 120,
      angle: 0,
      current: 1,
      next: 2,
      projectile: null,
      score: 0,
    },
    {
      shooterX: W / 2 + 120,
      angle: 0,
      current: 1,
      next: 2,
      projectile: null,
      score: 0,
    },
  ];
  world.shots = 0;
  world.effects = [];
  world.shake = 0;
  return world;
}

describe("bubble shooter setup", () => {
  test("swaps only the selected player's colors when that player can act", () => {
    const world = startWorld();
    world.shooters[0].current = 1;
    world.shooters[0].next = 2;
    world.shooters[1].current = 3;
    world.shooters[1].next = 4;

    expect(swapBubbles(world, 1)).toBe(true);
    expect(world.shooters[0]).toMatchObject({ current: 1, next: 2 });
    expect(world.shooters[1]).toMatchObject({ current: 4, next: 3 });

    world.shooters[1].projectile = {
      x: world.shooters[1].shooterX,
      y: SHOOTER_Y,
      color: world.shooters[1].current,
      vx: 0,
      vy: -1,
    };
    expect(swapBubbles(world, 1)).toBe(false);
    expect(world.shooters[1]).toMatchObject({ current: 4, next: 3 });
  });

  test("creates a five-row staggered board and two shooters with colors present on it", () => {
    useRandom(11);

    const world = createWorld();

    expect(world.phase).toBe("ready");
    expect(world.shots).toBe(0);
    expect(world.shooters).toHaveLength(2);
    expect(world.shooters[0].score).toBe(0);
    expect(world.shooters[1].score).toBe(0);
    expect(world.grid).toHaveLength(5);
    expect(world.grid[0]).toHaveLength(11);
    expect(world.grid[1]).toHaveLength(10);
    expect(world.grid[2]).toHaveLength(11);
    expect(
      world.grid.every((row) =>
        row.every((cell) => cell >= 1 && cell <= 6),
      ),
    ).toBe(true);
    for (const shooter of world.shooters) {
      expect(
        [shooter.current, shooter.next].every((color) =>
          world.grid.flat().includes(color),
        ),
      ).toBe(true);
    }
  });

  test("startWorld begins a fresh playable board for both shooters", () => {
    useRandom(12);

    const world = startWorld();

    expect(world.phase).toBe("playing");
    expect(world.shooters[0].projectile).toBeNull();
    expect(world.shooters[1].projectile).toBeNull();
    expect(world.shots).toBe(0);
    expect(world.shooters[0].score).toBe(0);
    expect(world.shooters[1].score).toBe(0);
  });
});

describe("aiming and shooting", () => {
  test("aim is clamped per shooter", () => {
    const world = startWorld();

    aimAt(world, 0, -500, SHOOTER_Y - 10);
    expect(world.shooters[0].angle).toBeCloseTo(-MAX_ANGLE, 5);

    aimAt(world, 1, W + 500, SHOOTER_Y - 10);
    expect(world.shooters[1].angle).toBeCloseTo(MAX_ANGLE, 5);
    expect(world.shooters[0].angle).toBeCloseTo(-MAX_ANGLE, 5);
  });

  test("aiming one shooter does not change the other", () => {
    const world = startWorld();

    aimAt(world, 1, W / 2 + 200, SHOOTER_Y - 100);

    expect(world.shooters[0].angle).toBe(0);
    expect(world.shooters[1].angle).not.toBe(0);
  });

  test("fire launches the current bubble for one shooter and ignores a second shot from that shooter", () => {
    const world = startWorld();
    aimAt(world, 1, W / 2 + 100, SHOOTER_Y - 200);
    expect(world.shooters[1].angle).not.toBeCloseTo(0, 5);

    expect(fire(world, 1)).toEqual([{ type: "shoot", shooter: 1 }]);
    expect(world.shooters[1].projectile).not.toBeNull();
    expect(world.shooters[1].projectile?.color).toBe(
      world.shooters[1].current,
    );
    expect(world.shooters[1].projectile?.vy).toBeLessThan(0);
    expect(world.shots).toBe(1);

    expect(fire(world, 1)).toEqual([]);
    expect(world.shots).toBe(1);
  });

  test("both shooters can have a projectile in flight at once", () => {
    const world = startWorld();

    expect(fire(world, 0)).toEqual([{ type: "shoot", shooter: 0 }]);
    expect(fire(world, 1)).toEqual([{ type: "shoot", shooter: 1 }]);
    expect(world.shooters[0].projectile).not.toBeNull();
    expect(world.shooters[1].projectile).not.toBeNull();
    expect(world.shots).toBe(2);
  });

  test("fire does nothing before the game starts", () => {
    const world = createWorld();

    expect(fire(world, 0)).toEqual([]);
    expect(fire(world, 1)).toEqual([]);
    expect(world.shots).toBe(0);
  });
});

describe("snapping", () => {
  test("snapTo places for one shooter and swaps only that shooter's next color", () => {
    const world = makeWorld([
      rowOf(0, [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
      rowOf(1),
      rowOf(2),
    ]);
    world.shooters[1].projectile = {
      x: cellX(0, 5, 0),
      y: cellY(0),
      color: 4,
      vx: 0,
      vy: -1,
    };

    const placed = snapTo(world, 1, cellX(0, 5, 0), cellY(0));

    expect(placed).toEqual({ r: 0, c: 5, color: 4 });
    expect(world.grid[0][5]).toBe(4);
    expect(world.shooters[1].projectile).toBeNull();
    expect(world.shooters[1].current).toBe(2);
    expect(world.shooters[1].next).not.toBe(2);
    expect(world.shooters[0].current).toBe(1);
    expect(world.shooters[0].next).toBe(2);
  });

  test("snapTo swaps one shooter's colors when the board has no supported empty cell", () => {
    const world = makeWorld(
      Array.from({ length: 22 }, (_, row) =>
        Array<BubbleCell>(rowLength(row, 0)).fill(1),
      ),
    );
    world.shooters[1].projectile = {
      x: W / 2,
      y: 100,
      color: 3,
      vx: 0,
      vy: -1,
    };

    expect(snapTo(world, 1, W / 2, 100)).toBeNull();
    expect(world.shooters[1].projectile).toBeNull();
    expect(world.shooters[1].current).toBe(2);
    expect(world.shooters[1].next).not.toBe(2);
    expect(world.shooters[0].current).toBe(1);
    expect(world.shooters[0].next).toBe(2);
  });
});

describe("matching and falling", () => {
  test("resolveMatch removes a group of three and credits only the shooter who landed", () => {
    const world = makeWorld([
      rowOf(0, [1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 2]),
      rowOf(1),
      rowOf(2),
    ]);

    const events = resolveMatch(world, 1, 0, 0);

    expect(world.shooters[1].score).toBe(30);
    expect(world.shooters[0].score).toBe(0);
    expect(
      events.some(
        (event) =>
          event.type === "pop" &&
          event.shooter === 1 &&
          event.count === 3,
      ),
    ).toBe(true);
    expect(world.grid[0][0]).toBe(0);
    expect(world.grid[0][1]).toBe(0);
    expect(world.grid[0][2]).toBe(0);
    expect(world.grid[0][10]).toBe(2);
  });

  test("resolveMatch ignores groups smaller than three for either shooter", () => {
    const world = makeWorld([
      rowOf(0, [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 2]),
      rowOf(1),
      rowOf(2),
    ]);

    const score = world.shooters[1].score;

    expect(resolveMatch(world, 1, 0, 0)).toEqual([]);
    expect(world.shooters[1].score).toBe(score);
    expect(world.shooters[0].score).toBe(0);
  });

  test("resolveMatch drops clusters and credits the shooter who landed", () => {
    const world = makeWorld([
      rowOf(0, [2, 2, 2, 0, 0, 0, 0, 0, 0, 0, 0]),
      rowOf(1),
      rowOf(2),
      rowOf(3, [1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0]),
      rowOf(4, [0, 0, 0, 0, 0, 1]),
    ]);

    const events = resolveMatch(world, 1, 3, 0);

    expect(world.shooters[1].score).toBe(50);
    expect(world.shooters[0].score).toBe(0);
    const drop = events.find((event) => event.type === "drop");
    expect(drop?.type).toBe("drop");
    if (drop?.type === "drop") {
      expect(drop.shooter).toBe(1);
      expect(drop.count).toBe(1);
      expect(drop.cells).toEqual([{ r: 4, c: 5, color: 1 }]);
    }
  });
});

describe("stepping", () => {
  test("step adds a row every eight total shots", () => {
    const world = startWorld();
    world.grid = [
      rowOf(0, [1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1]),
      rowOf(1, Array(10).fill(2)),
      rowOf(2, Array(11).fill(3)),
      rowOf(3, Array(10).fill(4)),
      rowOf(4, Array(11).fill(5)),
    ];
    world.phase = "playing";
    world.shots = 8;
    world.shooters[0].projectile = {
      x: W / 2,
      y: 20,
      color: 6,
      vx: 0,
      vy: -1,
    };

    const { events } = step(world, 1);

    expect(world.grid).toHaveLength(6);
    expect(world.parity).toBe(1);
    expect(events.some((event) => event.type === "row" && event.shooter === 0)).toBe(
      true,
    );
  });

  test("step adds only one row when both shooters land on the same milestone", () => {
    const world = startWorld();
    world.grid = [
      rowOf(0, [1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1]),
      rowOf(1, Array(10).fill(2)),
      rowOf(2, Array(11).fill(3)),
      rowOf(3, Array(10).fill(4)),
      rowOf(4, Array(11).fill(5)),
    ];
    world.phase = "playing";
    world.shots = 8;
    world.shooters[0].projectile = {
      x: W / 2,
      y: 20,
      color: 6,
      vx: 0,
      vy: -1,
    };
    world.shooters[1].projectile = {
      x: W / 2 + 40,
      y: 20,
      color: 5,
      vx: 0,
      vy: -1,
    };

    const { events } = step(world, 1);

    expect(events.filter((event) => event.type === "row")).toHaveLength(1);
    expect(world.lastRowShot).toBe(8);
  });

  test("step snaps a projectile for one shooter and clears it", () => {
    const world = makeWorld([rowOf(0), rowOf(1), rowOf(2)]);
    world.phase = "playing";
    world.shooters[0].projectile = {
      x: cellX(0, 3, 0),
      y: cellY(0) - 100,
      color: 2,
      vx: 0,
      vy: -1,
    };

    const { events } = step(world, 10);

    expect(world.shooters[0].projectile).toBeNull();
    expect(events.some((event) => event.type === "snap" && event.shooter === 0)).toBe(
      true,
    );
    expect(world.grid.some((row) => row.includes(2))).toBe(true);
    expect(world.shooters[1].projectile).toBeNull();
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
  test("finishGame returns both scores and a winner", () => {
    const world = startWorld();
    world.shooters[0].score = 120;
    world.shooters[1].score = 80;
    world.shooters[0].projectile = {
      x: W / 2,
      y: 100,
      color: 1,
      vx: 0,
      vy: -1,
    };

    const result = finishGame(world);

    expect(result).toEqual({
      scores: [120, 80],
      winner: 0,
      reason: "wall",
    });
    expect(world.phase).toBe("over");
    expect(world.shooters[0].projectile).toBeNull();
    expect(world.shooters[1].projectile).toBeNull();
  });

  test("finishGame declares a draw on equal scores", () => {
    const world = startWorld();
    world.shooters[0].score = 70;
    world.shooters[1].score = 70;

    expect(finishGame(world)).toEqual({
      scores: [70, 70],
      winner: "draw",
      reason: "wall",
    });
    expect(world.phase).toBe("over");
  });
});
