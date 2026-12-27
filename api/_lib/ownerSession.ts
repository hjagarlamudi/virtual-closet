import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const OWNER_COOKIE_NAME = "vc_owner_session";
export const OWNER_SESSION_MAX_AGE_SEC = 365 * 24 * 60 * 60; // 1 year
const COOKIE_VERSION = "v1";

// Read signing secret from env; fall back to an ephemeral CSPRNG key in memory so
// signatures remain unforgeable within a process even before SESSION_SECRET is set.
let ephemeralFallbackSecret: Buffer | null = null;

function getSessionSecret(): Buffer {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured) {
    return createHash("sha256").update(configured, "utf8").digest();
  }
  if (!ephemeralFallbackSecret) {
    ephemeralFallbackSecret = randomBytes(32);
  }
  return ephemeralFallbackSecret;
}

export interface ServerlessRequest {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
  socket?: { encrypted?: boolean; remoteAddress?: string };
  on?: (event: string, listener: (...args: any[]) => void) => unknown;
}

export interface ServerlessResponse {
  status: (code: number) => ServerlessResponse;
  json: (body: unknown) => unknown;
  setHeader: (name: string, value: string | string[]) => unknown;
  end: (chunk?: string) => unknown;
}

function getHeader(req: ServerlessRequest, name: string): string | undefined {
  const raw = req.headers?.[name] ?? req.headers?.[name.toLowerCase()];
  if (Array.isArray(raw)) return raw[0];
  return typeof raw === "string" ? raw : undefined;
}

export function setNoStore(res: ServerlessResponse): void {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.setHeader("Pragma", "no-cache");
}

