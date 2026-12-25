import { useCallback, useEffect, useRef, useState } from "react";
import { routes } from "../../shared/api.ts";
import { Board } from "../../shared/types.ts";

const RETRY_MS = 2000;

export type Send = (request: () => Promise<Board>) => Promise<Board>;

/** Жива дошка: перша подія приносить її цілком, далі приходить кожна зміна. */
export function useBoard() {
  const [board, setBoard] = useState<Board | null>(null);
  const [connection, setConnection] = useState<"connecting" | "live" | "offline">("connecting");
  const revision = useRef(0);

  const show = useCallback((next: Board) => {
    revision.current += 1;
    setBoard(next);
  }, []);

  useEffect(() => {
    let source: EventSource | undefined;
    let timer: number | undefined;

    const connect = () => {
      source?.close();
      source = new EventSource(routes.events);
      source.onmessage = (event: MessageEvent<string>) => {
        try {
          show(Board.parse(JSON.parse(event.data)));
          setConnection("live");
        } catch (error) {
          console.error(error);
          lost();
        }
      };
      source.onerror = lost;
    };
    // Після відповіді з помилкою браузер сам більше не пробує, тому з'єднуємось заново самі.
    const lost = () => {
      source?.close();
      setConnection("offline");
      window.clearTimeout(timer);
      timer = window.setTimeout(connect, RETRY_MS);
    };

    connect();
    return () => {
      source?.close();
      window.clearTimeout(timer);
    };
  }, [show]);

  /**
   * Відповідь показуємо, лише якщо за час запиту не прийшло нічого новішого.
   * Інакше вона могла б відкотити дошку, а сама зміна однаково прийде подією.
   */
  const send = useCallback<Send>(
    async (request) => {
      const before = revision.current;
      const reply = await request();
      if (revision.current === before) show(reply);
      return reply;
    },
    [show],
  );

  return { board, connection, send };
}
