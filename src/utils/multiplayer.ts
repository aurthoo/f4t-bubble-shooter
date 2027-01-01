import {
  MAX_ANGLE,
  MAX_GRID_ROWS,
  fire,
  rowLength,
  swapBubbles,
  type BubbleCell,
  type BubbleColorId,
  type BubbleShooterWorld,
  type GamePhase,
  type MultiplayerResult,
  type ShooterState,
} from "./bubbleShooter";

export const MULTIPLAYER_PROTOCOL_VERSION = 1;

export type Seat = 1 | 2;
export type ShooterIndex = 0 | 1;

export interface SeatPlayer {
  id: string;
  seat: Seat;
  ready: boolean;
}

export interface SerializedProjectile {
  x: number;
  y: number;
  color: BubbleColorId;
  vx: number;
  vy: number;
}

export interface SerializedShooter {
  shooterX: number;
  angle: number;
  current: BubbleColorId;
  next: BubbleColorId;
  projectile: SerializedProjectile | null;
  score: number;
}

export interface SerializedEffect {
  x: number;
  y: number;
  color: BubbleColorId;
  life: number;
  fall?: boolean;
}

export interface SerializedWorld {
  phase?: GamePhase;
  grid: BubbleCell[][];
  parity: number;
  shooters: [SerializedShooter, SerializedShooter];
  shots: number;
  lastRowShot: number;
  effects: SerializedEffect[];
  shake: number;
}

export interface LobbyState {
  v: number;
  kind: "LOBBY";
  epoch: 0;
  revision: number;
  players: [SeatPlayer | null, SeatPlayer | null];
}

export interface LiveState {
  v: number;
  kind: "STATE";
  epoch: number;
  revision: number;
  phase: "playing" | "paused" | "over";
  players: [SeatPlayer | null, SeatPlayer | null];
  scores: [number, number];
  world: SerializedWorld;
  result?: MultiplayerResult;
  pausedReason?: string;
}

export type SessionState = LobbyState | LiveState;

export function sessionUiSignature(session: SessionState | null): string {
  if (!session) return "";
  const players = session.players
    .map((player) =>
      player ? `${player.id}:${player.seat}:${player.ready ? "1" : "0"}` : "-",
    )
    .join("|");
  if (session.kind === "LOBBY") return `lobby|${players}`;
  const result = session.result
    ? `result:${session.result.winner}:${session.result.scores[0]}:${session.result.scores[1]}:${session.result.reason}`
    : "result:";
  return [
    "state",
    session.epoch,
    session.phase,
    session.pausedReason ?? "",
    result,
    players,
  ].join("|");
}

export interface HelloMessage {
  v: number;
  kind: "HELLO";
}

export interface JoinMessage {
  v: number;
  kind: "JOIN";
  seat: 2;
}

export interface FireMessage {
  v: number;
  kind: "FIRE";
  epoch: number;
  shooter: ShooterIndex;
  angle: number;
}

export interface SwapMessage {
  v: number;
  kind: "SWAP";
  epoch: number;
  shooter: ShooterIndex;
}

export interface ReadyMessage {
  v: number;
  kind: "READY";
  epoch: number;
  ready: boolean;
}

export type ClientMessage =
  | HelloMessage
  | JoinMessage
  | FireMessage
  | SwapMessage
  | ReadyMessage;

export interface ClientSession {
  state: SessionState | null;
  lastRevisions: Map<number, number>;
}

export interface Free4TalkParticipant {
  id: string;
  role: "OWNER" | "GUEST";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isColor(value: unknown): value is BubbleColorId {
  return (
    value === 1 ||
    value === 2 ||
    value === 3 ||
    value === 4 ||
    value === 5 ||
    value === 6
  );
}

function isCell(value: unknown): value is BubbleCell {
  return value === 0 || isColor(value);
}

function isSeatPlayer(value: unknown): value is SeatPlayer {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    value.id.length > 0 &&
    (value.seat === 1 || value.seat === 2) &&
    typeof value.ready === "boolean"
  );
}

function isPlayers(
  value: unknown,
): value is [SeatPlayer | null, SeatPlayer | null] {
  if (!Array.isArray(value) || value.length !== 2) return false;
  return value.every((player) => player === null || isSeatPlayer(player));
}

