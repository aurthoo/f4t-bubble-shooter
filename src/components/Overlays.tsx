import type { SessionState } from "../utils/multiplayer";
import type { MultiplayerResult } from "../utils/bubbleShooter";

interface OverlaysProps {
  session: SessionState | null;
  mySeat: number | null;
  isOwner: boolean;
  isSpectator: boolean;
  best: number;
  newBest: boolean;
  actions: {
    rematch: () => void;
    endRound: () => void;
    resetSeats: () => void;
  };
  handshake: string;
  error: string | null;
}

export default function Overlays({
  session,
  mySeat,
  isOwner,
  isSpectator,
  best,
  newBest,
  actions,
  handshake,
  error,
}: OverlaysProps) {
  if (handshake === "host-lost") {
    return (
      <div className="overlay">
        <div className="icon-big">📡</div>
        <div className="title">
          <span>HOST LOST</span>
          <span className="sub">The host left or disconnected</span>
        </div>
        <div className="tip">
          Ask the host to reopen the room, then rejoin from the lobby. Your seat
          and scores are kept by the host and will not be transferred.
        </div>
        {error && <div className="best">{error}</div>}
      </div>
    );
  }

  if (handshake === "connecting") {
    return (
      <div className="overlay">
        <div className="icon-big">🫧</div>
        <div className="title">
          <span>CONNECTING</span>
          <span className="sub">Waiting for the Free4Talk room</span>
        </div>
        <div className="tip">
          This app must run inside Free4Talk. If you opened it directly, close
          this tab and open it from a room.
        </div>
      </div>
    );
  }

  if (!session || !("phase" in session)) return null;

  if (session.phase === "paused") {
    const reason =
      session.pausedReason === "player-left"
        ? "A player has left the round. The host can end it and return to the lobby."
        : "The host has paused the round.";

    return (
      <div className="overlay overlay-paused">
        <div className="icon-big">⏸</div>
        <div className="title">
          <span>PAUSED</span>
          <span className="sub">{reason}</span>
        </div>
        {isOwner && session.pausedReason === "player-left" && (
          <div className="btn-row host-actions">
            <button
              className="btn-primary"
              type="button"
              onClick={(event) => {
                event.currentTarget.blur();
                actions.resetSeats();
              }}
            >
              END ROUND / BACK TO LOBBY
            </button>
          </div>
        )}
        {!isOwner && <div className="waiting">Waiting for the host…</div>}
        {isSpectator && (
          <div className="spectator-note">Spectator — the round is paused.</div>
        )}
      </div>
    );
  }

  if (session.phase === "over" && session.result) {
    const result: MultiplayerResult = session.result;
    const localSeatIndex = mySeat !== null ? mySeat - 1 : -1;
    const won = localSeatIndex >= 0 && result.winner === localSeatIndex;
    const lost =
      localSeatIndex >= 0 &&
      result.winner !== "draw" &&
      result.winner !== localSeatIndex;

    const outcome = isSpectator
      ? "Final result"
      : localSeatIndex < 0
        ? "Final result"
        : won
          ? "You win!"
          : lost
            ? "You lose"
            : "Draw";

    return (
      <div className="overlay overlay-over">
        <div className="icon-big">🏆</div>
        <div className="title">
          <span>GAME OVER</span>
          <span className="sub">The bubbles reached the bottom.</span>
        </div>
        <div className="result-scores">
          <div className="result-row">
            <span>P1</span>
            <span>{result.scores[0]}</span>
          </div>
          <div className="result-row">
            <span>P2</span>
            <span>{result.scores[1]}</span>
          </div>
        </div>
        <div className={result.winner === "draw" ? "draw" : "winner"}>
          {result.winner === "draw"
            ? "DRAW"
            : result.winner === 0
              ? "P1 WINS"
              : "P2 WINS"}
        </div>
        <div className="result-outcome">{outcome}</div>
        {newBest && <div className="new-record">🏆 NEW BEST!</div>}
        <div className="best">Best: {best}</div>
        {isOwner && (
          <div className="btn-row host-actions">
            <button
              className="btn-primary"
              type="button"
              onClick={(event) => {
                event.currentTarget.blur();
                actions.rematch();
              }}
            >
              REMATCH
            </button>
            <button
              className="btn-ghost"
              type="button"
              onClick={(event) => {
                event.currentTarget.blur();
                actions.resetSeats();
              }}
            >
              BACK TO LOBBY
            </button>
          </div>
        )}
        {!isOwner && (
          <div className="waiting">
            Waiting for the host to start the next round…
          </div>
        )}
        {isSpectator && (
          <div className="spectator-note">Spectator — you are watching.</div>
        )}
      </div>
    );
  }

  return null;
}