import { withRetries } from "./ai.ts";
import { createApp } from "./app.ts";
import { characters } from "./characters.ts";
import { config } from "./config.ts";
import { createGemini } from "./gemini.ts";
import { createFakeGenerate } from "./generation.ts";
import { Store } from "./store.ts";
import { Studio } from "./studio.ts";

const store = await Store.open(config.boardFile, characters);
const ai = withRetries(createGemini({ apiKey: config.geminiApiKey, model: config.geminiModel }));
const studio = new Studio(store, ai, createFakeGenerate());

const server = createApp(studio).listen(config.port, "127.0.0.1", (error?: Error) => {
  if (error) {
    console.error(`Порт ${config.port} не відкрився: ${error.message}. Зміни API_PORT у файлі .env.`);
    process.exit(1);
  }
  console.log(`Сервер готовий: http://localhost:${config.port}`);
  if (!config.geminiApiKey) console.warn("GEMINI_API_KEY не задано. Дошка відкриється, але поділити сцену не вийде.");
  // Лише коли порт наш: другий випадково запущений сервер не має чіпати дошку.
  studio.resume();
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close();
    // Відкриті сторінки тримають з'єднання для оновлень, самі вони не закриються.
    server.closeAllConnections();
    void store.flush().finally(() => process.exit(0));
  });
}
