import { useCallback, useState } from "react";

/** useState, який переживає перезавантаження сторінки: набране не має губитися. */
export function useStored<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    const saved = sessionStorage.getItem(key);
    return saved === null ? initial : (JSON.parse(saved) as T);
  });
  const store = useCallback(
    (next: T) => {
      sessionStorage.setItem(key, JSON.stringify(next));
      setValue(next);
    },
    [key],
  );
  return [value, store] as const;
}
