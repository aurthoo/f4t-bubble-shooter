import { useEffect, useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import "./App.css";
import BubbleShooter from "./components/BubbleShooter";
import { Lobby } from "./components/Lobby";
import { useFree4TalkStore } from "./store/free4talkStore";
import { useGameStore } from "./store/gameStore";
import { useMultiplayerSession } from "./hooks/useMultiplayerSession";
import {
  selectFullRoster,
  selectSessionUiVersion,
  useSessionStore,
} from "./store/sessionStore";

function App() {
  const best = useGameStore((state) => state.best);
  const displayMode = useFree4TalkStore((state) => state.displayMode);
  const handshake = useSessionStore((state) => state.handshake);
  const error = useSessionStore((state) => state.error);
  const { worldRef, onFrame, getRenderWorld, getRenderBufferDepth, actions } =
    useMultiplayerSession();
  const participants = useSessionStore(useShallow(selectFullRoster));
  const sessionUiVersion = useSessionStore(selectSessionUiVersion);
  const lobbySession = useMemo(
    () =>
      sessionUiVersion.startsWith("lobby|")
        ? useSessionStore.getState().session
        : null,
    [sessionUiVersion],
  );
  const mySeat = useSessionStore((state) => state.mySeat);
  const isOwner = useSessionStore((state) => state.isOwner);
  const isSpectator = useSessionStore((state) => state.isSpectator);
  const meId = useSessionStore((state) => state.me?.id ?? null);

  useEffect(() => {
    // Sync game best score to Free4Talk store
    useFree4TalkStore.getState().setMyBestScore(best);
  }, [best]);

  useEffect(() => {
    // The app must be silent while the room window is minimized.
    if (displayMode === "MINIMIZED") {
      useGameStore.getState().setMuted(true);
    }
  }, [displayMode]);

  const showLobby =
    handshake === "connecting" ||
    handshake === "host-lost" ||
    handshake === "error" ||
    sessionUiVersion.startsWith("lobby|");

  if (showLobby) {
    return (
      <Lobby
        participants={participants}
        session={lobbySession?.kind === "LOBBY" ? lobbySession : null}
        mySeat={mySeat}
        isOwner={isOwner}
        isSpectator={isSpectator}
        meId={meId}
        handshake={handshake}
        error={error}
        actions={{
          join: actions.join,
          setReady: actions.setReady,
          start: actions.start,
          resetSeats: actions.resetSeats,
        }}
      />
    );
  }

  return (
    <>
      <main>
        <BubbleShooter
          worldRef={worldRef}
          onFrame={onFrame}
          getRenderWorld={getRenderWorld}
          getRenderBufferDepth={getRenderBufferDepth}
          actions={actions}
        />
      </main>
      <div className="footer">Made by Aurtho · v1.1.4</div>
    </>
  );
}

export default App;
