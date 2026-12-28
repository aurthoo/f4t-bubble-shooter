export const W = 480;
export const H = 640;

export const BUBBLE_R = 20;
export const COLS = 11;
export const ROW_HEIGHT = 34.6;
export const GRID_TOP = 8;
export const MARGIN_R = 40;
export const SHOOTER_Y = H - 56;
export const DEATH_Y = H - 96;
export const MAX_ANGLE = 1.22;
export const PROJECTILE_SPEED = 14;
export const ROWS_START = 5;
export const SHOTS_BEFORE_ROW = 8;
export const MAX_GRID_ROWS = 22;

export const BUBBLE_COLORS = [
  "#ff5d6c",
  "#ffc247",
  "#59d17e",
  "#4a90ff",
  "#b56cff",
  "#33d6d6",
] as const;

export type BubbleColorId = 1 | 2 | 3 | 4 | 5 | 6;
export type BubbleCell = BubbleColorId | 0;
export type GamePhase = "ready" | "playing" | "over";

export interface Projectile {
  x: number;
  y: number;
  color: BubbleColorId;
  vx: number;
  vy: number;
}

export interface PopEffect {
  x: number;
  y: number;
  color: BubbleColorId;
  life: number;
  fall?: boolean;
}

export interface PlacedCell {
  r: number;
  c: number;
  color: BubbleColorId;
}

export interface BubbleShooterWorld {
  phase: GamePhase;
  grid: BubbleCell[][];
  parity: number;
  angle: number;
  shooterX: number;
  current: BubbleColorId;
  next: BubbleColorId;
  projectile: Projectile | null;
  shots: number;
  score: number;
  best: number;
  effects: PopEffect[];
  shake: number;
}

export type BubbleShooterEvent =
  | { type: "shoot" }
  | { type: "snap"; cell: PlacedCell }
  | { type: "miss" }
  | { type: "pop"; cells: PlacedCell[]; count: number }
  | { type: "drop"; cells: PlacedCell[]; count: number }
  | { type: "row" }
  | { type: "over"; reason: "full" };

export interface GameResult {
  score: number;
  best: number;
  isRecord: boolean;
  medal: string;
}

export function bubbleColor(color: BubbleColorId): string {
  return BUBBLE_COLORS[color - 1];
}

export function rowLength(row: number, parity: number): number {
  return (row + parity) % 2 === 0 ? COLS : COLS - 1;
}

export function cellX(row: number, col: number, parity: number): number {
  const offset = (row + parity) % 2 === 0 ? 0 : BUBBLE_R;
  return MARGIN_R + col * 2 * BUBBLE_R + offset;
}

export function cellY(row: number): number {
  return GRID_TOP + BUBBLE_R + row * ROW_HEIGHT;
}

function inBounds(
  grid: BubbleCell[][],
  row: number,
  col: number,
  parity: number,
): boolean {
  return (
    row >= 0 &&
    row < grid.length &&
    col >= 0 &&
    col < rowLength(row, parity)
  );
}

function getCell(
  grid: BubbleCell[][],
  row: number,
  col: number,
  parity: number,
): BubbleCell {
  if (!inBounds(grid, row, col, parity)) return 0;
  return grid[row][col];
}

function setCell(
  grid: BubbleCell[][],
  row: number,
  col: number,
  value: BubbleCell,
  parity: number,
): void {
  while (grid.length <= row) {
    grid.push(new Array<BubbleCell>(rowLength(grid.length, parity)).fill(0));
  }
  if (col < 0 || col >= rowLength(row, parity)) return;
  grid[row][col] = value;
}

