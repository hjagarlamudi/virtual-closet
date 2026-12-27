import { GoogleGenAI } from "@google/genai";

let cachedClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Please check the Settings > Secrets panel."
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
  }
  return cachedClient;
}

export const CATEGORIES = [
  "headwear",
  "tops",
  "mid_layers",
  "outerwear",
  "bottoms",
  "essentials",
  "footwear",
  "accessories",
] as const;

export const COLOR_FAMILIES = [
  "black",
  "white",
  "gray",
  "navy",
  "blue",
  "brown",
  "khaki",
  "olive",
  "green",
  "red",
  "burgundy",
  "yellow",
  "orange",
  "purple",
  "pink",
  "multicolor",
] as const;

export function parseGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("GEMINI_API_KEY is not configured")) {
    return { status: 500, message: raw };
  }
  if (raw.includes("API_KEY_INVALID") || raw.includes("PERMISSION_DENIED") || raw.includes("403")) {
    return {
      status: 403,
      message: "Gemini API key was rejected. Please verify your key in Settings > Secrets.",
    };
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429")) {
    return {
      status: 429,
      message: "Free-tier rate limit reached. Wait a moment and try again.",
    };
  }
  return { status: 502, message: raw || "Upstream Gemini request failed." };
}

export interface ServerlessRequest {
  method?: string;
  body?: unknown;
  on?: (event: string, listener: (...args: any[]) => void) => unknown;
}

export interface ServerlessResponse {
  status: (code: number) => ServerlessResponse;
  json: (body: unknown) => unknown;
  setHeader: (name: string, value: string) => unknown;
  end: (chunk?: string) => unknown;
}

export async function readJsonBody(req: ServerlessRequest): Promise<Record<string, any>> {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    return req.body as Record<string, any>;
  }
  if (typeof req.body === "string") {
    const trimmed = req.body.trim();
    return trimmed ? (JSON.parse(trimmed) as Record<string, any>) : {};
  }
  if (Buffer.isBuffer(req.body)) {
    const trimmed = req.body.toString("utf8").trim();
    return trimmed ? (JSON.parse(trimmed) as Record<string, any>) : {};
  }
  if (typeof req.on === "function") {
    const chunks: Uint8Array[] = [];
    await new Promise<void>((resolve, reject) => {
      req.on!("data", (chunk: Uint8Array | string) => {
        chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : Buffer.from(chunk));
      });
      req.on!("end", () => resolve());
      req.on!("error", (err: Error) => reject(err));
    });
    const raw = Buffer.concat(chunks).toString("utf8").trim();
    return raw ? (JSON.parse(raw) as Record<string, any>) : {};
  }
  return {};
}