function parseSerializedProjectile(
  value: unknown,
): SerializedProjectile | null {
  if (!isRecord(value)) return null;

  const { x, y, color, vx, vy } = value;
  if (typeof x !== "number" || !Number.isFinite(x)) return null;
  if (typeof y !== "number" || !Number.isFinite(y)) return null;
  if (typeof vx !== "number" || !Number.isFinite(vx)) return null;
  if (typeof vy !== "number" || !Number.isFinite(vy)) return null;
  if (!isColor(color)) return null;

  return { x, y, color, vx, vy };
}

function parseSerializedShooter(
  value: unknown,
): SerializedShooter | null {
  if (!isRecord(value)) return null;

  const { shooterX, angle, current, next, projectile, score } = value;
  if (typeof shooterX !== "number" || !Number.isFinite(shooterX)) return null;
  if (
    typeof angle !== "number" ||
    !Number.isFinite(angle) ||
    Math.abs(angle) > MAX_ANGLE
  ) {
    return null;
  }
  if (typeof score !== "number" || !Number.isFinite(score) || score < 0) {
    return null;
  }
  if (!isColor(current) || !isColor(next)) return null;

  let parsedProjectile: SerializedProjectile | null = null;
  if (projectile !== null && projectile !== undefined) {
    parsedProjectile = parseSerializedProjectile(projectile);
    if (!parsedProjectile) return null;
  }

  return { shooterX, angle, current, next, projectile: parsedProjectile, score };
}

function parseSerializedEffect(value: unknown): SerializedEffect | null {
  if (!isRecord(value)) return null;

  const { x, y, color, life, fall } = value;
  if (typeof x !== "number" || !Number.isFinite(x)) return null;
  if (typeof y !== "number" || !Number.isFinite(y)) return null;
  if (typeof life !== "number" || !Number.isFinite(life) || life < 0) {
    return null;
  }
  if (!isColor(color)) return null;
  if (fall !== undefined && typeof fall !== "boolean") return null;

  return fall === undefined
    ? { x, y, color, life }
    : { x, y, color, life, fall };
}

function parseSerializedWorld(value: unknown): SerializedWorld | null {
  if (!isRecord(value)) return null;

  const { grid, parity, shooters, shots, lastRowShot, effects, shake, phase } =
    value;

  if (!Array.isArray(grid) || grid.length < 1 || grid.length > MAX_GRID_ROWS) {
    return null;
  }
  if (parity !== 0 && parity !== 1) return null;

  const parsedGrid: BubbleCell[][] = [];
  for (let row = 0; row < grid.length; row++) {
    const cells = grid[row];
    if (!Array.isArray(cells) || cells.length !== rowLength(row, parity)) {
      return null;
    }
    const parsedRow: BubbleCell[] = [];
    for (const cell of cells) {
      if (!isCell(cell)) return null;
      parsedRow.push(cell);
    }
    parsedGrid.push(parsedRow);
  }

  if (!Array.isArray(shooters) || shooters.length !== 2) return null;
  const parsedShooters: SerializedShooter[] = [];
  for (const shooter of shooters) {
    const parsed = parseSerializedShooter(shooter);
    if (!parsed) return null;
    parsedShooters.push(parsed);
  }

  if (typeof shots !== "number" || !Number.isFinite(shots) || shots < 0) {
    return null;
  }
  if (
    typeof lastRowShot !== "number" ||
    !Number.isFinite(lastRowShot) ||
    lastRowShot < 0
  ) {
    return null;
  }
  if (typeof shake !== "number" || !Number.isFinite(shake) || shake < 0) {
    return null;
  }

  const parsedEffects: SerializedEffect[] = [];
  if (!Array.isArray(effects)) return null;
  for (const effect of effects) {
    const parsed = parseSerializedEffect(effect);
    if (!parsed) return null;
    parsedEffects.push(parsed);
  }

  if (
    phase !== undefined &&
    phase !== "ready" &&
    phase !== "playing" &&
    phase !== "over"
  ) {
    return null;
  }

  return {
    phase: phase as GamePhase | undefined,
    grid: parsedGrid,
    parity,
    shooters: [parsedShooters[0], parsedShooters[1]],
    shots,
    lastRowShot,
    effects: parsedEffects,
    shake,
  };
}

export function serializeWorld(world: BubbleShooterWorld): SerializedWorld {
  return {
    phase: world.phase,
    grid: world.grid.map((row) => [...row]),
    parity: world.parity,
    shooters: [
      serializeShooter(world.shooters[0]),
      serializeShooter(world.shooters[1]),
    ],
    shots: world.shots,
    lastRowShot: world.lastRowShot,
    effects: world.effects.map((effect) => ({ ...effect })),
    shake: world.shake,
  };
}

