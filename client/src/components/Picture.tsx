import { useState } from "react";

type Props = { src: string; alt: string; hidden?: boolean };

/** Місце під картинку вже зайняте рамкою, тому вона лише проявляється. Для нової адреси потрібен новий key. */
export function Picture({ src, alt, hidden = false }: Props) {
  const [state, setState] = useState<"loading" | "loaded" | "broken">("loading");

  if (state === "broken") {
    if (hidden) return null;
    return (
      <span className="message">
        <b className="message-text">Картинка не відкрилась</b>
        <span className="message-hint">Дубль на місці. Онови сторінку</span>
      </span>
    );
  }
  return (
    <img
      className={`picture ${state}`}
      src={src}
      alt={alt}
      hidden={hidden}
      onLoad={() => setState("loaded")}
      onError={() => setState("broken")}
    />
  );
}
