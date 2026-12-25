import type { PictureMode, Pictures } from "../../../shared/types.ts";

type Props = { pictures: Pictures; error?: string; onChoose: (mode: PictureMode) => void };

const options: { mode: PictureMode; name: string }[] = [
  { mode: "stub", name: "Заглушки" },
  { mode: "real", name: "Справжні" },
];

export function PictureSwitch({ pictures: { mode, realAvailable }, error, onChoose }: Props) {
  const hint = !realAvailable
    ? "Для справжніх потрібен ключ OpenAI"
    : mode === "real"
      ? "Малює AI, приблизно $0.014 за картинку"
      : "Випадкові фото, не за описом. Безкоштовно";
  return (
    <div className="pictures">
      <p className={error ? "error-text" : undefined} aria-live="polite">
        {error ?? hint}
      </p>
      <div className="switch" role="group" aria-label="Які картинки генерувати">
        {options.map((option) => (
          <button
            key={option.mode}
            aria-pressed={option.mode === mode}
            disabled={option.mode === "real" && !realAvailable}
            onClick={() => option.mode !== mode && onChoose(option.mode)}
          >
            {option.name}
          </button>
        ))}
      </div>
    </div>
  );
}
