import {
  buildOwnerSessionCookieHeader,
  checkLoginRateLimit,
  clearLoginFailures,
  isPasscodeConfigured,
  isSameOriginRequest,
  readJsonBody,
  recordLoginFailure,
  setNoStore,
  verifyOwnerPasscode,
  type ServerlessRequest,
  type ServerlessResponse,
} from "./_lib/ownerSession.js";

export default async function handler(req: ServerlessRequest, res: ServerlessResponse) {
  setNoStore(res);

  if (req.method === "OPTIONS") {
    res.setHeader("Allow", "POST, OPTIONS");
    res.status(204).end();
    return;
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    res.status(405).json({ error: "Method not allowed. Use POST." });
    return;
  }
  if (!isSameOriginRequest(req)) {
    res.status(403).json({ error: "Cross-origin login requests are not allowed." });
    return;
  }
  if (!isPasscodeConfigured()) {
    res.status(503).json({
      error: "Owner passcode is not configured on the server. Set OWNER_PASSCODE in your environment variables.",
    });
    return;
  }

  const rateLimit = checkLoginRateLimit(req);
  if (!rateLimit.allowed) {
    res.setHeader("Retry-After", String(rateLimit.retryAfterSec));
    res.status(429).json({
      error: "Too many failed attempts. Please wait a few minutes and try again.",
    });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch {
    res.status(400).json({ error: "Invalid JSON request body." });
    return;
  }

  const passcode = typeof body.passcode === "string" ? body.passcode : "";
  if (!passcode || !verifyOwnerPasscode(passcode)) {
    recordLoginFailure(req);
    res.status(401).json({ error: "Incorrect passcode." });
    return;
  }

  clearLoginFailures(req);
  res.setHeader("Set-Cookie", buildOwnerSessionCookieHeader(req));
  res.status(200).json({ authenticated: true });
}
