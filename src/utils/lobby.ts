import type { LobbyState } from "./multiplayer";

export function startReason(
  session: LobbyState | null,
  isOwner: boolean,
): string | null {
  if (!isOwner || !session || session.kind !== "LOBBY") return null;

  const [host, guest] = session.players;
  if (!host || !guest) return "Waiting for opponent";
  if (!host.ready || !guest.ready) return "Waiting for both to ready";
  return null;
}

export function shortId(id: string): string {
  const compact = id.replace(/[^a-zA-Z0-9]/g, "").slice(0, 6);
  return compact.length > 0 ? compact : "?";
}
