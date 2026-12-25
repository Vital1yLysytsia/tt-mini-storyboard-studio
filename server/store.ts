import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { Board, type Character, type Pictures } from "../shared/types.ts";

type Listener = (board: Board) => void;

export class Store {
  private listeners = new Set<Listener>();
  private dirty = false;
  private writing: Promise<void> | null = null;

  private constructor(
    private file: string,
    private current: Board,
  ) {}

  static async open(file: string, characters: Character[], realAvailable = false): Promise<Store> {
    await mkdir(path.dirname(file), { recursive: true });
    const saved = await load(file);
    const pictures: Pictures = { mode: realAvailable && saved ? saved.pictures.mode : "stub", realAvailable };
    return new Store(file, saved ? { ...recover(saved), characters, pictures } : { scene: { status: "empty" }, characters, shots: [], pictures });
  }

  get board(): Board {
    return this.current;
  }

  /** Змінює копію: якщо change кине помилку, дошка лишиться як була. */
  update(change: (board: Board) => void): Board {
    const next = structuredClone(this.current);
    change(next);
    this.current = next;
    this.dirty = true;
    this.writing ??= this.write();
    for (const listener of this.listeners) listener(next);
    return next;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  async flush(): Promise<void> {
    await this.writing;
  }

  /** Одночасно лише один запис. Зміни, що прийшли під час нього, потраплять у наступний. */
  private async write(): Promise<void> {
    const temporary = `${this.file}.tmp`;
    while (this.dirty) {
      this.dirty = false;
      try {
        await writeFile(temporary, JSON.stringify(this.current, null, 2));
        // Заміна файлу неподільна: навіть якщо процес упаде, лишиться ціла стара або ціла нова дошка.
        await rename(temporary, this.file);
      } catch (error) {
        console.error(`Не вдалося зберегти дошку, спробую з наступною зміною: ${error}`);
      }
    }
    this.writing = null;
  }
}

async function load(file: string): Promise<Board | null> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  try {
    return Board.parse(JSON.parse(text));
  } catch {
    const { dir, name } = path.parse(file);
    const aside = path.join(dir, `${name}.broken-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
    await rename(file, aside);
    console.error(`Файл дошки пошкоджено. Відклав його сюди: ${aside}. Починаю з порожньої.`);
    return null;
  }
}

/** Генерації, які обірвав перезапуск, повертаються в чергу на своє місце. */
function recover(board: Board): Board {
  for (const shot of board.shots) {
    shot.takes = shot.takes.map((take) =>
      take.status === "generating" ? { id: take.id, createdAt: take.createdAt, mode: take.mode, status: "queued" } : take,
    );
  }
  return board;
}