export function neighbors(
  row: number,
  col: number,
  parity: number,
): Array<[number, number]> {
  const result: Array<[number, number]> = [
    [row, col - 1],
    [row, col + 1],
  ];
  const currentOdd = (row + parity) % 2 === 1;

  for (const nextRow of [row - 1, row + 1]) {
    if (nextRow < 0) continue;
    const nextOdd = (nextRow + parity) % 2 === 1;
    const deltas =
      nextOdd === currentOdd ? [-1, 1] : currentOdd ? [0, 1] : [-1, 0];
    result.push([nextRow, col + deltas[0]], [nextRow, col + deltas[1]]);
  }

  return result;
}

function randomColor(): BubbleColorId {
  return (Math.floor(Math.random() * BUBBLE_COLORS.length) + 1) as BubbleColorId;
}

function pickColor(grid: BubbleCell[][]): BubbleColorId {
  const present = new Set<number>();
  for (const row of grid) {
    for (const cell of row) {
      if (cell !== 0) present.add(cell);
    }
  }

  if (present.size === 0) return randomColor();

  const colors = [...present];
  return colors[Math.floor(Math.random() * colors.length)] as BubbleColorId;
}

export function createWorld(best = 0): BubbleShooterWorld {
  const grid: BubbleCell[][] = [];
  for (let row = 0; row < ROWS_START; row++) {
    grid.push(Array.from({ length: rowLength(row, 0) }, () => randomColor()));
  }

  return {
    phase: "ready",
    grid,
    parity: 0,
    angle: 0,
    shooterX: W / 2,
    current: pickColor(grid),
    next: pickColor(grid),
    projectile: null,
    shots: 0,
    score: 0,
    best,
    effects: [],
    shake: 0,
  };
}

export function startWorld(best = 0): BubbleShooterWorld {
  const world = createWorld(best);
  world.phase = "playing";
  return world;
}

export function aimAt(world: BubbleShooterWorld, x: number, y: number): void {
  const dx = x - world.shooterX;
  const dy = Math.max(1, SHOOTER_Y - y);
  world.angle = Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, Math.atan2(dx, dy)));
}

export function nudgeAngle(world: BubbleShooterWorld, delta: number): void {
  world.angle = Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, world.angle + delta));
}

export function fire(world: BubbleShooterWorld): BubbleShooterEvent[] {
  if (world.phase !== "playing" || world.projectile) return [];

  world.projectile = {
    x: world.shooterX,
    y: SHOOTER_Y,
    color: world.current,
    vx: Math.sin(world.angle),
    vy: -Math.cos(world.angle),
  };
  world.shots += 1;

  return [{ type: "shoot" }];
}

export function snapTo(
  world: BubbleShooterWorld,
  x: number,
  y: number,
): PlacedCell | null {
  const color = world.projectile?.color ?? world.current;
  let best: PlacedCell | null = null;
  let bestDistance = Infinity;
  const maxRow = Math.min(world.grid.length + 1, MAX_GRID_ROWS);

  for (let row = 0; row < maxRow; row++) {
    for (let col = 0; col < rowLength(row, world.parity); col++) {
      if (getCell(world.grid, row, col, world.parity) !== 0) continue;

      if (row > 0) {
        const supported = neighbors(row, col, world.parity).some(
          ([nextRow, nextCol]) =>
            getCell(world.grid, nextRow, nextCol, world.parity) !== 0,
        );
        if (!supported) continue;
      }

      const dx = cellX(row, col, world.parity) - x;
      const dy = cellY(row) - y;
      const distance = dx * dx + dy * dy;

      if (distance < bestDistance) {
        bestDistance = distance;
        best = { r: row, c: col, color };
      }
    }
  }

  if (!best) {
    world.current = world.next;
    world.next = pickColor(world.grid);
    world.projectile = null;
    return null;
  }

  setCell(world.grid, best.r, best.c, best.color, world.parity);
  world.current = world.next;
  world.next = pickColor(world.grid);
  world.projectile = null;

  return best;
}

