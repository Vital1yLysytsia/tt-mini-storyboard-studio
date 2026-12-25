import { z } from "zod";
import { MAX_DURATION, MIN_DURATION } from "./rules.ts";

export const Character = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  look: z.string(),
  outfit: z.string(),
});
export type Character = z.infer<typeof Character>;

export const Line = z.object({
  speaker: z.string().min(1).describe("Character id"),
  text: z.string().trim().min(1),
});
export type Line = z.infer<typeof Line>;

/**
 * Те, що повертає AI. Кожна картинка генерується окремо, тож шот сам містить
 * усе потрібне: де, у чому одягнені, хто ще в кадрі.
 */
export const ShotDraft = z.object({
  n: z.number().int().positive(),
  duration: z.number().min(MIN_DURATION).max(MAX_DURATION),
  characters: z.array(z.string()).describe("Ids from the character list only"),
  action: z.string().trim().min(1),
  line: Line.nullable(),
  setting: z.string().trim().min(1).describe("Place, time of day and light in this shot"),
  framing: z.string().trim().min(1).describe("For example: close-up, wide, over the shoulder"),
  outfits: z
    .array(z.object({ character: z.string(), outfit: z.string() }))
    .describe("Only when clothes differ from the character's usual outfit"),
  extras: z.array(z.string()).describe("People in frame who are not in the character list"),
});
export type ShotDraft = z.infer<typeof ShotDraft>;

export const Storyboard = z.object({ title: z.string().trim().min(1), shots: z.array(ShotDraft).min(1) });
export type Storyboard = z.infer<typeof Storyboard>;

/** stub – безкоштовні заглушки, real – платні картинки від AI. */
export const PictureMode = z.enum(["stub", "real"]);
export type PictureMode = z.infer<typeof PictureMode>;

const takeBase = { id: z.string(), createdAt: z.iso.datetime() };
/** Опис шота на момент старту: видно, за яким текстом зроблено дубль. */
const started = { startedAt: z.iso.datetime(), source: ShotDraft };

/** Режим на момент натискання: перемикач не змінює те, що вже чекає в черзі. */
const mode = PictureMode.default("stub");

/** Черга одна на весь сервер, порядок – за createdAt. */
export const Take = z.discriminatedUnion("status", [
  z.object({ ...takeBase, mode, status: z.literal("queued") }),
  z.object({ ...takeBase, ...started, mode, status: z.literal("generating") }),
  z.object({ ...takeBase, ...started, status: z.literal("ready"), imageUrl: z.string().min(1) }),
  /** reason: null означає випадковий збій, досить спробувати ще раз. */
  z.object({ ...takeBase, ...started, status: z.literal("failed"), reason: z.string().nullable() }),
]);
export type Take = z.infer<typeof Take>;

export const Shot = ShotDraft.extend({
  id: z.string(),
  takes: z.array(Take),
  /** Одне поле на шот, тому двох затверджених дублів бути не може. */
  approvedTakeId: z.string().nullable(),
});
export type Shot = z.infer<typeof Shot>;

export const Problem = z.object({ shot: z.number().int().nullable(), message: z.string(), quote: z.string().optional() });
export type Problem = z.infer<typeof Problem>;

export const Scene = z.discriminatedUnion("status", [
  z.object({ status: z.literal("empty") }),
  z.object({ status: z.literal("splitting"), text: z.string(), step: z.enum(["splitting", "checking"]) }),
  z.object({ status: z.literal("failed"), text: z.string(), problems: z.array(Problem).min(1) }),
  z.object({ status: z.literal("ready"), text: z.string(), title: z.string() }),
]);
export type Scene = z.infer<typeof Scene>;

export const Pictures = z.object({ mode: PictureMode, realAvailable: z.boolean() });
export type Pictures = z.infer<typeof Pictures>;

export const Board = z.object({
  scene: Scene,
  characters: z.array(Character),
  shots: z.array(Shot),
  pictures: Pictures.default({ mode: "stub", realAvailable: false }),
});
export type Board = z.infer<typeof Board>;