function serializeShooter(shooter: ShooterState): SerializedShooter {
  return {
    shooterX: shooter.shooterX,
    angle: shooter.angle,
    current: shooter.current,
    next: shooter.next,
    projectile: shooter.projectile ? { ...shooter.projectile } : null,
    score: shooter.score,
  };
}

export function deserializeWorld(
  data: unknown,
): BubbleShooterWorld | null {
  const serialized = parseSerializedWorld(data);
  if (!serialized) return null;

  return {
    phase: serialized.phase ?? "playing",
    grid: serialized.grid.map((row) => [...row]),
    parity: serialized.parity,
    shooters: [
      {
        ...serialized.shooters[0],
        projectile: serialized.shooters[0].projectile
          ? { ...serialized.shooters[0].projectile }
          : null,
      },
      {
        ...serialized.shooters[1],
        projectile: serialized.shooters[1].projectile
          ? { ...serialized.shooters[1].projectile }
          : null,
      },
    ],
    shots: serialized.shots,
    lastRowShot: serialized.lastRowShot,
    effects: serialized.effects.map((effect) => ({ ...effect })),
    shake: serialized.shake,
  };
}

function isMultiplayerResult(
  value: unknown,
): value is MultiplayerResult {
  if (!isRecord(value)) return false;
  if (
    !Array.isArray(value.scores) ||
    value.scores.length !== 2 ||
    !value.scores.every((score) => typeof score === "number" && Number.isFinite(score))
  ) {
    return false;
  }
  if (value.winner !== 0 && value.winner !== 1 && value.winner !== "draw") {
    return false;
  }
  return value.reason === "wall";
}

function isLobbyState(value: unknown): value is LobbyState {
  if (!isRecord(value)) return false;

  return (
    value.v === MULTIPLAYER_PROTOCOL_VERSION &&
    value.kind === "LOBBY" &&
    value.epoch === 0 &&
    typeof value.revision === "number" &&
    Number.isInteger(value.revision) &&
    value.revision >= 0 &&
    isPlayers(value.players)
  );
}

function isLiveState(value: unknown): value is LiveState {
  if (!isRecord(value)) return false;

  if (
    value.v !== MULTIPLAYER_PROTOCOL_VERSION ||
    value.kind !== "STATE"
  ) {
    return false;
  }
  if (
    typeof value.epoch !== "number" ||
    !Number.isInteger(value.epoch) ||
    value.epoch <= 0
  ) {
    return false;
  }
  if (
    typeof value.revision !== "number" ||
    !Number.isInteger(value.revision) ||
    value.revision < 0
  ) {
    return false;
  }
  if (
    value.phase !== "playing" &&
    value.phase !== "paused" &&
    value.phase !== "over"
  ) {
    return false;
  }
  if (!isPlayers(value.players)) return false;
  if (
    !Array.isArray(value.scores) ||
    value.scores.length !== 2 ||
    !value.scores.every(
      (score) => typeof score === "number" && Number.isFinite(score),
    )
  ) {
    return false;
  }
  if (deserializeWorld(value.world) === null) return false;
  if (
    "result" in value &&
    value.result !== undefined &&
    !isMultiplayerResult(value.result)
  ) {
    return false;
  }
  if (
    "pausedReason" in value &&
    value.pausedReason !== undefined &&
    typeof value.pausedReason !== "string"
  ) {
    return false;
  }

  return true;
}

export function applyClientState(
  current: ClientSession,
  incoming: SessionState,
): { session: ClientSession; changed: boolean } {
  if (!isLobbyState(incoming) && !isLiveState(incoming)) {
    return { session: current, changed: false };
  }

  if (incoming.kind === "LOBBY") {
    const last = current.lastRevisions.get(0) ?? -1;
    if (incoming.revision <= last) {
      return { session: current, changed: false };
    }
    return {
      session: {
        state: incoming,
        lastRevisions: new Map([[0, incoming.revision]]),
      },
      changed: true,
    };
  }

  if (incoming.epoch === 0) {
    return { session: current, changed: false };
  }

  const currentEpoch =
    current.state?.kind === "STATE" ? current.state.epoch : 0;

  if (incoming.epoch < currentEpoch) {
    return { session: current, changed: false };
  }

  if (incoming.epoch > currentEpoch || current.state?.kind !== "STATE") {
    return {
      session: {
        state: incoming,
        lastRevisions: new Map([[incoming.epoch, incoming.revision]]),
      },
      changed: true,
    };
  }

  const last = current.lastRevisions.get(incoming.epoch) ?? -1;
  if (incoming.revision <= last) {
    return { session: current, changed: false };
  }

  const lastRevisions = new Map(current.lastRevisions);
  lastRevisions.set(incoming.epoch, incoming.revision);

  return {
    session: { state: incoming, lastRevisions },
    changed: true,
  };
}

