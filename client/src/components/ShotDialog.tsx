import { useState } from "react";
import type { Character, Shot, Take } from "../../../shared/types.ts";
import { isReady, isStale, isStub, takeMessage } from "../logic/board.ts";
import type { Drafts } from "../useDrafts.ts";
import { ApprovedMark } from "./ApprovedMark.tsx";
import { Fill } from "./Fill.tsx";
import { Icon } from "./Icon.tsx";
import { Offline } from "./Offline.tsx";
import { Picture } from "./Picture.tsx";
import { ShotForm } from "./ShotForm.tsx";
import { useModal } from "./useModal.ts";

type Props = {
  shot: Shot;
  characters: Character[];
  queue: string[];
  now: number;
  inWork: boolean;
  live: boolean;
  drafts: Drafts;
  error?: string;
  prev?: string;
  next?: string;
  onGo: (shotId: string) => void;
  onApprove: (takeId: string) => void;
  onUnapprove: (takeId: string) => void;
  onGenerate: () => void;
  onClose: () => void;
};

export function ShotDialog(props: Props) {
  const { shot, characters, queue, now, inWork, live, drafts, error, prev, next, onGo, onApprove, onUnapprove, onGenerate } = props;
  const ref = useModal();

  const go = (id?: string) => {
    if (!id) return;
    void drafts.flush(shot.id);
    onGo(id);
  };
  const close = () => {
    void drafts.flush(shot.id);
    props.onClose();
  };

  return (
    <dialog ref={ref} className="overlay" aria-labelledby="shot-title" onClose={close}>
      <section className="sheet">
        <header className="sheet-head">
          <h2 id="shot-title" aria-live="polite">
            Шот {shot.n}
          </h2>
          <button className="b b3 square" disabled={!prev} onClick={() => go(prev)} aria-label="Попередній шот">
            <Icon name="back" size={20} />
          </button>
          <button className="b b3 square" disabled={!next} onClick={() => go(next)} aria-label="Наступний шот">
            <Icon name="forward" size={20} />
          </button>
          <button className="b b2" onClick={() => ref.current?.close()}>
            Закрити
          </button>
        </header>
        <div className="dlg">
          <ShotForm
            key={shot.id}
            shot={shot}
            characters={characters}
            live={live}
            drafts={drafts}
            error={error}
            onGenerate={onGenerate}
          />
          <div>
            <h3>{takesTitle(shot)}</h3>
            {shot.takes.length > 0 && (
              <ol className="take-list">
                {shot.takes.map((take, i) => (
                  <TakeTile
                    key={take.id}
                    shot={shot}
                    take={take}
                    number={i + 1}
                    queue={queue}
                    now={now}
                    inWork={inWork}
                    onApprove={() => onApprove(take.id)}
                    onUnapprove={() => onUnapprove(take.id)}
                  />
                ))}
              </ol>
            )}
            <ShotInfo shot={shot} characters={characters} />
          </div>
        </div>
      </section>
      {!live && <Offline />}
    </dialog>
  );
}

function takesTitle(shot: Shot): string {
  if (!shot.takes.length) return "Дублів ще немає";
  const approved = shot.takes.findIndex((t) => t.id === shot.approvedTakeId);
  if (approved >= 0) return `Дубль ${approved + 1} затверджено`;
  return shot.takes.filter(isReady).length > 1 ? "Обери найкращий дубль" : "Дублі";
}

type TileProps = {
  shot: Shot;
  take: Take;
  number: number;
  queue: string[];
  now: number;
  inWork: boolean;
  onApprove: () => void;
  onUnapprove: () => void;
};

function TakeTile({ shot, take, number, queue, now, inWork, onApprove, onUnapprove }: TileProps) {
  const [fresh, setFresh] = useState(false);
  const approved = take.id === shot.approvedTakeId;
  const message = !isReady(take) && takeMessage(take, queue, now, inWork);
  return (
    <li>
      <div className={`frame ${approved ? "approved ring" : take.status}`}>
        <Fill take={take} now={now} />
        {isReady(take) && <Picture src={take.imageUrl} alt={`Дубль ${number}: ${take.source.action}`} />}
        {message && (
          <div className="message">
            <b className={take.status === "failed" ? "message-text" : "message-number"}>{message.head}</b>
            <span className="message-hint">{message.hint}</span>
          </div>
        )}
        {isStub(take) ? (
          <span className="stale">Заглушка, не за описом</span>
        ) : (
          isStale(shot, take) && <span className="stale">За старим описом</span>
        )}
      </div>
      <p>Дубль {number}</p>
      {approved ? (
        <ApprovedMark fresh={fresh} label={`Зняти затвердження, дубль ${number}`} onUndo={onUnapprove} />
      ) : (
        isReady(take) && (
          <button
            className="b b1"
            onClick={() => {
              setFresh(true);
              onApprove();
            }}
            aria-label={`Затвердити, дубль ${number}`}
          >
            Затвердити
          </button>
        )
      )}
    </li>
  );
}

function ShotInfo({ shot, characters }: { shot: Shot; characters: Character[] }) {
  const nameOf = (id: string) => characters.find((c) => c.id === id)?.name ?? id;
  const rows = [
    ["Де", shot.setting],
    ["План", shot.framing],
    ["У кадрі", [...shot.characters.map(nameOf), ...shot.extras].join(", ")],
    ["Одяг", shot.outfits.map((o) => `${nameOf(o.character)}: ${o.outfit}`).join("; ")],
  ].filter(([, value]) => value);
  return (
    <dl className="info">
      {rows.map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
