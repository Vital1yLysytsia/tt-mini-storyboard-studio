import { useState } from "react";

/** Місце під картинку вже зайняте рамкою, тому вона лише проявляється. Для нової адреси потрібен новий key. */
export function Picture({ src, alt }: { src: string; alt: string }) {
  const [state, setState] = useState<"loading" | "loaded" | "broken">("loading");

  if (state === "broken") {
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
      onLoad={() => setState("loaded")}
      onError={() => setState("broken")}
    />
  );
}