export function mySeatFromState(
  state: SessionState | null,
  meId: string,
): Seat | null {
  if (!state) return null;

  const player = state.players.find((candidate) => candidate?.id === meId);
  return player?.seat ?? null;
}

export function resolveHostRole(
  remoteRoster: ReadonlyArray<Free4TalkParticipant>,
  me: Free4TalkParticipant,
): "owner" | "guest" | "host-lost" {
  if (me.role === "OWNER") return "owner";

  if (
    remoteRoster.some(
      (participant) =>
        participant.role === "OWNER" && participant.id !== me.id,
    )
  ) {
    return "guest";
  }

  return "host-lost";
}

export type OwnerPhase = "lobby" | "playing" | "paused" | "over" | "host-lost";
export type PauseReason = "host" | "player-left";

export interface OwnerSession {
  ownerId: string;
  phase: OwnerPhase;
  epoch: number;
  revision: number;
  players: [SeatPlayer | null, SeatPlayer | null];
  world: BubbleShooterWorld | null;
  result?: MultiplayerResult;
  pausedReason?: PauseReason;
}

function clonePlayers(
  players: [SeatPlayer | null, SeatPlayer | null],
): [SeatPlayer | null, SeatPlayer | null] {
  return [
    players[0] ? { ...players[0] } : null,
    players[1] ? { ...players[1] } : null,
  ];
}

export function createOwnerSession(ownerId: string): OwnerSession {
  return {
    ownerId,
    phase: "lobby",
    epoch: 0,
    revision: 0,
    players: [{ id: ownerId, seat: 1, ready: false }, null],
    world: null,
  };
}

export function canStart(session: OwnerSession): boolean {
  return (
    session.phase === "lobby" &&
    session.epoch === 0 &&
    session.players[0]?.seat === 1 &&
    session.players[0]?.ready === true &&
    session.players[1]?.seat === 2 &&
    session.players[1]?.ready === true
  );
}

export function reduceOwnerMessage(
  session: OwnerSession,
  from: string,
  message: ClientMessage,
  roster: ReadonlyArray<Free4TalkParticipant>,
): { session: OwnerSession; reply?: SessionState } {
  switch (message.kind) {
    case "HELLO":
      return { session, reply: serializeOwnerState(session) };

    case "JOIN": {
      if (message.seat !== 2) return { session, reply: undefined };
      if (session.phase !== "lobby" || session.epoch !== 0) {
        return { session, reply: undefined };
      }
      if (from === session.ownerId) return { session, reply: undefined };

      const sender = roster.find((participant) => participant.id === from);
      if (!sender || sender.role !== "GUEST") {
        return { session, reply: undefined };
      }
      if (
        session.players[0]?.id === from ||
        session.players[1]?.id === from
      ) {
        return { session, reply: undefined };
      }
      if (session.players[1] !== null) return { session, reply: undefined };

      const next: OwnerSession = {
        ...session,
        revision: session.revision + 1,
        players: [
          clonePlayers(session.players)[0],
          { id: from, seat: 2, ready: false },
        ],
      };
      return { session: next, reply: serializeOwnerState(next) };
    }

    case "READY": {
      if (session.phase !== "lobby" || session.epoch !== 0 || message.epoch !== 0) {
        return { session, reply: undefined };
      }

      let seat: -1 | 0 | 1 = -1;
      if (session.players[0]?.id === from) seat = 0;
      else if (session.players[1]?.id === from) seat = 1;

      if (seat === -1) return { session, reply: undefined };

      const players = clonePlayers(session.players);
      const player = players[seat];
      if (!player) return { session, reply: undefined };

      player.ready = message.ready;
      const next: OwnerSession = {
        ...session,
        revision: session.revision + 1,
        players,
      };
      return { session: next, reply: serializeOwnerState(next) };
    }

    case "FIRE": {
      if (
        session.phase !== "playing" ||
        session.epoch !== message.epoch ||
        !session.world
      ) {
        return { session, reply: undefined };
      }

      const player = session.players[message.shooter];
      if (!player || player.id !== from) {
        return { session, reply: undefined };
      }
      if (session.world.shooters[message.shooter].projectile) {
        return { session, reply: undefined };
      }
      if (
        typeof message.angle !== "number" ||
        !Number.isFinite(message.angle) ||
        Math.abs(message.angle) > MAX_ANGLE
      ) {
        return { session, reply: undefined };
      }

      const world = session.world;
      world.shooters[message.shooter].angle = message.angle;
      const events = fire(world, message.shooter);
      if (events.length === 0) return { session, reply: undefined };

      const next: OwnerSession = {
        ...session,
        revision: session.revision + 1,
      };
      return { session: next, reply: serializeOwnerState(next) };
    }

    case "SWAP": {
      if (
        session.phase !== "playing" ||
        session.epoch !== message.epoch ||
        !session.world
      ) {
        return { session, reply: undefined };
      }

      const player = session.players[message.shooter];
      if (!player || player.id !== from) return { session, reply: undefined };
      if (!swapBubbles(session.world, message.shooter)) {
        return { session, reply: undefined };
      }

      const next: OwnerSession = {
        ...session,
        revision: session.revision + 1,
      };
      return { session: next, reply: serializeOwnerState(next) };
    }
  }
}

