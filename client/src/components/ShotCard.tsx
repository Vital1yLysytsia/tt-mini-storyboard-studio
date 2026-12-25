import { useRef, useState, type CSSProperties } from "react";
import type { Shot, Take } from "../../../shared/types.ts";
import {
  activeTake,
  fillLevel,
  isReady,
  stateNames,
  stateOf,
  takeMessage,
} from "../logic/board.ts";
import { formatNumber } from "../logic/words.ts";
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

const DOUBLE_CLICK_MS = 500;

export function ShotCard(props: Props) {
  const { shot, shown, queue, now, inWork, speaker, error, unsaved, onOpen, onChoose, onApprove, onGenerate } = props;
  const state = stateOf(shot);
  const active = activeTake(shot);
  const picture = shown && isReady(shown) ? shown : undefined;
  const message = shown && !isReady(shown) && takeMessage(shown, queue, now, inWork);
  const level = shown?.status === "generating" ? fillLevel(shown.startedAt, now) : 0;
  // Рамка й позначка описують дубль, який на екрані, а не шот загалом.
  const view = !shown ? "new" : shown.id === shot.approvedTakeId ? "approved" : shown.status;

  // Після «Апрув» на його місце стає «Згенерувати ще раз»: другий клік подвійного не має її натиснути.
  const approvedAt = useRef(0);
  // Галочка малюється лише у відповідь на натискання, а не щоразу, коли відкривається дошка.
  const [fresh, setFresh] = useState(false);
  const generate = () => {
    if (Date.now() - approvedAt.current > DOUBLE_CLICK_MS) onGenerate();
  };
  const approve = (takeId: string) => {
    approvedAt.current = Date.now();
    setFresh(true);
    onApprove(takeId);
  };
  const choose = (takeId: string) => {
    setFresh(false);
    onChoose(takeId);
  };

  return (
    <article aria-label={`Шот ${shot.n}, ${stateNames[state].toLowerCase()}`}>
      <div className={`frame ${view}`} style={{ "--level": `${level}%` } as CSSProperties}>
        {picture && (
          <button className="frame-open" onClick={onOpen} aria-label={`Відкрити шот ${shot.n}`}>
            <Picture key={picture.id} src={picture.imageUrl} alt="" />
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
        {shown && shot.takes.length > 1 && shot.takes.some(isReady) && (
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
      <div className="card-actions">
        {picture && shot.approvedTakeId !== picture.id && (
          <button className="b b1" onClick={() => approve(picture.id)}>
            Апрув
          </button>
        )}
        {!active && (
          <button className={picture ? "b b3" : "b b2"} onClick={generate}>
            {state === "new" ? "Згенерувати" : "Згенерувати ще раз"}
          </button>
        )}
        {active && active !== shown && (
          <p>{active.status === "generating" ? "Новий дубль генерується" : "Новий дубль у черзі"}</p>
        )}
      </div>
    </article>
  );
}
