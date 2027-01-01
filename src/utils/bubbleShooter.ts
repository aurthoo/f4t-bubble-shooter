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
export type ShooterIndex = 0 | 1;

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

export interface ShooterState {
  shooterX: number;
  angle: number;
  current: BubbleColorId;
  next: BubbleColorId;
  projectile: Projectile | null;
  score: number;
}

export interface BubbleShooterWorld {
  phase: GamePhase;
  grid: BubbleCell[][];
  parity: number;
  shooters: [ShooterState, ShooterState];
  shots: number;
  lastRowShot: number;
  effects: PopEffect[];
  shake: number;
}

export interface MultiplayerResult {
  scores: [number, number];
  winner: 0 | 1 | "draw";
  reason: "wall";
}

export type BubbleShooterEvent =
  | { type: "shoot"; shooter: ShooterIndex }
  | { type: "snap"; shooter: ShooterIndex; cell: PlacedCell }
  | { type: "miss"; shooter: ShooterIndex }
  | { type: "pop"; shooter: ShooterIndex; cells: PlacedCell[]; count: number }
  | { type: "drop"; shooter: ShooterIndex; cells: PlacedCell[]; count: number }
  | { type: "row"; shooter: ShooterIndex }
  | { type: "over"; shooter: ShooterIndex; reason: "full" };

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

export function createWorld(): BubbleShooterWorld {
  const grid: BubbleCell[][] = [];
  for (let row = 0; row < ROWS_START; row++) {
    grid.push(Array.from({ length: rowLength(row, 0) }, () => randomColor()));
  }

  return {
    phase: "ready",
    grid,
    parity: 0,
    shooters: [
      {
        shooterX: W / 2 - 120,
        angle: 0,
        current: pickColor(grid),
        next: pickColor(grid),
        projectile: null,
        score: 0,
      },
      {
        shooterX: W / 2 + 120,
        angle: 0,
        current: pickColor(grid),
        next: pickColor(grid),
        projectile: null,
        score: 0,
      },
    ],
    shots: 0,
    lastRowShot: 0,
    effects: [],
    shake: 0,
  };
}

export function startWorld(): BubbleShooterWorld {
  const world = createWorld();
  world.phase = "playing";
  return world;
}

export function aimAt(
  world: BubbleShooterWorld,
  shooter: ShooterIndex,
  x: number,
  y: number,
): void {
  const state = world.shooters[shooter];
  const dx = x - state.shooterX;
  const dy = Math.max(1, SHOOTER_Y - y);
  state.angle = Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, Math.atan2(dx, dy)));
}

export function nudgeAngle(
  world: BubbleShooterWorld,
  shooter: ShooterIndex,
  delta: number,
): void {
  const state = world.shooters[shooter];
  state.angle = Math.max(
    -MAX_ANGLE,
    Math.min(MAX_ANGLE, state.angle + delta),
  );
}

export function fire(
  world: BubbleShooterWorld,
  shooter: ShooterIndex,
): BubbleShooterEvent[] {
  const state = world.shooters[shooter];
  if (world.phase !== "playing" || state.projectile) return [];

  state.projectile = {
    x: state.shooterX,
    y: SHOOTER_Y,
    color: state.current,
    vx: Math.sin(state.angle),
    vy: -Math.cos(state.angle),
  };
  world.shots += 1;

  return [{ type: "shoot", shooter }];
}

export function swapBubbles(
  world: BubbleShooterWorld,
  shooter: ShooterIndex,
): boolean {
  const state = world.shooters[shooter];
  if (world.phase !== "playing" || state.projectile) return false;
  [state.current, state.next] = [state.next, state.current];
  return true;
}

export function snapTo(
  world: BubbleShooterWorld,
  shooter: ShooterIndex,
  x: number,
  y: number,
): PlacedCell | null {
  const state = world.shooters[shooter];
  const color = state.projectile?.color ?? state.current;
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
    state.current = state.next;
    state.next = pickColor(world.grid);
    state.projectile = null;
    return null;
  }

  setCell(world.grid, best.r, best.c, best.color, world.parity);
  state.current = state.next;
  state.next = pickColor(world.grid);
  state.projectile = null;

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
  shooter: ShooterIndex,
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

  world.shooters[shooter].score += group.length * 10;
  events.push({ type: "pop", shooter, cells: popCells, count: group.length });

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

    world.shooters[shooter].score += floaters.length * 20;
    events.push({ type: "drop", shooter, cells: dropCells, count: floaters.length });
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

export function finishGame(world: BubbleShooterWorld): MultiplayerResult {
  world.phase = "over";
  world.shooters[0].projectile = null;
  world.shooters[1].projectile = null;

  const scores: [number, number] = [
    world.shooters[0].score,
    world.shooters[1].score,
  ];
  const winner: 0 | 1 | "draw" =
    scores[0] > scores[1] ? 0 : scores[1] > scores[0] ? 1 : "draw";

  return { scores, winner, reason: "wall" };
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
  shooter: ShooterIndex,
  events: BubbleShooterEvent[],
  x: number,
  y: number,
): MultiplayerResult | null {
  const cell = snapTo(world, shooter, x, y);

  if (cell) {
    events.push({ type: "snap", shooter, cell });
    events.push(...resolveMatch(world, shooter, cell.r, cell.c));

    if (world.shots - world.lastRowShot >= SHOTS_BEFORE_ROW) {
      world.lastRowShot = world.shots;
      addRow(world);
      events.push({ type: "row", shooter });
    }
  } else {
    events.push({ type: "miss", shooter });
  }

  if (hasReachedDeath(world)) {
    const result = finishGame(world);
    events.push({ type: "over", shooter, reason: "full" });
    return result;
  }

  return null;
}

export function step(
  world: BubbleShooterWorld,
  dt: number,
): { events: BubbleShooterEvent[]; result: MultiplayerResult | null } {
  const events: BubbleShooterEvent[] = [];
  updateEffects(world, dt);

  if (world.phase !== "playing") {
    return { events, result: null };
  }

  for (const shooter of [0, 1] as const) {
    const state = world.shooters[shooter];
    if (!state.projectile) continue;

    const distance = PROJECTILE_SPEED * dt;
    const subdivisions = Math.max(1, Math.ceil(distance / 4));
    const stepSize = distance / subdivisions;

    for (let index = 0; index < subdivisions; index++) {
      const projectile = world.shooters[shooter].projectile;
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
        const result = land(world, shooter, events, projectile.x, projectile.y);
        if (result) return { events, result };
        break;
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

      if (hit) {
        const result = land(world, shooter, events, projectile.x, projectile.y);
        if (result) return { events, result };
        break;
      }
    }
  }

  return { events, result: null };
}
