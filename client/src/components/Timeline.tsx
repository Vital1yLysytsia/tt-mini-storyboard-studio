import type { CSSProperties } from "react";
import type { Shot } from "../../../shared/types.ts";
import { activeTake, fillLevel, stateNames, stateOf } from "../logic/board.ts";

type Props = { shots: Shot[]; now: number; onOpen: (id: string) => void };

/** Сцена як смужка: ширина – тривалість шота, колір – його стан. */
export const Timeline = ({ shots, now, onOpen }: Props) => (
  <nav className="timeline" aria-label="Шоти сцени">
    {shots.map((shot) => {
      const state = stateOf(shot);
      const active = activeTake(shot);
      // Готова картинка вже є, а поруч робиться ще один дубль: колір лишаємо, хід роботи показує лінія внизу.
      const again = active && active.status !== state ? active : undefined;
      const label = [
        `Шот ${shot.n}`,
        stateNames[state].toLowerCase(),
        again && `новий дубль ${stateNames[again.status].toLowerCase()}`,
      ]
        .filter(Boolean)
        .join(", ");
      const level = active?.status === "generating" ? fillLevel(active.startedAt, now) : 0;
      return (
        <button
          key={shot.id}
          className={`segment ${state}`}
          style={{ flexGrow: shot.duration, "--level": `${level}%` } as CSSProperties}
          aria-label={label}
          title={label}
          onClick={() => onOpen(shot.id)}
        >
          <span>{shot.n}</span>
          {again && <i className="segment-take" />}
        </button>
      );
    })}
  </nav>
);
