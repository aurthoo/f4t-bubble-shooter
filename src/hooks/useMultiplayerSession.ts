import { useCallback, useEffect, useMemo, useRef } from "react";
import {
  useSessionStore,
  type RosterEntry,
  type Role,
} from "../store/sessionStore";
import { useFree4TalkStore } from "../store/free4talkStore";
import {
  applyClientState,
  canStart,
  createOwnerSession,
  deserializeWorld,
  endRound as endRoundSession,
  mySeatFromState,
  pause,
  reduceOwnerMessage,
  rematch as rematchSession,
  resume,
  serializeOwnerState,
  sessionUiSignature,
  startRound,
  type ClientMessage,
  type ClientSession,
  type OwnerSession,
  finishRound as finishRoundSession,
  type SessionState,
} from "../utils/multiplayer";
import {
  startWorld,
  type BubbleShooterEvent,
  type BubbleShooterWorld,
  type MultiplayerResult,
} from "../utils/bubbleShooter";
import {
  pushWorldSnapshot,
  sampleWorldSnapshots,
  type WorldSnapshot,
} from "../utils/worldInterpolation";

type Free4TalkClient = ReturnType<typeof window.Free4Talk>;
type Me = { id: string; role: Role };
type StateTransport = "TCP" | "UDP";

const LIVE_SNAPSHOT_INTERVAL_MS = 16;
const TCP_FALLBACK_INTERVAL_MS = 200;

type Free4TalkEvent<T> = CustomEvent<{ from: string; data: T }>;

let sharedClient: Free4TalkClient | null = null;

function getFree4TalkClient(): Free4TalkClient | null {
  if (typeof window.Free4Talk !== "function") return null;
  if (!sharedClient) sharedClient = window.Free4Talk();
  return sharedClient;
}

export interface MultiplayerActions {
  join: () => void;
  setReady: (ready: boolean) => void;
  aim: (angle: number) => void;
  fire: () => void;
  swap: () => void;
  start: () => void;
  rematch: () => void;
  endRound: () => void;
  resetSeats: () => void;
  finishRound: (result: MultiplayerResult) => void;
}

export interface MultiplayerSession {
  worldRef: React.MutableRefObject<BubbleShooterWorld | null>;
  onFrame: (world: BubbleShooterWorld, events: BubbleShooterEvent[]) => void;
  getRenderWorld: (now: number) => BubbleShooterWorld | null;
  getRenderBufferDepth: () => number;
  actions: MultiplayerActions;
}

