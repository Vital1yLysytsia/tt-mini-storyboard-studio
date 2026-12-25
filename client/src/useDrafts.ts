import { useCallback, useEffect, useRef, useState } from "react";
import type { Shot } from "../../shared/types.ts";
import { editShot } from "./api.ts";
import { checkEdits, type Draft } from "./logic/edits.ts";
import type { Send } from "./useBoard.ts";
import { useStored } from "./useStored.ts";

const PAUSE_MS = 600;

type Options = { shots: Shot[]; live: boolean; send: Send; nameOf: (id: string) => string };

/**
 * Правки, яких сервер ще не має. Зберігаються самі після паузи в наборі.
 * Живуть окремо від вікна шота, тому не губляться, коли його закрили, зник зв'язок чи оновили сторінку.
 */
export function useDrafts({ shots, live, send, nameOf }: Options) {
  const [drafts, setDrafts] = useStored<Record<string, Draft>>("drafts", {});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const latest = useRef({ drafts, shots, nameOf });
  const timers = useRef<Record<string, number>>({});
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    latest.current.shots = shots;
    latest.current.nameOf = nameOf;
  });

  const update = useCallback(
    (next: Record<string, Draft>) => {
      latest.current.drafts = next;
      setDrafts(next);
    },
    [setDrafts],
  );

  const save = useCallback(
    async (id: string): Promise<boolean> => {
      window.clearTimeout(timers.current[id]);
      const draft = latest.current.drafts[id];
      const shot = latest.current.shots.find((s) => s.id === id);
      if (!draft || !shot) return true;

      const { edit, problems } = checkEdits(shot, draft, latest.current.nameOf);
      const sent = Object.keys(edit) as (keyof typeof edit)[];
      if (sent.length) {
        try {
          await send(() => editShot(id, edit));
        } catch (error) {
          setErrors((all) => ({ ...all, [id]: (error as Error).message }));
          return false;
        }
        // Поки зберігали, вона могла друкувати далі: забуваємо лише те, що не змінилося.
        const rest = { ...latest.current.drafts[id] };
        for (const key of sent) if (rest[key] === draft[key]) delete rest[key];
        const { [id]: _, ...others } = latest.current.drafts;
        update(Object.keys(rest).length ? { ...others, [id]: rest } : others);
        setErrors(({ [id]: _, ...all }) => all);
      }
      return !problems.action && !problems.line;
    },
    [send, update],
  );

  /** По одному, щоб старіша правка не прийшла на сервер після новішої. */
  const flush = useCallback(
    (id: string): Promise<boolean> => {
      const result = queue.current.then(() => save(id));
      queue.current = result;
      return result;
    },
    [save],
  );

  const change = useCallback(
    (id: string, patch: Draft) => {
      update({ ...latest.current.drafts, [id]: { ...latest.current.drafts[id], ...patch } });
      setErrors(({ [id]: _, ...all }) => all);
      window.clearTimeout(timers.current[id]);
      timers.current[id] = window.setTimeout(() => void flush(id), PAUSE_MS);
    },
    [flush, update],
  );

  // Зв'язок з'явився (або сторінку відкрили знову): досилаємо те, що лишилось.
  useEffect(() => {
    if (live) for (const id of Object.keys(latest.current.drafts)) void flush(id);
  }, [live, flush]);

  const clear = useCallback(() => update({}), [update]);

  /** Є правки, які самі не збережуться: вона має про це знати. */
  const isStuck = (shot: Shot): boolean => {
    const draft = drafts[shot.id];
    if (!draft) return false;
    const { problems } = checkEdits(shot, draft, nameOf);
    return Boolean(errors[shot.id] || problems.action || problems.line);
  };

  return { drafts, errors, change, flush, clear, isStuck };
}

export type Drafts = ReturnType<typeof useDrafts>;
