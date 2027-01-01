import { describe, expect, test } from "vitest";
import { aimAngleFromPoint } from "../src/utils/aim";
import {
  MAX_ANGLE,
  startWorld,
  type BubbleShooterWorld,
} from "../src/utils/bubbleShooter";
import {
  pushWorldSnapshot,
  sampleWorldSnapshots,
  type WorldSnapshot,
} from "../src/utils/worldInterpolation";
import { shortId, startReason } from "../src/utils/lobby";
import {
  MULTIPLAYER_PROTOCOL_VERSION,
  applyClientState,
  canStart,
  createOwnerSession,
  deserializeWorld,
  endRound,
  finishRound,
  mySeatFromState,
  pause,
  reduceOwnerMessage,
  rematch,
  resolveHostRole,
  resume,
  serializeOwnerState,
  serializeWorld,
  startRound,
  type ClientSession,
  type Free4TalkParticipant,
  type LiveState,
  type LobbyState,
  type MultiplayerResult,
  type OwnerSession,
  type SeatPlayer,
} from "../src/utils/multiplayer";

function seat(id: string, seat: 1 | 2, ready = true): SeatPlayer {
  return { id, seat, ready };
}

const guestRoster: Free4TalkParticipant[] = [{ id: "guest", role: "GUEST" }];

function makeWorld(): BubbleShooterWorld {
  const world = startWorld();
  world.shooters[0].score = 30;
  world.shooters[1].score = 45;
  world.shooters[0].projectile = {
    x: 100,
    y: 200,
    color: 2,
    vx: 1,
    vy: -1,
  };
  world.effects = [{ x: 10, y: 20, color: 3, life: 0.5 }];
  world.shots = 7;
  world.lastRowShot = 0;
  return world;
}

describe("guest world interpolation", () => {
  test("interpolates projectile positions between compatible snapshots", () => {
    const buffer: WorldSnapshot[] = [];
    const first = makeWorld();
    first.shooters[0].projectile!.x = 100;
    first.shooters[0].projectile!.y = 200;
    const second = structuredClone(first);
    second.shooters[0].projectile!.x = 200;
    second.shooters[0].projectile!.y = 300;

    pushWorldSnapshot(buffer, first, 0);
    pushWorldSnapshot(buffer, second, 100);

    const sampled = sampleWorldSnapshots(buffer, 102);
    expect(sampled?.shooters[0].projectile).toMatchObject({ x: 170, y: 270 });
  });

  test("keeps the rendered guest projectile within two frames of the latest snapshot", () => {
    const buffer: WorldSnapshot[] = [];
    const base = makeWorld();
    for (let index = 0; index < 8; index += 1) {
      const world = structuredClone(base);
      world.shooters[0].projectile!.y = 300 - index * 16;
      pushWorldSnapshot(buffer, world, 100 + index * 16);
    }

    const latestY = buffer.at(-1)!.world.shooters[0].projectile!.y;
    const renderedY = sampleWorldSnapshots(buffer, 212)!.shooters[0]
      .projectile!.y;

    expect(Math.abs(latestY - renderedY)).toBeLessThanOrEqual(32);
  });

  test("uses the newest snapshot atomically when the grid changes", () => {
    const buffer: WorldSnapshot[] = [];
    const first = makeWorld();
    first.shooters[0].projectile!.x = 100;
    const second = structuredClone(first);
    second.shooters[0].projectile!.x = 200;
    second.grid[0][0] = second.grid[0][0] === 1 ? 2 : 1;

    pushWorldSnapshot(buffer, first, 0);
    pushWorldSnapshot(buffer, second, 100);

    expect(sampleWorldSnapshots(buffer, 150)).toEqual(second);
  });

  test("returns the newest world when a pair is not available", () => {
    const buffer: WorldSnapshot[] = [];
    const newest = makeWorld();
    pushWorldSnapshot(buffer, newest, 100);

    expect(sampleWorldSnapshots(buffer, 300)).toEqual(newest);
  });

  test("bounds retained snapshots during prolonged packet bursts", () => {
    const buffer: WorldSnapshot[] = [];
    for (let receivedAt = 0; receivedAt < 30; receivedAt += 1) {
      pushWorldSnapshot(buffer, makeWorld(), receivedAt);
    }

    expect(buffer.length).toBeLessThanOrEqual(12);
  });
});

