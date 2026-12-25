import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { ApproveAllRequest } from "../shared/api.ts";
import type { Board, PictureMode, Shot, Take } from "../shared/types.ts";
import type { Ai } from "./ai.ts";
import { checkShot } from "./checks.ts";
import type { Generators } from "./generation.ts";
import { Queue, isActive } from "./queue.ts";
import { splitScene } from "./splitScene.ts";
import type { Store } from "./store.ts";

export class Refusal extends Error {
  constructor(
    readonly kind: "notFound" | "notNow" | "ruleBroken" | "unavailable",
    message: string,
  ) {
    super(message);
  }
}

/** Форма правки без меж: за порушене правило Аня має отримати пояснення, а не «неправильний запит». */
export const LooseShotEdit = z.object({
  action: z.string().trim().optional(),
  duration: z.number().optional(),
  line: z.object({ speaker: z.string(), text: z.string().trim() }).nullable().optional(),
});
export type LooseShotEdit = z.infer<typeof LooseShotEdit>;

export class Studio {
  private queue: Queue;
  private splitting: AbortController | null = null;

  constructor(
    readonly store: Store,
    private ai: Ai,
    generators: Generators,
  ) {
    this.queue = new Queue(store, generators);
  }

  resume(): void {
    const { scene } = this.store.board;
    if (scene.status === "splitting") this.startSplitting(scene.text);
    this.queue.fill();
  }

  split(text: string): Board {
    const { status } = this.store.board.scene;
    if (status === "splitting") throw new Refusal("notNow", "AI вже ділить цю сцену. Зачекай трохи.");
    if (status === "ready") throw new Refusal("notNow", "Цю сцену вже поділено на шоти. Щоб узяти іншу, почни нову сцену.");
    this.startSplitting(text);
    return this.store.board;
  }

  newScene(): Board {
    this.splitting?.abort();
    this.splitting = null;
    this.queue.cancelAll();
    return this.store.update((board) => {
      board.scene = { status: "empty" };
      board.shots = [];
    });
  }

  choosePictures(mode: PictureMode): Board {
    if (mode === "real" && !this.store.board.pictures.realAvailable) {
      throw new Refusal("notNow", "Для справжніх картинок потрібен ключ OpenAI.");
    }
    return this.store.update((board) => {
      board.pictures.mode = mode;
    });
  }

  generateAll(): Board {
    if (this.store.board.shots.length === 0) throw new Refusal("notNow", "Шотів ще немає. Спершу поділи сцену.");
    const createdAt = new Date().toISOString();
    if (this.store.board.shots.some((shot) => shot.takes.length === 0)) {
      this.store.update((board) => {
        for (const shot of board.shots) if (shot.takes.length === 0) shot.takes.push(newTake(board.pictures.mode, createdAt));
      });
    }
    this.queue.fill();
    return this.store.board;
  }

  generateAgain(shotId: string): Board {
    if (!findShot(this.store.board, shotId).takes.some(isActive)) {
      this.store.update((board) => {
        findShot(board, shotId).takes.push(newTake(board.pictures.mode));
      });
    }
    this.queue.fill();
    return this.store.board;
  }

  edit(shotId: string, edit: LooseShotEdit): Board {
    return this.store.update((board) => {
      const shot = findShot(board, shotId);
      Object.assign(shot, edit);
      if (!shot.action) throw new Refusal("ruleBroken", "Опиши, що відбувається в шоті.");
      if (shot.line && !shot.line.text) throw new Refusal("ruleBroken", "Напиши репліку або прибери її зовсім.");
      const issues = checkShot(shot, board.characters);
      if (issues.length > 0) throw new Refusal("ruleBroken", issues.map((issue) => issue.message).join(" "));
    });
  }

  approve(approvals: ApproveAllRequest["approvals"]): Board {
    return this.store.update((board) => {
      for (const { shotId, takeId } of approvals) {
        const shot = findShot(board, shotId);
        const take = shot.takes.find((t) => t.id === takeId);
        if (!take) throw new Refusal("notFound", "Цього дубля вже немає на дошці.");
        if (take.status !== "ready") throw new Refusal("notNow", "Затвердити можна лише готовий дубль.");
        shot.approvedTakeId = takeId;
      }
    });
  }

  unapprove(shotId: string): Board {
    return this.store.update((board) => {
      findShot(board, shotId).approvedTakeId = null;
    });
  }

  private startSplitting(text: string): void {
    const controller = new AbortController();
    this.splitting = controller;
    this.store.update((board) => {
      board.scene = { status: "splitting", text, step: "splitting" };
      board.shots = [];
    });
    void this.runSplitting(text, controller);
  }

  private async runSplitting(text: string, controller: AbortController): Promise<void> {
    // Поки AI думав, Аня могла почати нову сцену. Тоді його відповідь уже нікому не потрібна.
    const stale = () => this.splitting !== controller;
    try {
      const result = await splitScene({
        text,
        characters: this.store.board.characters,
        ai: this.ai,
        signal: controller.signal,
        onFirstAnswer: () => {
          if (stale()) return;
          this.store.update((board) => {
            board.scene = { status: "splitting", text, step: "checking" };
          });
        },
      });
      if (stale()) return;
      this.store.update((board) => {
        if (!result.ok) {
          board.scene = { status: "failed", text, problems: result.problems };
          return;
        }
        board.scene = { status: "ready", text, title: result.storyboard.title };
        board.shots = result.storyboard.shots.map((shot) => ({ ...shot, id: randomUUID(), takes: [], approvedTakeId: null }));
      });
    } catch (error) {
      if (stale()) return;
      console.error(error);
      this.store.update((board) => {
        board.scene = { status: "failed", text, problems: [{ shot: null, message: "Щось пішло не так. Спробуй ще раз." }] };
      });
    }
    this.splitting = null;
  }
}

const newTake = (mode: PictureMode, createdAt = new Date().toISOString()): Take => ({
  id: randomUUID(),
  createdAt,
  mode,
  status: "queued",
});

function findShot(board: Board, id: string): Shot {
  const shot = board.shots.find((s) => s.id === id);
  if (!shot) throw new Refusal("notFound", "Цього шота вже немає на дошці. Онови сторінку.");
  return shot;
}