function sameGroup(
  grid: BubbleCell[][],
  startRow: number,
  startCol: number,
  parity: number,
  color: BubbleColorId,
): Array<[number, number]> {
  const seen = new Set<string>();
  const stack: Array<[number, number]> = [[startRow, startCol]];
  const result: Array<[number, number]> = [];
  seen.add(`${startRow},${startCol}`);

  while (stack.length > 0) {
    const [row, col] = stack.pop()!;
    result.push([row, col]);

    for (const [nextRow, nextCol] of neighbors(row, col, parity)) {
      if (nextRow < 0) continue;
      const key = `${nextRow},${nextCol}`;
      if (seen.has(key)) continue;
      if (getCell(grid, nextRow, nextCol, parity) !== color) continue;
      seen.add(key);
      stack.push([nextRow, nextCol]);
    }
  }

  return result;
}

function findFloaters(
  grid: BubbleCell[][],
  parity: number,
): Array<[number, number]> {
  const anchored = new Set<string>();
  const stack: Array<[number, number]> = [];

  for (let col = 0; col < rowLength(0, parity); col++) {
    if (getCell(grid, 0, col, parity) !== 0) {
      anchored.add(`0,${col}`);
      stack.push([0, col]);
    }
  }

  while (stack.length > 0) {
    const [row, col] = stack.pop()!;
    for (const [nextRow, nextCol] of neighbors(row, col, parity)) {
      if (nextRow < 0) continue;
      const key = `${nextRow},${nextCol}`;
      if (anchored.has(key)) continue;
      if (getCell(grid, nextRow, nextCol, parity) === 0) continue;
      anchored.add(key);
      stack.push([nextRow, nextCol]);
    }
  }

  const floaters: Array<[number, number]> = [];
  for (let row = 0; row < grid.length; row++) {
    for (let col = 0; col < rowLength(row, parity); col++) {
      if (
        getCell(grid, row, col, parity) !== 0 &&
        !anchored.has(`${row},${col}`)
      ) {
        floaters.push([row, col]);
      }
    }
  }

  return floaters;
}

function trimEmptyRows(world: BubbleShooterWorld): void {
  while (world.grid.length > 1 && world.grid[0].every((cell) => cell === 0)) {
    world.grid.shift();
    world.parity ^= 1;
  }

  while (world.grid.length > 1) {
    const last = world.grid[world.grid.length - 1];
    if (last.some((cell) => cell !== 0)) break;
    world.grid.pop();
  }
}

export function resolveMatch(
  world: BubbleShooterWorld,
  row: number,
  col: number,
): BubbleShooterEvent[] {
  const color = getCell(world.grid, row, col, world.parity);
  if (color === 0) return [];

  const group = sameGroup(world.grid, row, col, world.parity, color);
  if (group.length < 3) return [];

  const events: BubbleShooterEvent[] = [];
  const popCells = group.map(([r, c]) => ({ r, c, color }));

  for (const [r, c] of group) {
    setCell(world.grid, r, c, 0, world.parity);
    world.effects.push({
      x: cellX(r, c, world.parity),
      y: cellY(r),
      color,
      life: 1,
    });
  }

  world.score += group.length * 10;
  events.push({ type: "pop", cells: popCells, count: group.length });

  const floaters = findFloaters(world.grid, world.parity);
  if (floaters.length > 0) {
    const dropCells = floaters.map(([r, c]) => ({
      r,
      c,
      color: getCell(world.grid, r, c, world.parity) as BubbleColorId,
    }));

    for (const { r, c, color: dropColor } of dropCells) {
      setCell(world.grid, r, c, 0, world.parity);
      world.effects.push({
        x: cellX(r, c, world.parity),
        y: cellY(r),
        color: dropColor,
        life: 1,
        fall: true,
      });
    }

    world.score += floaters.length * 20;
    events.push({ type: "drop", cells: dropCells, count: floaters.length });
  }

  trimEmptyRows(world);

  return events;
}

export function addRow(world: BubbleShooterWorld): void {
  world.parity ^= 1;
  const row: BubbleCell[] = Array.from(
    { length: rowLength(0, world.parity) },
    () => randomColor(),
  );
  world.grid.unshift(row);
  world.shake = 6;
}

