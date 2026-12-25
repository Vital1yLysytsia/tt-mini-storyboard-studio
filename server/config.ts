import { existsSync } from "node:fs";
import path from "node:path";

if (existsSync(".env")) process.loadEnvFile(".env");

const boardFile = process.env.BOARD_FILE?.trim() || "data/board.json";

export const config = {
  port: Number(process.env.API_PORT) || 3001,
  openAiApiKey: process.env.OPENAI_API_KEY?.trim() || null,
  openAiModel: process.env.OPENAI_MODEL?.trim() || "gpt-6-luna",
  /** Порожньо означає безкоштовні заглушки, як у завданні. */
  openAiImageModel: process.env.OPENAI_IMAGE_MODEL?.trim() || null,
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || null,
  geminiModel: process.env.GEMINI_MODEL?.trim() || "gemini-helium",
  boardFile,
  imagesFolder: path.resolve(path.dirname(boardFile), "images"),
};
