import { BoardScreen } from "./components/BoardScreen.tsx";
import { Offline } from "./components/Offline.tsx";
import { SceneScreen } from "./components/SceneScreen.tsx";
import { useBoard } from "./useBoard.ts";

export function App() {
  const { board, connection, send } = useBoard();
  const live = connection === "live";

  if (!board) {
    return (
      <main className="page">
        <p className="brand">Storyboard Studio</p>
        <p className="muted" role="status">
          {connection === "offline" ? "Немає зв’язку. Дошка відкриється сама, щойно він з’явиться." : "Відкриваємо дошку…"}
        </p>
      </main>
    );
  }

  return (
    <>
      {board.scene.status === "ready" ? (
        <BoardScreen board={board} title={board.scene.title} live={live} send={send} />
      ) : (
        <SceneScreen scene={board.scene} characters={board.characters} send={send} />
      )}
      {!live && <Offline />}
    </>
  );
}
