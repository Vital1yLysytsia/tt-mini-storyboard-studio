import { ApiError, routes, type ApproveAllRequest, type ApproveRequest, type PicturesRequest, type ShotEdit, type SplitRequest } from "../../shared/api.ts";
import { Board, type PictureMode } from "../../shared/types.ts";

const OFFLINE = "Немає зв’язку. Спробуй ще раз за кілька секунд.";
const BROKEN = "Щось пішло не так. Онови сторінку і спробуй ще раз.";
const TIMEOUT_MS = 15_000;
const PHOTOS_TIMEOUT_MS = 60_000;

async function request(method: string, path: string, data?: unknown): Promise<Board> {
  const response = await fetch(path, {
    method,
    headers: data === undefined ? undefined : { "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => null);
  const body: unknown = await response?.json().catch(() => null);
  if (!response?.ok) throw new Error(ApiError.safeParse(body).data?.message ?? OFFLINE);
  const board = Board.safeParse(body);
  if (!board.success) {
    console.error(board.error);
    throw new Error(BROKEN);
  }
  return board.data;
}

export const splitScene = (text: string) => request("POST", routes.scene, { text } satisfies SplitRequest);
export const newScene = () => request("DELETE", routes.board);
export const choosePictures = (mode: PictureMode) => request("PUT", routes.pictures, { mode } satisfies PicturesRequest);
export const generateAll = () => request("POST", routes.generateAll);
export const editShot = (id: string, edit: ShotEdit) => request("PATCH", routes.shot(id), edit);
export const generateTake = (id: string) => request("POST", routes.takes(id));
export const approveTake = (id: string, takeId: string) =>
  request("PUT", routes.approved(id), { takeId } satisfies ApproveRequest);
export const unapproveTake = (id: string) => request("DELETE", routes.approved(id));
export const approveTakes = (approvals: ApproveAllRequest["approvals"]) =>
  request("PUT", routes.approvedAll, { approvals } satisfies ApproveAllRequest);

export async function downloadPhotos(name: string): Promise<void> {
  const response = await fetch(routes.photos, { signal: AbortSignal.timeout(PHOTOS_TIMEOUT_MS) }).catch(() => null);
  if (!response?.ok) {
    const body: unknown = await response?.json().catch(() => null);
    throw new Error(ApiError.safeParse(body).data?.message ?? OFFLINE);
  }
  const archive = await response.blob().catch(() => {
    throw new Error(OFFLINE);
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(archive);
  link.download = `${name.replace(/[\\/:*?"<>|]/g, " ").trim()}.zip`;
  link.click();
  // Не одразу: браузеру потрібен час, щоб почати зберігати файл.
  window.setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
