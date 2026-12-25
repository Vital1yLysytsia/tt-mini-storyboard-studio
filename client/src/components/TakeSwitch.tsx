import type { Shot } from "../../../shared/types.ts";
import { isReady, stateNames, type ReadyTake } from "../logic/board.ts";
import { Icon } from "./Icon.tsx";

type Props = { shot: Shot; shown: ReadyTake; onChoose: (takeId: string) => void };

/** На картку вміщається три кнопки по 44 px. Коли дублів більше, гортаємо їх стрілками. */
const MAX_BUTTONS = 3;

export function TakeSwitch({ shot, shown, onChoose }: Props) {
  if (shot.takes.length > MAX_BUTTONS) {
    const ready = shot.takes.filter(isReady);
    const at = ready.indexOf(shown);
    const step = (by: number, label: string, icon: "back" | "forward") => {
      const take = ready[at + by];
      return (
        <button disabled={!take} aria-label={label} onClick={() => take && onChoose(take.id)}>
          <Icon name={icon} />
        </button>
      );
    };
    return (
      <div className="takes" role="group" aria-label="Дублі">
        {step(-1, "Попередній дубль", "back")}
        <span className="takes-count" aria-live="polite">
          {shot.takes.indexOf(shown) + 1} з {shot.takes.length}
        </span>
        {step(1, "Наступний дубль", "forward")}
      </div>
    );
  }

  return (
    <div className="takes" role="group" aria-label="Дублі">
      {shot.takes.map((take, i) => {
        const approved = take.id === shot.approvedTakeId;
        const status = approved ? "approved" : take.status;
        const label = `Дубль ${i + 1}, ${stateNames[status].toLowerCase()}`;
        return (
          <button
            key={take.id}
            className={status}
            disabled={!isReady(take)}
            aria-pressed={take.id === shown.id}
            aria-label={label}
            title={label}
            onClick={() => onChoose(take.id)}
          >
            {isReady(take) ? i + 1 : <Icon name={take.status} />}
          </button>
        );
      })}
    </div>
  );
}
