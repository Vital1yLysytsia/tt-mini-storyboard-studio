import { useEffect } from "react";
import type { Character, Scene } from "../../../shared/types.ts";
import { splitScene } from "../api.ts";
import { EXAMPLE_SCENE } from "../example.ts";
import { problemsTitle, splitProblem } from "../logic/board.ts";
import { capitalize } from "../logic/words.ts";
import { useActions } from "../useActions.ts";
import type { Send } from "../useBoard.ts";
import { useStored } from "../useStored.ts";
import { Icon } from "./Icon.tsx";

type Props = { scene: Exclude<Scene, { status: "ready" }>; characters: Character[]; send: Send };

const titles = {
  empty: ["Встав сцену, з якої почнемо", "AI поділить її на короткі шоти по 2–6 секунд."],
  splitting: ["Ділимо сцену на шоти", "Зазвичай це до пів хвилини. Текст уже збережено."],
  failed: ["Сцену не вдалося розділити", "Нижче видно, що завадило і що можна зробити."],
} as const;

export function SceneScreen({ scene, characters, send }: Props) {
  // null – вона ще нічого не міняла, показуємо текст із сервера.
  const [typed, setTyped] = useStored<string | null>("scene", null);
  const { errors, run } = useActions();
  const { status } = scene;
  const busy = status === "splitting";
  const saved = status === "empty" ? "" : scene.text;
  const text = busy ? saved : (typed ?? saved);
  const [title, subtitle] = titles[status];

  useEffect(() => {
    if (busy) setTyped(null);
  }, [busy, setTyped]);

  const split = () => run("scene", "split", () => send(() => splitScene(text)));
  const error = errors.scene && (
    <p className="error-text" role="alert">
      {errors.scene}
    </p>
  );

  return (
    <main className="page">
      <p className="brand">Storyboard Studio</p>
      <div className="two">
        <section>
          <div aria-live="polite">
            <h1>{title}</h1>
            <p className="subtitle">{subtitle}</p>
          </div>
          <label htmlFor="scene">Текст сцени</label>
          <textarea
            id="scene"
            className="scene-text"
            value={text}
            disabled={busy}
            placeholder="INT. ROOFTOP RESTAURANT — EVENING…"
            onChange={(e) => setTyped(e.target.value)}
          />

          {status === "empty" && (
            <>
              <div className="row scene-actions">
                <button className="b b1" onClick={split} disabled={!text.trim()}>
                  Розділити на шоти
                </button>
                <button className="b b3" onClick={() => setTyped(EXAMPLE_SCENE)}>
                  Підставити приклад
                </button>
              </div>
              {error}
            </>
          )}
          {status === "splitting" && <Steps current={scene.step === "checking" ? 2 : 1} />}
          {status === "failed" && (
            <div className="problems">
              <h2>{problemsTitle(scene.problems)}</h2>
              {scene.problems.every((p) => p.shot !== null) && <p>AI вже пробував виправити це сам. Заважає ось що:</p>}
              <ul>
                {scene.problems.map((problem, i) => {
                  const { lead, rest } = splitProblem(problem);
                  return (
                    <li key={i}>
                      <b>{lead}</b> {rest}
                      {problem.quote && <q>{problem.quote}</q>}
                    </li>
                  );
                })}
              </ul>
              <div className="row">
                <button className="b b1" onClick={split} disabled={!text.trim()}>
                  Спробувати ще раз
                </button>
                <span>або зміни текст вище, він нікуди не зник</span>
              </div>
              {error}
            </div>
          )}
        </section>

        <aside>
          <h2>Хто в сцені</h2>
          <ul className="cast">
            {characters.map((c) => (
              <li key={c.id}>
                <span className="initial" aria-hidden="true">
                  {c.name[0]}
                </span>
                <div>
                  <b>{c.name}</b>
                  <p>
                    {c.look}. {capitalize(c.outfit)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </aside>
      </div>

      {status !== "failed" && (
        <>
          <p className="ghosts-title">{busy ? "Шоти з’являться тут" : "Дошка поки порожня. Шоти з’являться тут"}</p>
          <div className="grid ghosts" aria-hidden="true">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className={busy ? "ghost pulse" : "ghost"} />
            ))}
          </div>
        </>
      )}
    </main>
  );
}

function Steps({ current }: { current: number }) {
  return (
    <ol className="steps">
      {["Читаємо сцену", "Ділимо на шоти", "Перевіряємо репліки й тривалість"].map((text, i) => {
        const state = i < current ? "done" : i === current ? "now" : "later";
        return (
          <li key={text} className={state} aria-current={state === "now" ? "step" : undefined}>
            <Icon name={state === "done" ? "approved" : state === "now" ? "generating" : "ready"} size={20} />
            <span>{text}</span>
          </li>
        );
      })}
    </ol>
  );
}
