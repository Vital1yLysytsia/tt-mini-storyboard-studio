import { MAX_PARALLEL } from "../shared/rules.ts";
import { ShotDraft, type Board, type Shot, type Take } from "../shared/types.ts";
import type { Generate } from "./generation.ts";
import type { Store } from "./store.ts";

const failedReason = "Картинка не вийшла, таке буває. Спробуй згенерувати ще раз.";

/** Сама черга живе на дошці (дублі зі статусом queued), тому переживає перезапуск. Тут лише ті, що працюють зараз. */
export class Queue {
  private running = new Map<string, AbortController>();

  constructor(
    private store: Store,
    private generate: Generate,
  ) {}

  /** Займає вільні місця. Кликати після кожної зміни черги, зайвий виклик нічого не зламає. */
  fill(): void {
    while (this.running.size < MAX_PARALLEL) {
      const takeId = oldestQueued(this.store.board);
      if (!takeId) return;
      void this.run(takeId);
    }
  }

  /** Нова сцена: старі генерації зупиняємо й одразу звільняємо місця. */
  cancelAll(): void {
    for (const controller of this.running.values()) controller.abort();
    this.running.clear();
  }

  private async run(takeId: string): Promise<void> {
    const controller = new AbortController();
    this.running.set(takeId, controller);

    this.replace(takeId, (take, shot) => ({
      id: take.id,
      createdAt: take.createdAt,
      status: "generating",
      startedAt: new Date().toISOString(),
      // Знімок саме зараз: правки, зроблені під час очікування, вже враховано. Parse відкидає дублі й апрув.
      source: ShotDraft.parse(shot),
    }));

    let result: { status: "ready"; imageUrl: string } | { status: "failed"; reason: string };
    try {
      result = { status: "ready", imageUrl: await this.generate(takeId, controller.signal) };
    } catch (error) {
      if (!controller.signal.aborted) console.warn(`[Генерація] ${error}`);
      result = { status: "failed", reason: failedReason };
    }
    // Скасований дубль уже не на дошці, а його місце звільнив cancelAll.
    if (controller.signal.aborted) return;

    this.running.delete(takeId);
    this.replace(takeId, (take) => (take.status === "generating" ? { ...take, ...result } : take));
    this.fill();
  }

  private replace(takeId: string, change: (take: Take, shot: Shot) => Take): void {
    this.store.update((board) => {
      for (const shot of board.shots) {
        shot.takes = shot.takes.map((take) => (take.id === takeId ? change(take, shot) : take));
      }
    });
  }
}

function oldestQueued(board: Board): string | undefined {
  // Сортування стабільне: за однакового часу першим іде шот, що раніше в сцені.
  return board.shots
    .flatMap((shot) => shot.takes)
    .filter((take) => take.status === "queued")
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))[0]?.id;
}

export const isActive = (take: Take): boolean => take.status === "queued" || take.status === "generating";