function isHttpsRequest(req: ServerlessRequest): boolean {
  const proto = getHeader(req, "x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (proto === "https") return true;
  if (proto === "http") {
    const host = (getHeader(req, "x-forwarded-host") ?? getHeader(req, "host") ?? "").toLowerCase();
    return !(host.startsWith("localhost") || host.startsWith("127.0.0.1") || host.startsWith("[::1]"));
  }
  if (req.socket?.encrypted) return true;
  const host = (getHeader(req, "x-forwarded-host") ?? getHeader(req, "host") ?? "").toLowerCase();
  if (host.startsWith("localhost") || host.startsWith("127.0.0.1") || host.startsWith("[::1]")) {
    return false;
  }
  return true;
}

export function isSameOriginRequest(req: ServerlessRequest): boolean {
  const origin = getHeader(req, "origin");
  if (!origin) return true; // Non-browser or same-origin requests without Origin header
  const expectedHost = (getHeader(req, "x-forwarded-host") ?? getHeader(req, "host") ?? "")
    .split(",")[0]
    ?.trim()
    .toLowerCase();
  if (!expectedHost) return false;
  try {
    const parsed = new URL(origin);
    return parsed.host.toLowerCase() === expectedHost;
  } catch {
    return false;
  }
}

export function parseCookies(req: ServerlessRequest): Record<string, string> {
  const header = getHeader(req, "cookie");
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function signPayload(payload: string): string {
  return createHmac("sha256", getSessionSecret()).update(payload, "utf8").digest("base64url");
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function isPasscodeConfigured(): boolean {
  return Boolean(process.env.OWNER_PASSCODE && process.env.OWNER_PASSCODE.length > 0);
}

export function verifyOwnerPasscode(submitted: string): boolean {
  const expected = process.env.OWNER_PASSCODE;
  if (!expected || !submitted) return false;
  const submittedDigest = createHash("sha256").update(submitted, "utf8").digest();
  const expectedDigest = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(submittedDigest, expectedDigest);
}

export function buildOwnerSessionCookieHeader(req: ServerlessRequest): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const expSec = nowSec + OWNER_SESSION_MAX_AGE_SEC;
  const nonce = randomBytes(16).toString("base64url");
  const payload = `${COOKIE_VERSION}.${nowSec}.${expSec}.${nonce}`;
  const sig = signPayload(payload);
  const token = `${payload}.${sig}`;
  const attrs = [
    `${OWNER_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    `Max-Age=${OWNER_SESSION_MAX_AGE_SEC}`,
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (isHttpsRequest(req)) {
    attrs.push("Secure");
  }
  return attrs.join("; ");
}

export function buildClearOwnerSessionCookieHeader(req: ServerlessRequest): string {
  const attrs = [
    `${OWNER_COOKIE_NAME}=`,
    "Path=/",
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (isHttpsRequest(req)) {
    attrs.push("Secure");
  }
  return attrs.join("; ");
}

export function hasValidOwnerSession(req: ServerlessRequest): boolean {
  const cookies = parseCookies(req);
  const rawToken = cookies[OWNER_COOKIE_NAME];
  if (!rawToken) return false;

  const parts = rawToken.split(".");
  if (parts.length !== 5) return false;

  const [version, issuedRaw, expRaw, nonce, providedSig] = parts;
  if (version !== COOKIE_VERSION || !issuedRaw || !expRaw || !nonce || !providedSig) {
    return false;
  }

  const payload = `${version}.${issuedRaw}.${expRaw}.${nonce}`;
  const expectedSig = signPayload(payload);
  if (!safeEqualStrings(providedSig, expectedSig)) {
    return false;
  }

  const issuedSec = Number(issuedRaw);
  const expSec = Number(expRaw);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(issuedSec) || !Number.isFinite(expSec)) return false;
  if (issuedSec > nowSec + 300) return false; // reject far-future issued timestamps
  if (nowSec >= expSec) return false;

  return true;
}

export async function readJsonBody(req: ServerlessRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === "string") {
    const trimmed = req.body.trim();
    return trimmed ? (JSON.parse(trimmed) as Record<string, unknown>) : {};
  }
  if (Buffer.isBuffer(req.body)) {
    const trimmed = req.body.toString("utf8").trim();
    return trimmed ? (JSON.parse(trimmed) as Record<string, unknown>) : {};
  }
  if (typeof req.on === "function") {
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    await new Promise<void>((resolve, reject) => {
      req.on!("data", (chunk: Uint8Array | string) => {
        const buf = typeof chunk === "string" ? Buffer.from(chunk) : Buffer.from(chunk);
        totalBytes += buf.length;
        if (totalBytes > 64 * 1024) {
          reject(new Error("Request body too large."));
          return;
        }
        chunks.push(buf);
      });
      req.on!("end", () => resolve());
      req.on!("error", (err: Error) => reject(err));
    });
    const raw = Buffer.concat(chunks).toString("utf8").trim();
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  }
  return {};
}

// Lightweight per-IP failed login throttle (helps mitigate brute-force attempts)
const MAX_FAILED_ATTEMPTS = 8;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
const failedAttemptsByIp = new Map<string, { count: number; resetAt: number }>();

function getClientIp(req: ServerlessRequest): string {
  const fwd = getHeader(req, "x-forwarded-for")?.split(",")[0]?.trim();
  if (fwd) return fwd;
  return req.socket?.remoteAddress || "unknown";
}

export function checkLoginRateLimit(req: ServerlessRequest): { allowed: boolean; retryAfterSec: number } {
  const ip = getClientIp(req);
  const entry = failedAttemptsByIp.get(ip);
  if (!entry) return { allowed: true, retryAfterSec: 0 };
  if (Date.now() >= entry.resetAt) {
    failedAttemptsByIp.delete(ip);
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= MAX_FAILED_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - Date.now()) / 1000)),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordLoginFailure(req: ServerlessRequest): void {
  const ip = getClientIp(req);
  const now = Date.now();
  const entry = failedAttemptsByIp.get(ip);
  if (!entry || now >= entry.resetAt) {
    failedAttemptsByIp.set(ip, { count: 1, resetAt: now + LOCKOUT_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function clearLoginFailures(req: ServerlessRequest): void {
  failedAttemptsByIp.delete(getClientIp(req));
}
