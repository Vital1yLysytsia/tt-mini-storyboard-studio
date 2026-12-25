import { useState } from "react";
import { MAX_DURATION, MIN_DURATION } from "../../../shared/rules.ts";
import type { Character, Shot } from "../../../shared/types.ts";
import { activeTake } from "../logic/board.ts";
import { checkEdits, lineHint, type Draft } from "../logic/edits.ts";
import { formatNumber } from "../logic/words.ts";
import type { Drafts } from "../useDrafts.ts";
import { Icon } from "./Icon.tsx";

type Props = { shot: Shot; characters: Character[]; live: boolean; drafts: Drafts; error?: string; onGenerate: () => void };

export function ShotForm({ shot, characters, live, drafts, error, onGenerate }: Props) {
  // Набране в полях. Живе, поки шот відкрито, тому подія з сервера не перепише те, що вона друкує.
  const [typed, setTyped] = useState<Draft>(() => drafts.drafts[shot.id] ?? {});
  // Хто говорить, відомо з опису. Якщо репліки не було, даємо обрати.
  const [knownSpeaker] = useState(shot.line?.speaker ?? typed.line?.speaker);

  // Куди котиться цифра тривалості. До першого натискання вона стоїть.
  const [roll, setRoll] = useState<"up" | "down">();

  const nameOf = (id: string) => characters.find((c) => c.id === id)?.name ?? id;
  const action = typed.action ?? shot.action;
  const duration = typed.duration ?? shot.duration;
  const line = typed.line ?? shot.line;
  const speaker = line?.speaker ?? knownSpeaker ?? shot.characters[0] ?? characters[0]?.id;
  const { problems } = checkEdits(shot, typed, nameOf);
  const active = activeTake(shot);
  const saveError = drafts.errors[shot.id];

  const change = (patch: Draft) => {
    setTyped((all) => ({ ...all, ...patch }));
    drafts.change(shot.id, patch);
  };

  return (
    <div className="form">
      <div>
        <label htmlFor="action">Що відбувається</label>
        <textarea
          id="action"
          value={action}
          aria-invalid={Boolean(problems.action)}
          aria-describedby={problems.action && "action-problem"}
          onChange={(e) => change({ action: e.target.value })}
        />
        {problems.action && (
          <p id="action-problem" className="hint error-text" role="alert">
            {problems.action}
          </p>
        )}
      </div>

      {speaker && (
        <div>
          <div className="line-label">
            <label htmlFor="line">Що каже{knownSpeaker && ` ${nameOf(knownSpeaker)}`}</label>
            {!knownSpeaker && (
              <span className="select">
                <select
                  aria-label="Хто каже"
                  value={speaker}
                  onChange={(e) => change({ line: { speaker: e.target.value, text: line?.text ?? "" } })}
                >
                  {characters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <Icon name="down" size={14} />
              </span>
            )}
          </div>
          <textarea
            id="line"
            value={line?.text ?? ""}
            aria-invalid={Boolean(problems.line)}
            aria-describedby="line-hint"
            onChange={(e) => change({ line: { speaker, text: e.target.value } })}
          />
          <p id="line-hint" className={problems.line ? "hint error-text" : "hint"} aria-live="polite">
            {lineHint(line?.text ?? "", duration, nameOf(speaker))}
          </p>
        </div>
      )}

      <div className="duration" role="group" aria-label="Тривалість">
        <span>Тривалість</span>
        <button
          className="b b2 square"
          disabled={duration <= MIN_DURATION}
          aria-label="На секунду менше"
          onClick={() => {
            setRoll("down");
            change({ duration: Math.max(MIN_DURATION, duration - 1) });
          }}
        >
          −
        </button>
        <output>
          <span key={duration} className={roll && `roll-${roll}`}>
            {formatNumber(duration)} с
          </span>
        </output>
        <button
          className="b b2 square"
          disabled={duration >= MAX_DURATION}
          aria-label="На секунду більше"
          onClick={() => {
            setRoll("up");
            change({ duration: Math.min(MAX_DURATION, duration + 1) });
          }}
        >
          +
        </button>
      </div>

      <div>
        <button
          className="b b2 wide"
          disabled={Boolean(active || problems.action || problems.line)}
          onClick={onGenerate}
        >
          {active?.status === "generating"
            ? "Новий дубль генерується"
            : active
              ? "Новий дубль у черзі"
              : shot.takes.length
                ? "Згенерувати ще раз"
                : "Згенерувати"}
        </button>
        {error || saveError ? (
          <p className="hint error-text" role="alert">
            {error ?? `Правки поки не збережено. ${live ? saveError : "Збережуться самі, щойно з’явиться зв’язок."}`}
          </p>
        ) : (
          <p className="hint">
            {problems.action || problems.line
              ? "Щойно виправиш, правки збережуться самі."
              : "Правки зберігаються самі й підуть у новий дубль. Старі дублі лишаться."}
          </p>
        )}
      </div>
    </div>
  );
}
