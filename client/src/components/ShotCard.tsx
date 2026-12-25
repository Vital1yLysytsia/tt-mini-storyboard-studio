import { useState } from "react";
import type { Shot, Take } from "../../../shared/types.ts";
import {
  activeTake,
  isReady,
  stateNames,
  stateOf,
  takeMessage,
} from "../logic/board.ts";
import { formatNumber } from "../logic/words.ts";
import { Fill } from "./Fill.tsx";
import { Icon } from "./Icon.tsx";
import { Picture } from "./Picture.tsx";
import { TakeSwitch } from "./TakeSwitch.tsx";

type Props = {
  shot: Shot;
  shown: Take | undefined;
  queue: string[];
  now: number;
  inWork: boolean;
  speaker: string | null;
  error?: string;
  unsaved: boolean;
  onOpen: () => void;
  onChoose: (takeId: string) => void;
  onApprove: (takeId: string) => void;
  onGenerate: () => void;
};

export function ShotCard(props: Props) {
  const { shot, shown, queue, now, inWork, speaker, error, unsaved, onOpen, onChoose, onApprove, onGenerate } = props;
  const state = stateOf(shot);
  const active = activeTake(shot);
  const picture = shown && isReady(shown) ? shown : undefined;
  const message = shown && !isReady(shown) && takeMessage(shown, queue, now, inWork);
  // Рамка й позначка описують дубль, який на екрані, а не шот загалом.
  const view = !shown ? "new" : shown.id === shot.approvedTakeId ? "approved" : shown.status;

  // Галочка малюється лише у відповідь на натискання, а не щоразу, коли відкривається дошка.
  const [fresh, setFresh] = useState(false);
  const approve = (takeId: string) => {
    setFresh(true);
    onApprove(takeId);
  };
  const choose = (takeId: string) => {
    setFresh(false);
    onChoose(takeId);
  };

  const ready = shot.takes.filter(isReady);
  const generate = (
    <button className={picture ? "b b3" : "b b2"} onClick={onGenerate}>
      {state === "new" ? "Згенерувати" : "Згенерувати ще раз"}
    </button>
  );

  return (
    <article className="card" aria-label={`Шот ${shot.n}, ${stateNames[state].toLowerCase()}`}>
      <div className={`frame ${view}`}>
        {shown && <Fill key={shown.id} take={shown} now={now} />}
        {/* Усі картинки вже на місці, видно одну: інакше після кожного перемикання рамка блимала б порожньою. */}
        {ready.length > 0 && (
          <button className="frame-open" onClick={onOpen} hidden={!picture} aria-label={`Відкрити шот ${shot.n}`}>
            {ready.map((take) => (
              <Picture key={take.id} src={take.imageUrl} alt="" hidden={take !== picture} />
            ))}
          </button>
        )}
        {message && (
          <div className="message">
            <b className={view === "failed" ? "message-text" : "message-number"}>{message.head}</b>
            <span className="message-hint">{message.hint}</span>
          </div>
        )}
        {view === "new" ? (
          <div className="message">
            <b className="message-new">{shot.n}</b>
            <span className="message-hint">ще без картинки</span>
          </div>
        ) : (
          <span className={`badge ${view}${fresh ? " fresh" : ""}`}>
            <Icon name={view} size={14} width={2.2} />
            {stateNames[view]}
          </span>
        )}
        {shown && shot.takes.length > 1 && ready.length > 0 && (
          <TakeSwitch shot={shot} shown={shown} onChoose={choose} />
        )}
      </div>

      <div className="card-head">
        <h2>Шот {shot.n}</h2>
        <span>{formatNumber(shot.duration)} с</span>
        <button className="b b3 square" onClick={onOpen} aria-label={`Змінити шот ${shot.n}`}>
          <Icon name="edit" size={18} width={1.5} />
        </button>
      </div>
      <div className="card-text">
        {error || unsaved ? (
          <p className="error-text" role="alert">
            {error ?? "Останні правки ще не збережено. Відкрий шот, щоб побачити чому."}
          </p>
        ) : (
          <>
            <p className={shot.line ? "cut-2" : "cut-5"}>{shot.action}</p>
            {shot.line && (
              <p className="cut-3 said">
                <b>{speaker}:</b> {shot.line.text}
              </p>
            )}
          </>
        )}
      </div>
      {/* Два рядки, у кожного своє місце: після «Затвердити» інша кнопка не має опинитися під пальцем. */}
      <div className="card-actions">
        {ready.length === 0 ? (
          !active && generate
        ) : (
          <>
            <div>
              {picture &&
                (view === "approved" ? (
                  <p className="done">
                    <Icon name="approved" size={18} width={2.2} />
                    Затверджено
                  </p>
                ) : (
                  <button className="b b1" onClick={() => approve(picture.id)}>
                    Затвердити
                  </button>
                ))}
            </div>
            <div>
              {!active && generate}
              {active && active !== shown && (
                <p>{active.status === "generating" ? "Новий дубль генерується" : "Новий дубль у черзі"}</p>
              )}
            </div>
          </>
        )}
      </div>
    </article>
  );
}
