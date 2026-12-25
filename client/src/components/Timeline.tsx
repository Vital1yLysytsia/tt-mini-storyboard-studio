import type { Shot } from "../../../shared/types.ts";
import { activeTake, stateNames, stateOf } from "../logic/board.ts";
import { Fill } from "./Fill.tsx";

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
      return (
        <button
          key={shot.id}
          className={`segment ${state}`}
          style={{ flexGrow: shot.duration }}
          aria-label={label}
          title={label}
          onClick={() => onOpen(shot.id)}
        >
          {active && !again && <Fill key={active.id} take={active} now={now} />}
          <span>{shot.n}</span>
          {again && (
            <i className="segment-take">
              <Fill key={again.id} take={again} now={now} />
            </i>
          )}
        </button>
      );
    })}
  </nav>
);
