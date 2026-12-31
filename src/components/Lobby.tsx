import { ProfileName } from "./ProfileName";
import { startReason } from "../utils/lobby";
import type { LobbyState, Seat } from "../utils/multiplayer";
import type { HandshakeStatus, RosterEntry } from "../store/sessionStore";

interface LobbyProps {
  participants: RosterEntry[];
  session: LobbyState | null;
  mySeat: Seat | null;
  isOwner: boolean;
  isSpectator: boolean;
  meId: string | null;
  handshake: HandshakeStatus;
  error: string | null;
  actions: {
    join: () => void;
    setReady: (ready: boolean) => void;
    start: () => void;
    resetSeats: () => void;
  };
}

export function Lobby({
  participants,
  session,
  mySeat,
  isOwner,
  isSpectator,
  meId,
  handshake,
  error,
  actions,
}: LobbyProps) {
  const p1 = session?.players[0] ?? null;
  const p2 = session?.players[1] ?? null;
  // const seatedIds = new Set(
  //   [p1?.id, p2?.id].filter((id): id is string => id !== null),
  // );
  // const spectators = participants.filter(
  //   (participant) => !seatedIds.has(participant.id),
  // );
  const reason = startReason(session, isOwner);
  const canStart = isOwner && reason === null;
  const canJoin = !isOwner && mySeat === null && session?.players[1] === null;
  const canReady = !isOwner && mySeat === 2;
  const hostReady = p1?.ready ?? false;
  const guestReady = p2?.ready ?? false;

  if (handshake === "connecting") {
    return (
      <div className="lobby">
        <div className="lobby-card">
          <div className="lobby-title">Bubble Shooter</div>
          <div className="lobby-subtitle">Connecting to Free4Talk...</div>
        </div>
      </div>
    );
  }

  if (handshake === "host-lost") {
    return (
      <div className="lobby">
        <div className="lobby-card">
          <div className="lobby-title">Host left</div>
          <div className="lobby-subtitle">The game has ended.</div>
        </div>
      </div>
    );
  }

  if (handshake === "error") {
    return (
      <div className="lobby">
        <div className="lobby-card">
          <div className="lobby-title">Cannot connect</div>
          <div className="lobby-subtitle">
            {error ?? "This app must run inside Free4Talk."}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="lobby">
      <div className="lobby-card">
        <div className="lobby-title">Bubble Shooter</div>
        <div className="lobby-subtitle reason">{reason}</div>

        <div className="seat-strip">
          <div className="seat">
            <span className="seat-label">P1 · Host</span>
            {p1 ? (
              <>
                <ProfileName id={p1.id} />
                {p1.id === meId && <span className="badge">You</span>}
                <span className={p1.ready ? "state ready" : "state not-ready"}>
                  {p1.ready ? "ready" : "not ready"}
                </span>
              </>
            ) : (
              <span className="state not-ready">Waiting for host</span>
            )}
          </div>
          <div className="seat">
            <span className="seat-label">P2 · Guest</span>
            {p2 ? (
              <>
                <ProfileName id={p2.id} />
                {p2.id === meId && <span className="badge">You</span>}
                <span className={p2.ready ? "state ready" : "state not-ready"}>
                  {p2.ready ? "ready" : "not ready"}
                </span>
              </>
            ) : (
              <span className="state open">Open — join to play</span>
            )}
          </div>
        </div>

        <div className="roster">
          <div className="roster-title">Participants</div>
          {participants.map((participant) => {
            const seat =
              p1?.id === participant.id
                ? 1
                : p2?.id === participant.id
                  ? 2
                  : null;
            const ready =
              seat === 1 ? p1?.ready : seat === 2 ? p2?.ready : null;
            return (
              <div
                className={`roster-row${seat ? " seated" : " spectator"}`}
                key={participant.id}
              >
                <ProfileName id={participant.id} />
                <span className="role">
                  {seat === 1
                    ? "Host · P1"
                    : seat === 2
                      ? "Player 2"
                      : "Spectator"}
                </span>
                {participant.id === meId && <span className="badge">You</span>}
                {ready !== null && (
                  <span className={ready ? "state ready" : "state not-ready"}>
                    {ready ? "ready" : "not ready"}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <div className="lobby-actions">
          {isOwner ? (
            <>
              {canStart && (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={actions.start}
                >
                  START
                </button>
              )}

              <button
                type="button"
                className="btn-ghost"
                onClick={() => actions.setReady(!hostReady)}
              >
                {hostReady ? "NOT READY" : "READY"}
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={actions.resetSeats}
              >
                Reset seats
              </button>
            </>
          ) : canJoin ? (
            <button
              type="button"
              className="btn-primary"
              onClick={actions.join}
            >
              JOIN AS P2
            </button>
          ) : canReady ? (
            <button
              type="button"
              className="btn-primary"
              onClick={() => actions.setReady(!guestReady)}
            >
              {guestReady ? "NOT READY" : "READY"}
            </button>
          ) : (
            <div className="spectator-note">
              {isSpectator ? "Spectator" : "Waiting for a seat"}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