export function startRound(
  session: OwnerSession,
  worldFactory: () => BubbleShooterWorld,
): OwnerSession {
  if (!canStart(session)) return session;

  return {
    ...session,
    phase: "playing",
    epoch: session.epoch + 1,
    revision: session.revision + 1,
    world: worldFactory(),
    result: undefined,
    pausedReason: undefined,
  };
}

export function pause(
  session: OwnerSession,
  reason: PauseReason,
): OwnerSession {
  if (session.phase !== "playing") return session;

  return {
    ...session,
    phase: "paused",
    pausedReason: reason,
    revision: session.revision + 1,
  };
}

export function resume(
  session: OwnerSession,
  canResume: boolean,
): OwnerSession {
  if (!canResume || session.phase !== "paused") return session;
  if (!session.players[0] || !session.players[1]) return session;

  return {
    ...session,
    phase: "playing",
    pausedReason: undefined,
    revision: session.revision + 1,
  };
}

export function endRound(session: OwnerSession): OwnerSession {
  return {
    ...session,
    phase: "lobby",
    epoch: 0,
    revision: session.revision + 1,
    players: [{ id: session.ownerId, seat: 1, ready: false }, null],
    world: null,
    result: undefined,
    pausedReason: undefined,
  };
}

export function finishRound(
  session: OwnerSession,
  result: MultiplayerResult,
): OwnerSession {
  if (session.phase !== "playing" || !session.world) return session;

  return {
    ...session,
    phase: "over",
    result,
    pausedReason: undefined,
    revision: session.revision + 1,
  };
}

export function rematch(
  session: OwnerSession,
  worldFactory: () => BubbleShooterWorld,
): OwnerSession {
  if (session.phase !== "over" || !session.players[0] || !session.players[1]) {
    return session;
  }

  return {
    ...session,
    phase: "playing",
    epoch: session.epoch + 1,
    revision: session.revision + 1,
    world: worldFactory(),
    result: undefined,
    pausedReason: undefined,
  };
}

export function serializeOwnerState(session: OwnerSession): SessionState {
  if (session.phase === "lobby" || session.phase === "host-lost") {
    return {
      v: MULTIPLAYER_PROTOCOL_VERSION,
      kind: "LOBBY",
      epoch: 0,
      revision: session.revision,
      players: clonePlayers(session.players),
    };
  }

  if (!session.world) {
    return {
      v: MULTIPLAYER_PROTOCOL_VERSION,
      kind: "LOBBY",
      epoch: 0,
      revision: session.revision,
      players: clonePlayers(session.players),
    };
  }

  const state: LiveState = {
    v: MULTIPLAYER_PROTOCOL_VERSION,
    kind: "STATE",
    epoch: session.epoch,
    revision: session.revision,
    phase: session.phase,
    players: clonePlayers(session.players),
    scores: [
      session.world.shooters[0].score,
      session.world.shooters[1].score,
    ],
    world: serializeWorld(session.world),
  };

  if (session.result) state.result = session.result;
  if (session.pausedReason) state.pausedReason = session.pausedReason;

  return state;
}
