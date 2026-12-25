import { useState, type CSSProperties } from "react";
import type { Take } from "../../../shared/types.ts";
import { fillLevel } from "../logic/board.ts";

/**
 * Заповнення, поки дубль генерується. Для кожного дубля своє, тому потрібен key.
 * Коли дубль готовий, доходить до краю і лишається тлом, доки не проявиться картинка.
 */
export function Fill({ take, now }: { take: Take; now: number }) {
  const [watched] = useState(take.status !== "ready");
  if (!watched || (take.status !== "generating" && take.status !== "ready")) return null;
  const level = take.status === "ready" ? 100 : fillLevel(take.startedAt, now);
  return <i className="fill" style={{ "--level": level / 100 } as CSSProperties} />;
}
