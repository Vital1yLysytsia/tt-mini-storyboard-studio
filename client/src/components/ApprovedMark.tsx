import { Icon } from "./Icon.tsx";

type Props = { fresh?: boolean; label: string; onUndo: () => void };

export const ApprovedMark = ({ fresh, label, onUndo }: Props) => (
  <div className={fresh ? "approved-mark fresh" : "approved-mark"}>
    <span>
      <Icon name="approved" size={18} width={2.2} />
      Затверджено
    </span>
    {/* Другий клік подвійного натискання на «Затвердити» не має одразу все скасувати. */}
    <button onClick={(e) => e.detail < 2 && onUndo()} aria-label={label} title="Зняти затвердження">
      <Icon name="close" size={14} />
    </button>
  </div>
);
