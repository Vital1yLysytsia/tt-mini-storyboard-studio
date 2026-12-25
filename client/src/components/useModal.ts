import { useEffect, useRef } from "react";

/** Рідне модальне вікно: Esc закриває, фокус сам повертається на кнопку, яка його відкрила. */
export function useModal() {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  return ref;
}