export function hasReachedDeath(world: BubbleShooterWorld): boolean {
  for (let row = world.grid.length - 1; row >= 0; row--) {
    if (world.grid[row].some((cell) => cell !== 0)) {
      return cellY(row) + BUBBLE_R >= DEATH_Y;
    }
  }
  return false;
}

export function medalFor(score: number, isRecord = false): string {
  if (isRecord) return "👑";
  if (score >= 600) return "🥇";
  return "🥉";
}

export function finishGame(world: BubbleShooterWorld): GameResult {
  world.phase = "over";
  world.projectile = null;

  const isRecord = world.score > world.best;
  if (isRecord) world.best = world.score;

  return {
    score: world.score,
    best: world.best,
    isRecord,
    medal: medalFor(world.score, isRecord),
  };
}

function updateEffects(world: BubbleShooterWorld, dt: number): void {
  for (let index = world.effects.length - 1; index >= 0; index--) {
    const effect = world.effects[index];
    effect.life -= 0.07 * dt;
    if (effect.fall) effect.y += 7 * dt;
    if (effect.life <= 0) world.effects.splice(index, 1);
  }

  if (world.shake > 0) {
    world.shake *= 0.88;
    if (world.shake < 0.5) world.shake = 0;
  }
}

function land(
  world: BubbleShooterWorld,
  events: BubbleShooterEvent[],
  x: number,
  y: number,
): { events: BubbleShooterEvent[]; result: GameResult | null } {
  const cell = snapTo(world, x, y);

  if (cell) {
    events.push({ type: "snap", cell });
    events.push(...resolveMatch(world, cell.r, cell.c));

    if (world.shots > 0 && world.shots % SHOTS_BEFORE_ROW === 0) {
      addRow(world);
      events.push({ type: "row" });
    }
  } else {
    events.push({ type: "miss" });
  }

  if (hasReachedDeath(world)) {
    const result = finishGame(world);
    events.push({ type: "over", reason: "full" });
    return { events, result };
  }

  return { events, result: null };
}

export function step(
  world: BubbleShooterWorld,
  dt: number,
): { events: BubbleShooterEvent[]; result: GameResult | null } {
  const events: BubbleShooterEvent[] = [];
  updateEffects(world, dt);

  if (world.phase !== "playing" || !world.projectile) {
    return { events, result: null };
  }

  const distance = PROJECTILE_SPEED * dt;
  const subdivisions = Math.max(1, Math.ceil(distance / 4));
  const stepSize = distance / subdivisions;

  for (let index = 0; index < subdivisions; index++) {
    const projectile = world.projectile;
    if (!projectile) break;

    projectile.x += projectile.vx * stepSize;
    projectile.y += projectile.vy * stepSize;

    if (projectile.x < BUBBLE_R) {
      projectile.x = BUBBLE_R;
      projectile.vx = Math.abs(projectile.vx);
    }
    if (projectile.x > W - BUBBLE_R) {
      projectile.x = W - BUBBLE_R;
      projectile.vx = -Math.abs(projectile.vx);
    }

    if (projectile.y - BUBBLE_R <= GRID_TOP) {
      projectile.y = GRID_TOP + BUBBLE_R;
      return land(world, events, projectile.x, projectile.y);
    }

    let hit = false;
    for (let row = 0; row < world.grid.length; row++) {
      for (let col = 0; col < rowLength(row, world.parity); col++) {
        if (world.grid[row][col] === 0) continue;

        const dx = cellX(row, col, world.parity) - projectile.x;
        const dy = cellY(row) - projectile.y;
        if (dx * dx + dy * dy < (2 * BUBBLE_R - 3) ** 2) {
          hit = true;
          break;
        }
      }
      if (hit) break;
    }

    if (hit) return land(world, events, projectile.x, projectile.y);
  }

  return { events, result: null };
}