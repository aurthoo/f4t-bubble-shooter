import { create } from "zustand";
import {
  mySeatFromState,
  sessionUiSignature,
  type Seat,
  type SessionState,
} from "../utils/multiplayer";

export type Role = "OWNER" | "GUEST";

export interface RosterEntry {
  id: string;
  role: Role;
}

export type HandshakeStatus = "connecting" | "ready" | "host-lost" | "error";

interface SessionStore {
  handshake: HandshakeStatus;
  me: { id: string; role: Role } | null;
  remoteRoster: RosterEntry[];
  session: SessionState | null;
  mySeat: Seat | null;
  isOwner: boolean;
  isSpectator: boolean;
  error: string | null;
  setHandshake: (handshake: HandshakeStatus) => void;
  setMe: (me: { id: string; role: Role } | null) => void;
  setRemoteRoster: (remoteRoster: RosterEntry[]) => void;
  setSession: (session: SessionState | null) => void;
  setMySeat: (mySeat: Seat | null) => void;
  setIsOwner: (isOwner: boolean) => void;
  setIsSpectator: (isSpectator: boolean) => void;
  setError: (error: string | null) => void;
}

export const useSessionStore = create<SessionStore>()((set) => ({
  handshake: "connecting",
  me: null,
  remoteRoster: [],
  session: null,
  mySeat: null,
  isOwner: false,
  isSpectator: false,
  error: null,
  setHandshake: (handshake) => set({ handshake }),
  setMe: (me) => set({ me }),
  setRemoteRoster: (remoteRoster) => set({ remoteRoster }),
  setSession: (session) => set({ session }),
  setMySeat: (mySeat) => set({ mySeat }),
  setIsOwner: (isOwner) => set({ isOwner }),
  setIsSpectator: (isSpectator) => set({ isSpectator }),
  setError: (error) => set({ error }),
}));

export const selectFullRoster = (state: SessionStore): RosterEntry[] => {
  if (!state.me) return state.remoteRoster;
  if (state.remoteRoster.some((participant) => participant.id === state.me!.id)) {
    return state.remoteRoster;
  }
  return [state.me, ...state.remoteRoster];
};

export const selectMySeat = (state: SessionStore): Seat | null =>
  state.me ? mySeatFromState(state.session, state.me.id) : null;

export const selectIsOwner = (state: SessionStore): boolean =>
  state.me?.role === "OWNER";

export const selectIsSpectator = (state: SessionStore): boolean =>
  state.me?.role === "GUEST" &&
  state.session !== null &&
  state.mySeat === null;

export const selectSessionUiVersion = (state: SessionStore): string =>
  sessionUiSignature(state.session);
