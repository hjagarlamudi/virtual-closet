import {
  buildClearOwnerSessionCookieHeader,
  isSameOriginRequest,
  setNoStore,
  type ServerlessRequest,
  type ServerlessResponse,
} from "./_lib/ownerSession.js";

export default function handler(req: ServerlessRequest, res: ServerlessResponse) {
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
    res.status(403).json({ error: "Cross-origin logout requests are not allowed." });
    return;
  }

  res.setHeader("Set-Cookie", buildClearOwnerSessionCookieHeader(req));
  res.status(200).json({ authenticated: false });
}