function lobbyState(
  revision: number,
  players: [SeatPlayer | null, SeatPlayer | null] = [null, null],
): LobbyState {
  return {
    v: MULTIPLAYER_PROTOCOL_VERSION,
    kind: "LOBBY",
    epoch: 0,
    revision,
    players,
  };
}

function liveState(
  epoch: number,
  revision: number,
  world: BubbleShooterWorld,
  players: [SeatPlayer | null, SeatPlayer | null] = [
    seat("host", 1),
    seat("guest", 2),
  ],
): LiveState {
  return {
    v: MULTIPLAYER_PROTOCOL_VERSION,
    kind: "STATE",
    epoch,
    revision,
    phase: "playing",
    players,
    scores: [world.shooters[0].score, world.shooters[1].score],
    world: serializeWorld(world),
  };
}

function session(
  state: LobbyState | LiveState | null,
  revisions: Record<number, number> = {},
): ClientSession {
  return {
    state,
    lastRevisions: new Map(
      Object.entries(revisions).map(([key, value]) => [Number(key), value]),
    ),
  };
}

function startedSession(): OwnerSession {
  let current = createOwnerSession("host");
  current = reduceOwnerMessage(
    current,
    "host",
    { v: 1, kind: "READY", epoch: 0, ready: true },
    guestRoster,
  ).session;
  current = reduceOwnerMessage(
    current,
    "guest",
    { v: 1, kind: "JOIN", seat: 2 },
    guestRoster,
  ).session;
  current = reduceOwnerMessage(
    current,
    "guest",
    { v: 1, kind: "READY", epoch: 0, ready: true },
    guestRoster,
  ).session;
  return startRound(current, startWorld);
}

describe("world serialization", () => {
  test("round-trips a two-shooter world with projectile, scores, grid, parity, and effects", () => {
    const world = makeWorld();
    const restored = deserializeWorld(serializeWorld(world));

    expect(restored).not.toBeNull();
    expect(restored).toEqual(world);
  });

  test("rejects a cell outside 0-6", () => {
    const serialized = serializeWorld(makeWorld());
    serialized.grid[0][0] = 7 as never;

    expect(deserializeWorld(serialized)).toBeNull();
  });

  test("rejects a wrong row length", () => {
    const serialized = serializeWorld(makeWorld());
    serialized.grid[0] = serialized.grid[0].slice(0, 10);

    expect(deserializeWorld(serialized)).toBeNull();
  });

  test("rejects a missing shooter", () => {
    const serialized = serializeWorld(makeWorld());
    serialized.shooters.pop();

    expect(deserializeWorld(serialized)).toBeNull();
  });

  test("rejects a NaN score", () => {
    const serialized = serializeWorld(makeWorld());
    serialized.shooters[0].score = Number.NaN;

    expect(deserializeWorld(serialized)).toBeNull();
  });
});

describe("client state application", () => {
  test("applies a higher revision and ignores equal or lower revisions", () => {
    const current = session(lobbyState(1), { 0: 1 });

    const applied = applyClientState(current, lobbyState(2));
    expect(applied.changed).toBe(true);
    expect(applied.session.state).toEqual(lobbyState(2));
    expect(applied.session.lastRevisions.get(0)).toBe(2);

    expect(applyClientState(applied.session, lobbyState(2)).changed).toBe(
      false,
    );
    expect(applyClientState(applied.session, lobbyState(1)).changed).toBe(
      false,
    );
  });

  test("switches epochs, resets revisions, and ignores older epochs", () => {
    let current = session(lobbyState(1), { 0: 1 });
    current = applyClientState(current, liveState(1, 1, makeWorld())).session;
    current = applyClientState(current, liveState(1, 2, makeWorld())).session;

    expect(current.state?.kind).toBe("STATE");
    if (current.state?.kind !== "STATE") throw new Error("expected live state");
    expect(current.state.revision).toBe(2);

    const switched = applyClientState(current, liveState(2, 1, makeWorld()));
    expect(switched.changed).toBe(true);
    expect(switched.session.state?.kind).toBe("STATE");
    if (switched.session.state?.kind !== "STATE")
      throw new Error("expected live state");
    expect(switched.session.state.epoch).toBe(2);
    expect(switched.session.lastRevisions.has(1)).toBe(false);
    expect(switched.session.lastRevisions.get(2)).toBe(1);

    expect(
      applyClientState(switched.session, liveState(1, 99, makeWorld())).changed,
    ).toBe(false);
  });

  test("applies a newer lobby after a live state", () => {
    let current = session(lobbyState(1), { 0: 1 });
    current = applyClientState(current, liveState(3, 2, makeWorld())).session;
    expect(current.state?.kind).toBe("STATE");

    const back = applyClientState(current, lobbyState(4));
    expect(back.changed).toBe(true);
    expect(back.session.state?.kind).toBe("LOBBY");
    expect(back.session.state?.epoch).toBe(0);
    expect(back.session.lastRevisions.get(0)).toBe(4);
    expect(back.session.lastRevisions.has(3)).toBe(false);
  });

  test("ignores a malformed snapshot", () => {
    const current = session(lobbyState(1), { 0: 1 });
    const badWorld = serializeWorld(makeWorld());
    badWorld.grid[0][0] = 7 as never;
    const malformed = {
      ...liveState(1, 1, makeWorld()),
      world: badWorld,
    } as LiveState;

    expect(applyClientState(current, malformed).changed).toBe(false);
  });
});

