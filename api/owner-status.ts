import {
  hasValidOwnerSession,
  setNoStore,
  type ServerlessRequest,
  type ServerlessResponse,
} from "./_lib/ownerSession.js";

export default function handler(req: ServerlessRequest, res: ServerlessResponse) {
  setNoStore(res);

  if (req.method === "OPTIONS") {
    res.setHeader("Allow", "GET, OPTIONS");
    res.status(204).end();
    return;
  }
  if (req.method && req.method !== "GET") {
    res.setHeader("Allow", "GET, OPTIONS");
    res.status(405).json({ error: "Method not allowed. Use GET." });
    return;
  }

  const authenticated = hasValidOwnerSession(req);
  res.status(200).json({ authenticated });
}