export function useMultiplayerSession(): MultiplayerSession {
  const worldRef = useRef<BubbleShooterWorld | null>(null);
  const worldSnapshotsRef = useRef<WorldSnapshot[]>([]);
  const ownerSessionRef = useRef<OwnerSession | null>(null);
  const clientSessionRef = useRef<ClientSession | null>(null);
  const meRef = useRef<Me | null>(null);
  const rosterRef = useRef<RosterEntry[]>([]);
  const parentReadyRef = useRef(false);
  const initializedRef = useRef(false);
  const aimRef = useRef(0);
  const lastBroadcastRef = useRef(0);
  const lastTcpFallbackRef = useRef(0);

  const isOwner = useCallback(() => meRef.current?.role === "OWNER", []);

  const fullRoster = useCallback((): RosterEntry[] => {
    const me = meRef.current;
    const roster = rosterRef.current;
    if (!me) return roster;
    if (roster.some((participant) => participant.id === me.id)) return roster;
    return [me, ...roster];
  }, []);

  const ownerId = useCallback((): string | null => {
    return (
      fullRoster().find(
        (participant) =>
          participant.role === "OWNER" && participant.id !== meRef.current?.id,
      )?.id ?? null
    );
  }, [fullRoster]);

  const remoteIds = useCallback((): string[] => {
    const meId = meRef.current?.id;
    return fullRoster()
      .filter((participant) => participant.id !== meId)
      .map((participant) => participant.id);
  }, [fullRoster]);

  const sendTo = useCallback((to: string, state: SessionState) => {
    const client = sharedClient;
    if (!client || !to) return;
    client.sendTcpMessage(to, state);
  }, []);

  const broadcast = useCallback(
    (state: SessionState, transport: StateTransport = "TCP") => {
      const ids = remoteIds();
      if (ids.length === 0) return;
      const client = sharedClient;
      if (!client) return;
      if (transport === "UDP") client.sendUdpMessage(ids, state);
      else client.sendTcpMessage(ids, state);
    },
    [remoteIds],
  );

  const applyRemoteState = useCallback((state: SessionState) => {
    const current =
      clientSessionRef.current ??
      ({
        state: null,
        lastRevisions: new Map<number, number>(),
      } satisfies ClientSession);
    const applied = applyClientState(current, state);
    clientSessionRef.current = applied.session;

    const next = applied.session.state;
    const me = meRef.current;
    const seat = me ? mySeatFromState(next, me.id) : null;

    const world =
      next && next.kind === "STATE" ? deserializeWorld(next.world) : null;
    worldRef.current = world;
    if (applied.changed) {
      const previousEpoch =
        current.state?.kind === "STATE" ? current.state.epoch : null;
      if (
        next?.kind !== "STATE" ||
        next.phase !== "playing" ||
        previousEpoch !== next.epoch
      ) {
        worldSnapshotsRef.current = [];
      }
      if (next?.kind === "STATE" && next.phase === "playing" && world) {
        pushWorldSnapshot(worldSnapshotsRef.current, world, performance.now());
      }
    }

    const store = useSessionStore.getState();
    if (sessionUiSignature(next) !== sessionUiSignature(store.session)) {
      useSessionStore.getState().setSession(next);
    }
    if (store.mySeat !== seat) store.setMySeat(seat);
    if (store.isOwner !== false) store.setIsOwner(false);
    const nextIsSpectator =
      me?.role === "GUEST" && seat === null && next !== null;
    if (store.isSpectator !== nextIsSpectator) {
      store.setIsSpectator(nextIsSpectator);
    }
    if (
      applied.changed &&
      useSessionStore.getState().handshake === "connecting"
    ) {
      useSessionStore.getState().setHandshake("ready");
    }
  }, []);

  const getRenderWorld = useCallback(
    (now: number): BubbleShooterWorld | null => {
      if (isOwner()) return worldRef.current;
      return sampleWorldSnapshots(worldSnapshotsRef.current, now) ?? worldRef.current;
    },
    [isOwner],
  );

  const getRenderBufferDepth = useCallback(
    () => worldSnapshotsRef.current.length,
    [],
  );

  const setOwnerSession = useCallback((next: OwnerSession) => {
    ownerSessionRef.current = next;
    worldRef.current = next.world;
    const state = serializeOwnerState(next);
    useSessionStore.getState().setSession(state);
    useSessionStore.getState().setMySeat(1);
    useSessionStore.getState().setIsOwner(true);
    useSessionStore.getState().setIsSpectator(false);
  }, []);

  const handleOwnerMessage = useCallback(
    (from: string, message: ClientMessage) => {
      const owner = ownerSessionRef.current;
      if (!owner) return;

      const { session: next, reply } = reduceOwnerMessage(
        owner,
        from,
        message,
        rosterRef.current,
      );
      if (!reply) return;

      setOwnerSession(next);
      if (message.kind === "HELLO") sendTo(from, reply);
      else broadcast(reply);
    },
    [broadcast, sendTo, setOwnerSession],
  );

  const initialize = useCallback(() => {
    if (initializedRef.current) return;
    if (window.parent === window) {
      useSessionStore.getState().setHandshake("error");
      useSessionStore
        .getState()
        .setError("This app must run inside Free4Talk.");
      return;
    }
    const me = meRef.current;
    if (!me) return;

    initializedRef.current = true;

    if (me.role === "OWNER") {
      const owner = createOwnerSession(me.id);
      setOwnerSession(owner);
      useSessionStore.getState().setHandshake("ready");
      broadcast(serializeOwnerState(owner));
      return;
    }

    const owner = ownerId();
    if (!owner) {
      useSessionStore.getState().setHandshake("host-lost");
      useSessionStore
        .getState()
        .setError("The room host is no longer available.");
      return;
    }

    clientSessionRef.current = {
      state: null,
      lastRevisions: new Map<number, number>(),
    };
    useSessionStore.getState().setIsOwner(false);
    useSessionStore.getState().setIsSpectator(false);
    useSessionStore.getState().setHandshake("connecting");
    const hello: ClientMessage = { v: 1, kind: "HELLO" };
    sharedClient?.sendTcpMessage(owner, hello);
  }, [broadcast, ownerId, setOwnerSession]);

  const onMe = useCallback(
    (event: Event) => {
      const { data: me } = (event as Free4TalkEvent<{ id: string; role: Role }>)
        .detail;
      const parsed: Me = { id: me.id, role: me.role };
      meRef.current = parsed;
      useSessionStore.getState().setMe(parsed);
      if (parentReadyRef.current) initialize();
    },
    [initialize],
  );

  const onParticipantList = useCallback(
    (event: Event) => {
      const list = (event as Free4TalkEvent<{ id: string; role: Role }[]>)
        .detail.data;
      const remote = list
        .filter((participant) => participant.id !== meRef.current?.id)
        .map((participant) => ({ id: participant.id, role: participant.role }));
      rosterRef.current = remote;
      useSessionStore.getState().setRemoteRoster(remote);

      if (isOwner()) {
        const owner = ownerSessionRef.current;
        if (owner) {
          const present = new Set(remote.map((participant) => participant.id));
          const localId = meRef.current?.id;
          if (localId) present.add(localId);
          const departed = [owner.players[0], owner.players[1]].find(
            (player) => player !== null && !present.has(player.id),
          );
          if (departed) {
            const next = pause(owner, "player-left");
            setOwnerSession(next);
            broadcast(serializeOwnerState(next));
            return;
          }
          const guest = owner.players[1];
          if (
            owner.phase === "paused" &&
            owner.pausedReason === "player-left" &&
            guest !== null &&
            present.has(guest.id)
          ) {
            const next = resume(owner, true);
            setOwnerSession(next);
            broadcast(serializeOwnerState(next));
            return;
          }
          broadcast(serializeOwnerState(owner));
        }
        return;
      }

      const owner = ownerId();
      if (!owner) {
        if (useSessionStore.getState().session !== null) {
          useSessionStore.getState().setHandshake("host-lost");
          useSessionStore
            .getState()
            .setError("The room host is no longer available.");
        }
        return;
      }

      if (!meRef.current || !parentReadyRef.current) return;

      const session = useSessionStore.getState().session;
      const handshake = useSessionStore.getState().handshake;
      if (session === null || handshake === "host-lost") {
        useSessionStore.getState().setHandshake("connecting");
        const hello: ClientMessage = { v: 1, kind: "HELLO" };
        sharedClient?.sendTcpMessage(owner, hello);
      }
    },
    [broadcast, isOwner, ownerId, setOwnerSession],
  );

  const onDisplayMode = useCallback(
    (event: Event) => {
      const mode = (event as Free4TalkEvent<"NORMAL" | "MINIMIZED">).detail
        .data;
      useFree4TalkStore.getState().setDisplayMode(mode);

      if (!isOwner()) return;
      const owner = ownerSessionRef.current;
      if (!owner) return;

      if (mode === "MINIMIZED") {
        if (owner.phase === "playing") {
          setOwnerSession(pause(owner, "host"));
          broadcast(serializeOwnerState(ownerSessionRef.current!));
        }
        return;
      }

      if (owner.phase === "paused" && owner.pausedReason === "host") {
        if (owner.players[0] && owner.players[1]) {
          setOwnerSession(resume(owner, true));
          broadcast(serializeOwnerState(ownerSessionRef.current!));
        }
      }
    },
    [broadcast, isOwner, setOwnerSession],
  );

  const onReady = useCallback(() => {
    parentReadyRef.current = true;
    useFree4TalkStore.getState().setReady(true);
    initialize();
  }, [initialize]);

  const onMessage = useCallback(
    (event: Event) => {
      const { from, data } = (event as Free4TalkEvent<unknown>).detail;
      if (!data || typeof data !== "object") return;
      const incoming = data as ClientMessage | SessionState;

      if (
        incoming.kind === "HELLO" ||
        incoming.kind === "JOIN" ||
        incoming.kind === "READY" ||
        incoming.kind === "FIRE" ||
        incoming.kind === "SWAP"
      ) {
        if (isOwner()) handleOwnerMessage(from, incoming);
        return;
      }

      if (incoming.kind === "LOBBY" || incoming.kind === "STATE") {
        if (isOwner()) return;
        applyRemoteState(incoming);
      }
    },
    [applyRemoteState, handleOwnerMessage, isOwner],
  );

  const handleVisibility = useCallback(() => {
    if (!isOwner()) return;
    const owner = ownerSessionRef.current;
    if (!owner) return;

    if (document.hidden) {
      if (owner.phase === "playing") {
        setOwnerSession(pause(owner, "host"));
        broadcast(serializeOwnerState(ownerSessionRef.current!));
      }
      return;
    }

    if (owner.phase === "paused" && owner.pausedReason === "host") {
      if (owner.players[0] && owner.players[1]) {
        setOwnerSession(resume(owner, true));
        broadcast(serializeOwnerState(ownerSessionRef.current!));
      }
    }
  }, [broadcast, isOwner, setOwnerSession]);

  const join = useCallback(() => {
    if (isOwner()) return;
    const me = meRef.current;
    const session = useSessionStore.getState().session;
    if (!me || me.role !== "GUEST" || !session || session.kind !== "LOBBY")
      return;
    if (mySeatFromState(session, me.id) !== null) return;
    const owner = ownerId();
    if (!owner) return;
    const message: ClientMessage = { v: 1, kind: "JOIN", seat: 2 };
    sharedClient?.sendTcpMessage(owner, message);
  }, [isOwner, ownerId]);

  const setReady = useCallback(
    (ready: boolean) => {
      const me = meRef.current;
      const session = useSessionStore.getState().session;
      if (!me || !session || session.kind !== "LOBBY") return;
      if (mySeatFromState(session, me.id) === null) return;

      if (isOwner()) {
        const owner = ownerSessionRef.current;
        if (!owner) return;
        const message: ClientMessage = { v: 1, kind: "READY", epoch: 0, ready };
        const { session: next, reply } = reduceOwnerMessage(
          owner,
          me.id,
          message,
          rosterRef.current,
        );
        if (!reply) return;
        setOwnerSession(next);
        broadcast(reply);
        return;
      }

      const owner = ownerId();
      if (!owner) return;
      const message: ClientMessage = { v: 1, kind: "READY", epoch: 0, ready };
      sharedClient?.sendTcpMessage(owner, message);
    },
    [broadcast, isOwner, ownerId, setOwnerSession],
  );

  const aim = useCallback(
    (angle: number) => {
      aimRef.current = angle;
      const owner = ownerSessionRef.current;
      if (owner?.world && isOwner()) {
        owner.world.shooters[0].angle = angle;
        worldRef.current = owner.world;
      }
    },
    [isOwner],
  );

  const fire = useCallback(() => {
    if (isOwner()) {
      const owner = ownerSessionRef.current;
      const me = meRef.current;
      if (!owner || owner.phase !== "playing" || !owner.world || !me) return;
      const shooter = 0;
      if (owner.world.shooters[shooter].projectile) return;
      const message: ClientMessage = {
        v: 1,
        kind: "FIRE",
        epoch: owner.epoch,
        shooter,
        angle: owner.world.shooters[shooter].angle,
      };
      const { session: next, reply } = reduceOwnerMessage(
        owner,
        me.id,
        message,
        rosterRef.current,
      );
      if (!reply) return;
      setOwnerSession(next);
      broadcast(reply);
      return;
    }

    const me = meRef.current;
    const session = useSessionStore.getState().session;
    if (!me || me.role !== "GUEST" || !session || session.kind !== "STATE")
      return;
    const seat = mySeatFromState(session, me.id);
    if (seat === null) return;
    const owner = ownerId();
    if (!owner) return;
    const message: ClientMessage = {
      v: 1,
      kind: "FIRE",
      epoch: session.epoch,
      shooter: seat === 1 ? 0 : 1,
      angle: aimRef.current,
    };
    sharedClient?.sendTcpMessage(owner, message);
  }, [broadcast, isOwner, ownerId, setOwnerSession]);

  const swap = useCallback(() => {
    const me = meRef.current;
    if (!me) return;

    if (isOwner()) {
      const owner = ownerSessionRef.current;
      if (!owner || owner.phase !== "playing") return;
      handleOwnerMessage(me.id, {
        v: 1,
        kind: "SWAP",
        epoch: owner.epoch,
        shooter: 0,
      });
      return;
    }

    const session = useSessionStore.getState().session;
    if (me.role !== "GUEST" || !session || session.kind !== "STATE") return;
    const seat = mySeatFromState(session, me.id);
    const owner = ownerId();
    if (seat === null || !owner) return;
    sharedClient?.sendTcpMessage(owner, {
      v: 1,
      kind: "SWAP",
      epoch: session.epoch,
      shooter: seat === 1 ? 0 : 1,
    });
  }, [handleOwnerMessage, isOwner, ownerId]);

  const start = useCallback(() => {
    if (!isOwner()) return;
    const owner = ownerSessionRef.current;
    if (!owner || !canStart(owner)) return;
    const next = startRound(owner, startWorld);
    setOwnerSession(next);
    broadcast(serializeOwnerState(next));
  }, [broadcast, isOwner, setOwnerSession]);

  const rematch = useCallback(() => {
    if (!isOwner()) return;
    const owner = ownerSessionRef.current;
    if (!owner || owner.phase !== "over") return;
    const next = rematchSession(owner, startWorld);
    setOwnerSession(next);
    broadcast(serializeOwnerState(next));
  }, [broadcast, isOwner, setOwnerSession]);

  const endRound = useCallback(() => {
    if (!isOwner()) return;
    const owner = ownerSessionRef.current;
    if (!owner) return;
    const next = endRoundSession(owner);
    setOwnerSession(next);
    worldRef.current = null;
    broadcast(serializeOwnerState(next));
  }, [broadcast, isOwner, setOwnerSession]);

  const resetSeats = useCallback(() => {
    if (!isOwner()) return;
    const owner = ownerSessionRef.current;
    if (!owner) return;
    const next = endRoundSession(owner);
    setOwnerSession(next);
    worldRef.current = null;
    broadcast(serializeOwnerState(next));
  }, [broadcast, isOwner, setOwnerSession]);

  const finishRound = useCallback(
    (result: MultiplayerResult) => {
      if (!isOwner()) return;
      const owner = ownerSessionRef.current;
      if (!owner) return;
      const next = finishRoundSession(owner, result);
      setOwnerSession(next);
      broadcast(serializeOwnerState(next));
    },
    [broadcast, isOwner, setOwnerSession],
  );

  const onFrame = useCallback(
    (world: BubbleShooterWorld, events: BubbleShooterEvent[]) => {
      if (!isOwner()) return;
      const owner = ownerSessionRef.current;
      if (!owner || owner.world !== world) return;
      worldRef.current = world;

      const now = performance.now();
      if (events.length > 0 && owner.phase === "playing") {
        const next = { ...owner, revision: owner.revision + 1 };
        ownerSessionRef.current = next;
        lastTcpFallbackRef.current = now;
        broadcast(serializeOwnerState(next));
      }

      const alive =
        world.shooters.some((shooter) => shooter.projectile !== null) ||
        world.effects.length > 0;
      if (!alive) return;
      if (now - lastBroadcastRef.current < LIVE_SNAPSHOT_INTERVAL_MS) return;
      lastBroadcastRef.current = now;
      // UDP carries live motion without building a reliable ordered backlog.
      // Sparse TCP keyframes keep guests moving if UDP is unavailable. Both
      // transports share the revision sequence, so delayed frames are stale.
      let current = ownerSessionRef.current;
      if (!current) return;
      if (now - lastTcpFallbackRef.current >= TCP_FALLBACK_INTERVAL_MS) {
        lastTcpFallbackRef.current = now;
        current = { ...current, revision: current.revision + 1 };
        ownerSessionRef.current = current;
        broadcast(serializeOwnerState(current));
      }
      const next = { ...current, revision: current.revision + 1 };
      ownerSessionRef.current = next;
      broadcast(serializeOwnerState(next), "UDP");
    },
    [broadcast, isOwner],
  );

  useEffect(() => {
    if (window.parent === window) {
      useSessionStore.getState().setHandshake("error");
      useSessionStore
        .getState()
        .setError("This app must run inside Free4Talk.");
      return;
    }

    const client = getFree4TalkClient();
    if (!client) {
      useSessionStore.getState().setHandshake("error");
      useSessionStore.getState().setError("Free4Talk client unavailable.");
      return;
    }

    const handleMe = (event: Event) => onMe(event);
    const handleRoster = (event: Event) => onParticipantList(event);
    const handleDisplay = (event: Event) => onDisplayMode(event);
    const handleReady = () => onReady();
    const handleMessage = (event: Event) => onMessage(event);

    window.addEventListener("free4talk:me", handleMe);
    window.addEventListener("free4talk:participant-list", handleRoster);
    window.addEventListener("free4talk:display-mode", handleDisplay);
    window.addEventListener("free4talk:ready", handleReady);
    window.addEventListener("free4talk:message", handleMessage);
    document.addEventListener("visibilitychange", handleVisibility);

    const timeoutId = setTimeout(() => client.sendReady(), 100);

    return () => {
      clearTimeout(timeoutId);
      window.removeEventListener("free4talk:me", handleMe);
      window.removeEventListener("free4talk:participant-list", handleRoster);
      window.removeEventListener("free4talk:display-mode", handleDisplay);
      window.removeEventListener("free4talk:ready", handleReady);
      window.removeEventListener("free4talk:message", handleMessage);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [
    onDisplayMode,
    onMe,
    onMessage,
    onParticipantList,
    onReady,
    handleVisibility,
  ]);

  // Keep this object stable: BubbleShooter's rAF loop depends on it, and a
  // new identity on every render would restart the loop for every snapshot.
  const actions = useMemo(
    () => ({
      join,
      setReady,
      aim,
      fire,
      swap,
      start,
      rematch,
      endRound,
      resetSeats,
      finishRound,
    }),
    [
      join,
      setReady,
      aim,
      fire,
      swap,
      start,
      rematch,
      endRound,
      resetSeats,
      finishRound,
    ],
  );

  return {
    worldRef,
    onFrame,
    getRenderWorld,
    getRenderBufferDepth,
    actions,
  };
}