describe("seat and host role", () => {
  test("mySeatFromState returns the local seat or null", () => {
    const live = liveState(1, 1, makeWorld(), [
      seat("host", 1),
      seat("guest", 2),
    ]);

    expect(mySeatFromState(live, "guest")).toBe(2);
    expect(mySeatFromState(live, "host")).toBe(1);
    expect(mySeatFromState(live, "spectator")).toBeNull();
    expect(mySeatFromState(lobbyState(1), "guest")).toBeNull();
  });

  test("resolveHostRole reports host-lost for a guest with no owner", () => {
    expect(
      resolveHostRole([{ id: "other", role: "GUEST" }], {
        id: "me",
        role: "GUEST",
      }),
    ).toBe("host-lost");
  });

  test("resolveHostRole identifies owner and guest", () => {
    expect(resolveHostRole([], { id: "me", role: "OWNER" })).toBe("owner");
    expect(
      resolveHostRole([{ id: "owner", role: "OWNER" }], {
        id: "me",
        role: "GUEST",
      }),
    ).toBe("guest");
  });
});

describe("owner session", () => {
  test("JOIN assigns seat 2 only for a valid lobby guest", () => {
    const base = createOwnerSession("host");

    const ownerJoin = reduceOwnerMessage(
      base,
      "host",
      { v: 1, kind: "JOIN", seat: 2 },
      guestRoster,
    );
    expect(ownerJoin.reply).toBeUndefined();
    expect(ownerJoin.session.players[1]).toBeNull();
    expect(ownerJoin.session.revision).toBe(0);

    const nonRoster = reduceOwnerMessage(
      base,
      "ghost",
      { v: 1, kind: "JOIN", seat: 2 },
      guestRoster,
    );
    expect(nonRoster.reply).toBeUndefined();
    expect(nonRoster.session.players[1]).toBeNull();

    const valid = reduceOwnerMessage(
      base,
      "guest",
      { v: 1, kind: "JOIN", seat: 2 },
      guestRoster,
    );
    expect(valid.reply?.kind).toBe("LOBBY");
    if (valid.reply?.kind !== "LOBBY") throw new Error("expected lobby reply");
    expect(valid.session.players[1]).toEqual({
      id: "guest",
      seat: 2,
      ready: false,
    });
    expect(valid.session.revision).toBe(1);
    expect(valid.reply.players[1]).toEqual({
      id: "guest",
      seat: 2,
      ready: false,
    });
    expect(valid.reply.revision).toBe(1);

    const again = reduceOwnerMessage(
      valid.session,
      "guest",
      { v: 1, kind: "JOIN", seat: 2 },
      guestRoster,
    );
    expect(again.reply).toBeUndefined();
    expect(again.session.revision).toBe(1);
  });

  test("JOIN is ignored during play", () => {
    const playing = startedSession();
    const joined = reduceOwnerMessage(
      playing,
      "ghost",
      { v: 1, kind: "JOIN", seat: 2 },
      guestRoster,
    );

    expect(joined.reply).toBeUndefined();
    expect(joined.session.players[1]).toEqual({
      id: "guest",
      seat: 2,
      ready: true,
    });
    expect(joined.session.revision).toBe(playing.revision);
  });

  test("READY is ignored for non-seated players and during play, and sets seated players", () => {
    const base = createOwnerSession("host");
    const nonSeat = reduceOwnerMessage(
      base,
      "spectator",
      { v: 1, kind: "READY", epoch: 0, ready: true },
      guestRoster,
    );
    expect(nonSeat.reply).toBeUndefined();
    expect(nonSeat.session.players[0]?.ready).toBe(false);

    const hostReady = reduceOwnerMessage(
      base,
      "host",
      { v: 1, kind: "READY", epoch: 0, ready: true },
      guestRoster,
    );
    expect(hostReady.reply?.kind).toBe("LOBBY");
    expect(hostReady.session.players[0]).toEqual({
      id: "host",
      seat: 1,
      ready: true,
    });
    expect(hostReady.session.revision).toBe(1);

    const playing = startedSession();
    const duringPlay = reduceOwnerMessage(
      playing,
      "guest",
      { v: 1, kind: "READY", epoch: 1, ready: false },
      guestRoster,
    );
    expect(duringPlay.reply).toBeUndefined();
    expect(duringPlay.session.players[1]?.ready).toBe(true);
    expect(duringPlay.session.revision).toBe(playing.revision);
  });

  test("READY toggles a seated player and replies LOBBY", () => {
    let current = createOwnerSession("host");
    current = reduceOwnerMessage(
      current,
      "host",
      { v: 1, kind: "READY", epoch: 0, ready: true },
      guestRoster,
    ).session;
    current = reduceOwnerMessage(
      current,
      "guest",
      { v: 1, kind: "JOIN", seat: 2 },
      guestRoster,
    ).session;

    const ready = reduceOwnerMessage(
      current,
      "guest",
      { v: 1, kind: "READY", epoch: 0, ready: true },
      guestRoster,
    );
    expect(ready.reply?.kind).toBe("LOBBY");
    expect(ready.session.players[1]).toEqual({
      id: "guest",
      seat: 2,
      ready: true,
    });
    expect(ready.session.revision).toBe(3);

    const unready = reduceOwnerMessage(
      ready.session,
      "guest",
      { v: 1, kind: "READY", epoch: 0, ready: false },
      guestRoster,
    );
    expect(unready.session.players[1]?.ready).toBe(false);
    expect(unready.session.revision).toBe(4);
  });

  test("FIRE validates seat, epoch, phase, projectile, and angle", () => {
    const session = startedSession();
    const valid = reduceOwnerMessage(
      session,
      "guest",
      { v: 1, kind: "FIRE", epoch: 1, shooter: 1, angle: 0.5 },
      guestRoster,
    );

    expect(valid.reply?.kind).toBe("STATE");
    if (valid.reply?.kind !== "STATE") throw new Error("expected state reply");
    expect(valid.session.world?.shooters[1].projectile).not.toBeNull();
    expect(valid.session.world?.shooters[0].score).toBe(0);
    expect(valid.session.world?.shooters[1].score).toBe(0);
    expect(valid.session.revision).toBe(session.revision + 1);
    expect(valid.reply.revision).toBe(valid.session.revision);
    expect(valid.reply.world.shooters[1].projectile).not.toBeNull();
    expect(valid.session.world?.shooters[1].angle).toBe(0.5);

    const secondShot = reduceOwnerMessage(
      valid.session,
      "guest",
      { v: 1, kind: "FIRE", epoch: 1, shooter: 1, angle: 0.5 },
      guestRoster,
    );
    expect(secondShot.reply).toBeUndefined();

    const wrongSeat = reduceOwnerMessage(
      session,
      "guest",
      { v: 1, kind: "FIRE", epoch: 1, shooter: 0, angle: 0.5 },
      guestRoster,
    );
    expect(wrongSeat.reply).toBeUndefined();

    const wrongEpoch = reduceOwnerMessage(
      session,
      "guest",
      { v: 1, kind: "FIRE", epoch: 2, shooter: 1, angle: 0.5 },
      guestRoster,
    );
    expect(wrongEpoch.reply).toBeUndefined();

    const badAngle = reduceOwnerMessage(
      session,
      "guest",
      { v: 1, kind: "FIRE", epoch: 1, shooter: 1, angle: MAX_ANGLE + 0.1 },
      guestRoster,
    );
    expect(badAngle.reply).toBeUndefined();

    const nanAngle = reduceOwnerMessage(
      session,
      "guest",
      { v: 1, kind: "FIRE", epoch: 1, shooter: 1, angle: Number.NaN },
      guestRoster,
    );
    expect(nanAngle.reply).toBeUndefined();

    const spectator = reduceOwnerMessage(
      session,
      "spectator",
      { v: 1, kind: "FIRE", epoch: 1, shooter: 1, angle: 0.5 },
      guestRoster,
    );
    expect(spectator.reply).toBeUndefined();
  });

  test("SWAP is authorized per seat and rejected while a projectile is active", () => {
    const session = startedSession();
    session.world!.shooters[0].current = 1;
    session.world!.shooters[0].next = 2;
    session.world!.shooters[1].current = 3;
    session.world!.shooters[1].next = 4;
    const valid = reduceOwnerMessage(
      session,
      "guest",
      { v: 1, kind: "SWAP", epoch: 1, shooter: 1 },
      guestRoster,
    );
    expect(valid.reply?.kind).toBe("STATE");
    expect(valid.session.world?.shooters[1]).toMatchObject({ current: 4, next: 3 });
    expect(valid.session.world?.shooters[0]).toMatchObject({ current: 1, next: 2 });

    const blocked = startedSession();
    blocked.world!.shooters[1].projectile = {
      x: 1,
      y: 1,
      color: blocked.world!.shooters[1].current,
      vx: 0,
      vy: -1,
    };
    const inFlight = reduceOwnerMessage(
      blocked,
      "guest",
      { v: 1, kind: "SWAP", epoch: 1, shooter: 1 },
      guestRoster,
    );
    expect(inFlight.reply).toBeUndefined();
    expect(
      reduceOwnerMessage(
        session,
        "guest",
        { v: 1, kind: "SWAP", epoch: 2, shooter: 1 },
        guestRoster,
      ).reply,
    ).toBeUndefined();
    expect(
      reduceOwnerMessage(
        session,
        "guest",
        { v: 1, kind: "SWAP", epoch: 1, shooter: 0 },
        guestRoster,
      ).reply,
    ).toBeUndefined();
    expect(
      reduceOwnerMessage(
        session,
        "spectator",
        { v: 1, kind: "SWAP", epoch: 1, shooter: 1 },
        guestRoster,
      ).reply,
    ).toBeUndefined();
  });

  test("canStart, startRound, pause/resume, and endRound follow the seat/ready rules", () => {
    let current = createOwnerSession("host");
    expect(current.phase).toBe("lobby");
    expect(current.epoch).toBe(0);
    expect(current.revision).toBe(0);
    expect(canStart(current)).toBe(false);

    current = reduceOwnerMessage(
      current,
      "host",
      { v: 1, kind: "READY", epoch: 0, ready: true },
      guestRoster,
    ).session;
    expect(canStart(current)).toBe(false);

    current = reduceOwnerMessage(
      current,
      "guest",
      { v: 1, kind: "JOIN", seat: 2 },
      guestRoster,
    ).session;
    expect(canStart(current)).toBe(false);

    current = reduceOwnerMessage(
      current,
      "guest",
      { v: 1, kind: "READY", epoch: 0, ready: true },
      guestRoster,
    ).session;
    expect(canStart(current)).toBe(true);

    const started = startRound(current, startWorld);
    expect(started.phase).toBe("playing");
    expect(started.epoch).toBe(1);
    expect(started.revision).toBe(current.revision + 1);
    expect(started.world).not.toBeNull();
    expect(started.result).toBeUndefined();
    expect(started.pausedReason).toBeUndefined();

    const paused = pause(started, "host");
    expect(paused.phase).toBe("paused");
    expect(paused.pausedReason).toBe("host");
    expect(paused.world).toBe(started.world);
    expect(paused.revision).toBe(started.revision + 1);

    const resumed = resume(paused, true);
    expect(resumed.phase).toBe("playing");
    expect(resumed.pausedReason).toBeUndefined();
    expect(resumed.world).toBe(paused.world);
    expect(resumed.revision).toBe(paused.revision + 1);

    const notResumed = resume(paused, false);
    expect(notResumed.phase).toBe("paused");
    expect(notResumed.revision).toBe(paused.revision);

    const emptied = { ...paused, players: [paused.players[0], null] };
    expect(resume(emptied, true).phase).toBe("paused");

    const ended = endRound(started);
    expect(ended.phase).toBe("lobby");
    expect(ended.epoch).toBe(0);
    expect(ended.players[0]).toEqual({ id: "host", seat: 1, ready: false });
    expect(ended.players[1]).toBeNull();
    expect(ended.world).toBeNull();
    expect(ended.revision).toBe(started.revision + 1);
  });

  test("serializeOwnerState matches the client shape and never lowers the revision", () => {
    const current = startedSession();
    const state = serializeOwnerState(current);

    expect(state.kind).toBe("STATE");
    if (state.kind !== "STATE") throw new Error("expected live state");
    expect(state.epoch).toBe(1);
    expect(state.revision).toBe(current.revision);
    expect(state.phase).toBe("playing");
    expect(state.scores).toEqual([0, 0]);
    expect(state.world.shooters).toHaveLength(2);
    expect(state.players[1]).toEqual({ id: "guest", seat: 2, ready: true });

    const lobby = serializeOwnerState(endRound(current));
    expect(lobby.kind).toBe("LOBBY");
    if (lobby.kind !== "LOBBY") throw new Error("expected lobby state");
    expect(lobby.epoch).toBe(0);
    expect(lobby.revision).toBe(current.revision + 1);
  });

  test("finishRound records the result and rematch starts a new epoch with the same players", () => {
    const current = startedSession();
    const result: MultiplayerResult = {
      scores: [120, 80],
      winner: 0,
      reason: "wall",
    };

    const over = finishRound(current, result);
    expect(over.phase).toBe("over");
    expect(over.result).toEqual(result);
    expect(over.revision).toBe(current.revision + 1);

    const state = serializeOwnerState(over);
    expect(state.kind).toBe("STATE");
    if (state.kind !== "STATE") throw new Error("expected live state");
    expect(state.phase).toBe("over");
    expect(state.result).toEqual(result);

    const rematched = rematch(over, startWorld);
    expect(rematched.phase).toBe("playing");
    expect(rematched.epoch).toBe(2);
    expect(rematched.revision).toBe(over.revision + 1);
    expect(rematched.world).not.toBeNull();
    expect(rematched.result).toBeUndefined();
    expect(rematched.players).toEqual(over.players);

    const emptySeat = { ...over, players: [over.players[0], null] };
    expect(rematch(emptySeat, startWorld).phase).toBe("over");
  });
});

