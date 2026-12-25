import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");

export const config = {
  port: Number(process.env.API_PORT) || 3001,
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || null,
  geminiModel: process.env.GEMINI_MODEL?.trim() || "gemini-helium",
  boardFile: process.env.BOARD_FILE?.trim() || "data/board.json",
};
