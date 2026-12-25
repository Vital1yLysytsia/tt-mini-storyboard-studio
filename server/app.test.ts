import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { crc32 } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, imageRoute, routes } from "../shared/api.ts";
import { Board } from "../shared/types.ts";
import { createApp } from "./app.ts";
import { characters } from "./characters.ts";
import { Store } from "./store.ts";
import { Studio } from "./studio.ts";
import { fakeAi, goodStoryboard, manualGenerate, sampleScene } from "./testing.ts";

let folder: string;
let server: Server;
let store: Store;
let generation: ReturnType<typeof manualGenerate>;
let base: string;

beforeEach(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  folder = await mkdtemp(path.join(tmpdir(), "board-"));
  store = await Store.open(path.join(folder, "board.json"), characters);
  generation = manualGenerate();
  const app = createApp(new Studio(store, fakeAi(goodStoryboard(), goodStoryboard()), { stub: generation.generate, real: generation.generate }), path.join(folder, "images"));
  await new Promise<void>((resolve) => (server = app.listen(0, "127.0.0.1", () => resolve())));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(async () => {
  server.closeAllConnections();
  server.close();
  await store.flush();
  await rm(folder, { recursive: true, force: true });
});

async function call(method: string, route: string, body?: unknown) {
  const response = await fetch(base + route, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
  return { status: response.status, body: await response.json() };
}
const ok = async (...args: Parameters<typeof call>) => {
  const { status, body } = await call(...args);
  expect(status).toBe(200);
  return Board.parse(body);
};
const refused = async (status: number, ...args: Parameters<typeof call>) => {
  const result = await call(...args);
  expect(result.status).toBe(status);
  return ApiError.parse(result.body).message;
};
const split = async () => {
  expect((await ok("POST", routes.scene, { text: sampleScene })).scene.status).toBe("splitting");
  await vi.waitFor(() => expect(store.board.scene.status).toBe("ready"));
  return store.board.shots;
};

/** Читає архів так, як це роблять програми: від переліку файлів наприкінці. */
function unzip(archive: Buffer): [name: string, text: string][] {
  const end = archive.length - 22;
  expect(archive.readUInt32LE(end)).toBe(0x06054b50);
  let at = archive.readUInt32LE(end + 16);
  return Array.from({ length: archive.readUInt16LE(end + 10) }, () => {
    expect(archive.readUInt32LE(at)).toBe(0x02014b50);
    const [crc, size, nameSize] = [archive.readUInt32LE(at + 16), archive.readUInt32LE(at + 20), archive.readUInt16LE(at + 28)];
    const name = archive.toString("utf8", at + 46, at + 46 + nameSize);
    const file = archive.readUInt32LE(at + 42);
    expect(archive.readUInt32LE(file)).toBe(0x04034b50);
    const start = file + 30 + archive.readUInt16LE(file + 26);
    const data = archive.subarray(start, start + size);
    expect(crc32(data)).toBe(crc);
    at += 46 + nameSize;
    return [name, data.toString()];
  });
}

describe("дії Ані", () => {
  it("від сцени до затвердження і знову до порожньої дошки", async () => {
    const [shot] = await split();
    await ok("POST", routes.generateAll);
    const takeId = store.board.shots[0]!.takes[0]!.id;
    await refused(409, "PUT", routes.approved(shot!.id), { takeId });
    await generation.finish(takeId);
    expect((await ok("PUT", routes.approved(shot!.id), { takeId })).shots[0]!.approvedTakeId).toBe(takeId);
    const again = (await ok("POST", routes.takes(shot!.id))).shots[0]!;
    expect([again.takes.length, again.approvedTakeId]).toEqual([2, takeId]);
    expect((await ok("DELETE", routes.board)).shots).toEqual([]);
    expect(await ok("GET", routes.board)).toEqual(store.board);
  });

  it("знімає затвердження, а дублі лишає", async () => {
    const [shot] = await split();
    const takeId = (await ok("POST", routes.takes(shot!.id))).shots[0]!.takes[0]!.id;
    await generation.finish(takeId);
    await ok("PUT", routes.approved(shot!.id), { takeId });
    const after = (await ok("DELETE", routes.approved(shot!.id))).shots[0]!;
    expect([after.approvedTakeId, after.takes.map((take) => take.id)]).toEqual([null, [takeId]]);
    await ok("DELETE", routes.approved(shot!.id));
    await refused(409, "GET", routes.photos);
    await refused(404, "DELETE", routes.approved("немає"));
  });

  it("затверджує всі одразу, а якщо один не готовий, то жодного", async () => {
    await split();
    const { shots } = await ok("POST", routes.generateAll);
    const approvals = shots.slice(0, 2).map((shot) => ({ shotId: shot.id, takeId: shot.takes[0]!.id }));
    const approved = () => store.board.shots.filter((shot) => shot.approvedTakeId).length;
    await generation.finish(approvals[0]!.takeId);
    await refused(409, "PUT", routes.approvedAll, { approvals });
    expect(approved()).toBe(0);
    await generation.finish(approvals[1]!.takeId);
    await ok("PUT", routes.approvedAll, { approvals });
    expect(approved()).toBe(2);
    await refused(400, "PUT", routes.approvedAll, { approvals: [] });
  });

  it("віддає затверджені картинки архівом у порядку шотів", async () => {
    await split();
    expect(await refused(409, "GET", routes.photos)).toBe("Ще немає затверджених фото.");
    const { shots } = await ok("POST", routes.generateAll);
    const approvals = [2, 0].map((i) => ({ shotId: shots[i]!.id, takeId: shots[i]!.takes[0]!.id }));
    await mkdir(path.join(folder, "images"));
    for (const { takeId } of approvals) await generation.finish(takeId, true, imageRoute(`${takeId}.jpg`));
    await ok("PUT", routes.approvedAll, { approvals });
    expect(await refused(502, "GET", routes.photos)).toContain("Не вдалося дістати фото шота");
    for (const { takeId } of approvals) await writeFile(path.join(folder, "images", `${takeId}.jpg`), `картинка ${takeId}`);

    const response = await fetch(base + routes.photos);
    expect(response.headers.get("content-type")).toBe("application/zip");
    expect(unzip(Buffer.from(await response.arrayBuffer()))).toEqual([
      ["SHOT 01.jpg", `картинка ${approvals[1]!.takeId}`],
      ["SHOT 03.jpg", `картинка ${approvals[0]!.takeId}`],
    ]);
  });

  it("відмовляє з правильним кодом", async () => {
    await refused(400, "POST", routes.scene, { text: "   " });
    await refused(400, "POST", routes.scene, "{зіпсовано");
    await refused(400, "POST", routes.scene, { text: "a".repeat(200_000) });
    await refused(409, "POST", routes.generateAll);
    await refused(404, "GET", "/api/other");
    const [shot] = await split();
    await refused(409, "POST", routes.scene, { text: sampleScene });
    await refused(404, "POST", routes.takes("немає"));
    await refused(404, "PATCH", routes.shot("немає"), { action: "a" });
    await refused(404, "PUT", routes.approved(shot!.id), { takeId: "немає" });
    await refused(400, "PUT", routes.approved(shot!.id));
  });

  it("правку перевіряє за тими самими правилами, що й відповідь AI", async () => {
    const shots = await split();
    const talking = routes.shot(shots[4]!.id); // 14 слів, 6 секунд
    expect(await refused(422, "PATCH", talking, { duration: 5 })).toBe("Репліка задовга: 14 слів, а за 5 секунд встигнуть сказати 12.");
    expect(await refused(422, "PATCH", talking, { duration: 7 })).toContain("від 2 до 6");
    expect(await refused(422, "PATCH", talking, { line: { speaker: "waiter", text: "Hi" } })).toContain("waiter");
    await refused(422, "PATCH", talking, { action: "  " });
    await refused(422, "PATCH", talking, { line: { speaker: "maya", text: " " } });
    await refused(400, "PATCH", talking, { duration: "5" });
    expect(store.board.shots).toEqual(shots);

    const edited = (await ok("PATCH", talking, { duration: 3, line: null, n: 99, id: "інше" })).shots[4]!;
    expect(edited).toEqual({ ...shots[4]!, duration: 3, line: null });
  });
});

describe("оновлення наживо", () => {
  it("одразу надсилає дошку, потім кожну зміну, а після відключення прибирає за собою", async () => {
    const page = new AbortController();
    const unsubscribed = vi.fn();
    const subscribe = store.subscribe.bind(store);
    vi.spyOn(store, "subscribe").mockImplementation((listener) => {
      const stop = subscribe(listener);
      return () => (stop(), unsubscribed());
    });
    const response = await fetch(base + routes.events, { signal: page.signal });
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
    let received = "";
    const until = async (events: number) => {
      while (received.split("\n\n").length <= events) received += (await reader.read()).value ?? "";
      return received.split("\n\n").slice(0, events).map((event) => Board.parse(JSON.parse(event.replace("data: ", ""))));
    };
    expect((await until(1))[0]).toEqual(store.board);
    await split();
    expect((await until(4)).map((board) => board.scene.status)).toEqual(["empty", "splitting", "splitting", "ready"]);

    page.abort();
    await vi.waitFor(() => expect(unsubscribed).toHaveBeenCalledTimes(1));
  });
});
