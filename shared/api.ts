import { z } from "zod";
import { PictureMode, ShotDraft } from "./types.ts";

/**
 * Домовленість між сторінкою і сервером.
 * Кожна дія одразу повертає Board цілком, помилка повертає ApiError:
 * 400 – запит не тієї форми, 404 – немає такого шота чи дубля,
 * 409 – зараз не можна (сцену вже ділимо, дубль ще не готовий), 422 – порушено правило шота,
 * 502 – картинку не вдалося дістати.
 */
export const routes = {
  /** GET: дошка зараз. DELETE: нова сцена, дошка стає порожньою. */
  board: "/api/board",
  /** GET: SSE, подія без назви, data – Board у JSON. Перша одразу після з'єднання, далі після кожної зміни. */
  events: "/api/events",
  /**
   * POST SplitRequest: розділити сцену. Не чекає на AI: повертає дошку зі scene.status = "splitting",
   * а "ready" чи "failed" приходить подією. Після "failed" можна надіслати знову.
   */
  scene: "/api/scene",
  /** POST: поставити в чергу всі шоти без жодного дубля. */
  generateAll: "/api/takes",
  /** PUT PicturesRequest: якими будуть наступні картинки. Дублі, що вже в черзі, не змінює. */
  pictures: "/api/pictures",
  /** PATCH ShotEdit: змінити опис шота. Готових дублів і затвердження не чіпає. */
  shot: (id: string) => `/api/shots/${id}`,
  /** POST: «Згенерувати ще раз». Якщо дубль шота вже чекає чи генерується, нічого не додає. */
  takes: (id: string) => `/api/shots/${id}/takes`,
  /** PUT ApproveRequest: «Затвердити». Лише для готового дубля. DELETE: зняти затвердження, дублі лишаються. */
  approved: (id: string) => `/api/shots/${id}/approved`,
  /** PUT ApproveAllRequest: затвердити кілька шотів одразу. Або всі, або жодного. */
  approvedAll: "/api/approved",
  /** GET: ZIP із затвердженими картинками, «SHOT 01.jpg», «SHOT 02.jpg» і далі. */
  photos: "/api/photos",
} as const;

export const imageRoute = (name: string) => `/api/images/${name}`;

export const SplitRequest = z.object({ text: z.string().trim().min(1) });
export type SplitRequest = z.infer<typeof SplitRequest>;

export const PicturesRequest = z.object({ mode: PictureMode });
export type PicturesRequest = z.infer<typeof PicturesRequest>;

export const ShotEdit = ShotDraft.pick({ action: true, duration: true, line: true }).partial();
export type ShotEdit = z.infer<typeof ShotEdit>;

export const ApproveRequest = z.object({ takeId: z.string() });
export type ApproveRequest = z.infer<typeof ApproveRequest>;

export const ApproveAllRequest = z.object({ approvals: z.array(z.object({ shotId: z.string(), takeId: z.string() })).min(1) });
export type ApproveAllRequest = z.infer<typeof ApproveAllRequest>;

export const ApiError = z.object({ message: z.string() });
export type ApiError = z.infer<typeof ApiError>;
