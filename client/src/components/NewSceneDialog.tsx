import type { Shot } from "../../../shared/types.ts";
import { shotsCount } from "../logic/words.ts";
import { useModal } from "./useModal.ts";

type Props = { shots: Shot[]; error?: string; onConfirm: () => void; onClose: () => void };

export function NewSceneDialog({ shots, error, onConfirm, onClose }: Props) {
  const ref = useModal();
  return (
    <dialog ref={ref} className="overlay" aria-labelledby="new-scene-title" onClose={onClose}>
      <section className="sheet ask">
        <h2 id="new-scene-title">Почати нову сцену?</h2>
        <p>Ця дошка зникне назавжди: {shotsCount(shots.length)} разом з усіма дублями.</p>
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        <div className="row">
          <button className="b b2" onClick={() => ref.current?.close()}>
            Лишити цю
          </button>
          <button className="b b1" onClick={onConfirm}>
            Почати нову
          </button>
        </div>
      </section>
    </dialog>
  );
}