describe("lobby helpers", () => {
  test("startReason reports the opponent/ready wait and null when ready", () => {
    expect(
      startReason(lobbyState(0, [seat("host", 1, false), null]), true),
    ).toBe("Waiting for opponent");
    expect(
      startReason(
        lobbyState(0, [seat("host", 1, true), seat("guest", 2, false)]),
        true,
      ),
    ).toBe("Waiting for both to ready");
    expect(
      startReason(
        lobbyState(0, [seat("host", 1, true), seat("guest", 2, true)]),
        true,
      ),
    ).toBeNull();
    expect(
      startReason(
        lobbyState(0, [seat("host", 1, true), seat("guest", 2, true)]),
        false,
      ),
    ).toBeNull();
    expect(startReason(null, true)).toBeNull();
  });

  test("shortId is compact and stable", () => {
    expect(shortId("abc-123_xyz")).toBe("abc123");
    expect(shortId("abcdef123")).toBe("abcdef");
    expect(shortId("!!!")).toBe("?");
  });
});

describe("aim helper", () => {
  test("points from the shooter toward the pointer and clamps to MAX_ANGLE", () => {
    expect(aimAngleFromPoint(140, 140, 100)).toBeCloseTo(0);
    expect(aimAngleFromPoint(140, 400, 100)).toBeGreaterThan(0);
    expect(aimAngleFromPoint(140, -10000, 100)).toBeCloseTo(-MAX_ANGLE);
    expect(aimAngleFromPoint(140, 10000, 100)).toBeCloseTo(MAX_ANGLE);
  });
});
