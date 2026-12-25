import express, { type ErrorRequestHandler, type Response } from "express";
import type { z } from "zod";
import { ApproveAllRequest, ApproveRequest, PicturesRequest, SplitRequest, imageRoute, routes, type ApiError } from "../shared/api.ts";
import type { Board } from "../shared/types.ts";
import { approvedPhotos } from "./photos.ts";
import { LooseShotEdit, Refusal, type Studio } from "./studio.ts";

const HEARTBEAT_MS = 15_000;
const refusalStatus = { notFound: 404, notNow: 409, ruleBroken: 422, unavailable: 502 } as const;
const badRequest = "Не вдалося прочитати запит. Онови сторінку і спробуй ще раз.";

export function createApp(studio: Studio, imagesFolder: string) {
  const app = express();
  app.use(express.json());

  const send = (res: Response, board: Board) => void res.json(board);

  app.get(routes.board, (_req, res) => send(res, studio.store.board));
  app.delete(routes.board, (_req, res) => send(res, studio.newScene()));

  app.get(routes.events, (_req, res) => {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
    const push = (board: Board) => res.write(`data: ${JSON.stringify(board)}\n\n`);
    push(studio.store.board);
    const unsubscribe = studio.store.subscribe(push);
    const heartbeat = setInterval(() => res.write(": ping\n\n"), HEARTBEAT_MS);
    res.on("close", () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });

  app.post(routes.scene, (req, res) => send(res, studio.split(read(SplitRequest, req.body, "Встав текст сцени.").text)));
  app.put(routes.pictures, (req, res) => send(res, studio.choosePictures(read(PicturesRequest, req.body).mode)));
  app.post(routes.generateAll, (_req, res) => send(res, studio.generateAll()));
  app.patch<{ id: string }>(routes.shot(":id"), (req, res) => send(res, studio.edit(req.params.id, read(LooseShotEdit, req.body))));
  app.post<{ id: string }>(routes.takes(":id"), (req, res) => send(res, studio.generateAgain(req.params.id)));
  app.put<{ id: string }>(routes.approved(":id"), (req, res) =>
    send(res, studio.approve([{ shotId: req.params.id, takeId: read(ApproveRequest, req.body).takeId }])),
  );
  app.delete<{ id: string }>(routes.approved(":id"), (req, res) => send(res, studio.unapprove(req.params.id)));
  app.put(routes.approvedAll, (req, res) => send(res, studio.approve(read(ApproveAllRequest, req.body).approvals)));

  app.get(routes.photos, async (_req, res) => {
    res.type("zip").send(await approvedPhotos(studio.store.board, imagesFolder));
  });

  app.use(imageRoute(""), express.static(imagesFolder, { index: false, immutable: true, maxAge: "1y" }));

  app.use("/api", (_req, res) => {
    res.status(404).json({ message: "Такої дії немає. Онови сторінку." } satisfies ApiError);
  });

  const onError: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) return next(error);
    const [status, message] = describe(error);
    res.status(status).json({ message } satisfies ApiError);
  };
  app.use(onError);

  return app;
}

class BadRequest extends Error {}

function read<T>(schema: z.ZodType<T>, body: unknown, message = badRequest): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new BadRequest(message);
  return parsed.data;
}

function describe(error: unknown): [status: number, message: string] {
  if (error instanceof Refusal) return [refusalStatus[error.kind], error.message];
  if (error instanceof BadRequest) return [400, error.message];
  const status = Number((error as { status?: unknown } | null)?.status);
  if (status === 413) return [400, "Тексту забагато. Встав одну сцену, а не весь сценарій."];
  if (status >= 400 && status < 500) return [400, badRequest];
  console.error(error);
  return [500, "Щось пішло не так. Спробуй ще раз."];
}
