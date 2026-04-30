import fs from "node:fs/promises";
import path from "node:path";

const configPath = path.resolve(process.cwd(), ".groq-config.json");

type GroqConfig = {
  apiKey: string;
  model?: string;
};

export async function loadGroqConfig(): Promise<void> {
  try {
    const raw = await fs.readFile(configPath, "utf-8");
    const parsed = JSON.parse(raw) as GroqConfig;
    if (parsed.apiKey) {
      process.env.GROQ_API_KEY = parsed.apiKey;
    }
    if (parsed.model) {
      process.env.GROQ_MODEL = parsed.model;
    }
  } catch {
    // Ignore missing or invalid config; the UI can configure a key at runtime.
  }
}

export async function setGroqApiKey(apiKey: string, model?: string): Promise<void> {
  const config: GroqConfig = { apiKey, ...(model ? { model } : {}) };
  await fs.writeFile(configPath, JSON.stringify(config, null, 2), "utf-8");
  process.env.GROQ_API_KEY = apiKey;
  if (model) {
    process.env.GROQ_MODEL = model;
  }
}

export function hasGroqKey(): boolean {
  return Boolean(process.env.GROQ_API_KEY);
}

export function getGroqModel(): string {
  return process.env.GROQ_MODEL || "mixtral-8x7b-32768";
}
