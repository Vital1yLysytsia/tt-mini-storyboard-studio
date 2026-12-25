import { readFile } from "node:fs/promises";
import path from "node:path";
import { imageRoute } from "../shared/api.ts";
import type { Board } from "../shared/types.ts";
import { Refusal } from "./studio.ts";
import { zip } from "./zip.ts";

const TIMEOUT_MS = 20_000;

/** Архів затверджених картинок. Номер шота в назві тримає їх у порядку сцени. */
export async function approvedPhotos(board: Board, imagesFolder: string): Promise<Buffer> {
  const approved = board.shots.flatMap((shot) => {
    const take = shot.takes.find((t) => t.id === shot.approvedTakeId);
    return take?.status === "ready" ? [{ n: shot.n, url: take.imageUrl }] : [];
  });
  if (approved.length === 0) throw new Refusal("notNow", "Ще немає затверджених фото.");

  const files = await Promise.all(
    approved.map(async ({ n, url }) => ({
      name: `Шот ${String(n).padStart(2, "0")}.jpg`,
      data: await load(url, imagesFolder).catch((error: unknown) => {
        console.error(error);
        throw new Refusal("unavailable", `Не вдалося дістати фото шота ${n}. Спробуй ще раз.`);
      }),
    })),
  );
  return zip(files);
}

/** Справжні картинки лежать у нас, а заглушки на чужому сайті. */
async function load(url: string, imagesFolder: string): Promise<Buffer> {
  if (url.startsWith(imageRoute(""))) return readFile(path.join(imagesFolder, path.basename(url)));
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`Картинка не завантажилася: ${response.status} ${url}`);
  return Buffer.from(await response.arrayBuffer());
}
