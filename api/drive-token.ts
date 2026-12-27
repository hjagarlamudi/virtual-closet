import {
  hasValidOwnerSession,
  isSameOriginRequest,
  setNoStore,
  type ServerlessRequest,
  type ServerlessResponse,
} from "./_lib/ownerSession.js";

interface TokenCache {
  accessToken: string;
  expiresAt: number;
}

let cachedServerToken: TokenCache | null = null;

export default async function handler(req: ServerlessRequest, res: ServerlessResponse) {
  setNoStore(res);

  if (req.method === "OPTIONS") {
    res.setHeader("Allow", "GET, POST, OPTIONS");
    res.status(204).end();
    return;
  }
  if (req.method && req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST, OPTIONS");
    res.status(405).json({ error: "Method not allowed. Use GET or POST." });
    return;
  }
  if (req.method === "POST" && !isSameOriginRequest(req)) {
    res.status(403).json({ error: "Cross-origin token requests are not allowed." });
    return;
  }
  if (!hasValidOwnerSession(req)) {
    res.status(401).json({ error: "Unauthorized. Owner sign-in is required." });
    return;
  }

  // Return cached token if valid with at least 60s remaining
  if (cachedServerToken && Date.now() < cachedServerToken.expiresAt - 60_000) {
    const remainingSec = Math.round((cachedServerToken.expiresAt - Date.now()) / 1000);
    res.status(200).json({
      access_token: cachedServerToken.accessToken,
      expires_in: remainingSec,
    });
    return;
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const refreshToken = process.env.GOOGLE_REFRESH_TOKEN;

  if (!clientId || !clientSecret || !refreshToken) {
    res.status(500).json({
      error:
        "GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REFRESH_TOKEN must be configured in Vercel environment variables or Settings > Secrets.",
    });
    return;
  }

  try {
    const params = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    });

    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
    });

    const payload = (await tokenRes.json().catch(() => ({}))) as Record<string, unknown>;

    if (!tokenRes.ok || typeof payload.access_token !== "string") {
      const errDescription =
        typeof payload.error_description === "string"
          ? payload.error_description
          : typeof payload.error === "string"
            ? payload.error
            : "Failed to exchange refresh token with Google OAuth2.";
      res.status(502).json({ error: errDescription });
      return;
    }

    const accessToken = payload.access_token;
    const expiresInSec = Number(payload.expires_in) || 3600;

    cachedServerToken = {
      accessToken,
      expiresAt: Date.now() + expiresInSec * 1000,
    };

    res.status(200).json({
      access_token: accessToken,
      expires_in: expiresInSec,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to connect to Google OAuth2 token endpoint.";
    res.status(502).json({ error: message });
  }
}
