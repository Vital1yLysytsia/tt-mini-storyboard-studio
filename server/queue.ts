import { MAX_PARALLEL } from "../shared/rules.ts";
import { ShotDraft, type Board, type PictureMode, type Take } from "../shared/types.ts";
import { AiError } from "./ai.ts";
import { pictureProblems, type Generators } from "./generation.ts";
import type { Store } from "./store.ts";

/** Сама черга живе на дошці (дублі зі статусом queued), тому переживає перезапуск. Тут лише ті, що працюють зараз. */
export class Queue {
  private running = new Map<string, AbortController>();

  constructor(
    private store: Store,
    private generators: Generators,
  ) {}

  /** Займає вільні місця. Кликати після кожної зміни черги, зайвий виклик нічого не зламає. */
  fill(): void {
    while (this.running.size < MAX_PARALLEL) {
      const next = oldestQueued(this.store.board);
      if (!next) return;
      void this.run(next.id, next.mode);
    }
  }

  cancelAll(): void {
    for (const controller of this.running.values()) controller.abort();
    this.running.clear();
  }

  private async run(takeId: string, mode: PictureMode): Promise<void> {
    const controller = new AbortController();
    this.running.set(takeId, controller);

    // Знімок саме зараз: правки, зроблені під час очікування, вже враховано. Parse відкидає дублі й затвердження.
    const source = ShotDraft.parse(this.store.board.shots.find((shot) => shot.takes.some((take) => take.id === takeId)));
    const startedAt = new Date().toISOString();
    this.replace(takeId, (take) => (take.status === "queued" ? { ...take, status: "generating", startedAt, source } : take));

    let result: { status: "ready"; imageUrl: string } | { status: "failed"; reason: string | null };
    try {
      result = { status: "ready", imageUrl: await this.generators[mode](takeId, source, this.store.board.characters, controller.signal) };
    } catch (error) {
      if (!controller.signal.aborted) console.warn(`[Генерація] ${error}`);
      result = { status: "failed", reason: (error instanceof AiError && pictureProblems[error.kind]) || null };
    }
    // Скасований дубль уже не на дошці, а його місце звільнив cancelAll.
    if (controller.signal.aborted) return;

    this.running.delete(takeId);
    this.replace(takeId, (take) => {
      if (take.status !== "generating") return take;
      const { mode: _, ...rest } = take;
      return { ...rest, ...result };
    });
    this.fill();
  }

  private replace(takeId: string, change: (take: Take) => Take): void {
    this.store.update((board) => {
      for (const shot of board.shots) {
        shot.takes = shot.takes.map((take) => (take.id === takeId ? change(take) : take));
      }
    });
  }
}

function oldestQueued(board: Board) {
  // Сортування стабільне: за однакового часу першим іде шот, що раніше в сцені.
  return board.shots
    .flatMap((shot) => shot.takes)
    .filter((take) => take.status === "queued")
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))[0];
}

export const isActive = (take: Take): boolean => take.status === "queued" || take.status === "generating";
