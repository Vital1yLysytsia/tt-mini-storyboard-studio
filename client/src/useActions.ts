import { useCallback, useRef, useState } from "react";

/** Запускає дії: другий клік по тій самій кнопці нічого не робить, а помилка лишається поруч із нею. */
export function useActions() {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const running = useRef(new Set<string>());

  /** place – де показати помилку (id шота чи назва кнопки), name – сама дія. */
  const run = useCallback(async (place: string, name: string, action: () => Promise<unknown>) => {
    const key = `${place}/${name}`;
    if (running.current.has(key)) return;
    running.current.add(key);
    setErrors(({ [place]: _, ...rest }) => rest);
    try {
      await action();
    } catch (error) {
      setErrors((all) => ({ ...all, [place]: (error as Error).message }));
    } finally {
      running.current.delete(key);
    }
  }, []);

  const clearErrors = useCallback(() => setErrors({}), []);

  return { errors, run, clearErrors };
}
