export async function readApiJson<T = Record<string, any>>(
  res: Response,
  fallbackError: string
): Promise<T> {
  const contentType = res.headers.get('content-type') ?? '';
  const rawText = await res.text();
  let parsed: Record<string, unknown> | null = null;

  if (rawText && (contentType.includes('application/json') || rawText.trim().startsWith('{'))) {
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const serverMsg =
      parsed && typeof parsed.error === 'string' && parsed.error.trim()
        ? parsed.error.trim()
        : parsed && typeof parsed.message === 'string' && parsed.message.trim()
          ? parsed.message.trim()
          : '';
    if (serverMsg) {
      throw new Error(serverMsg);
    }

    const plainSnippet = rawText
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 180);
    const statusLabel = res.statusText ? `${res.status} ${res.statusText}` : `HTTP ${res.status}`;
    throw new Error(plainSnippet ? `${statusLabel}: ${plainSnippet}` : `${fallbackError} (${statusLabel})`);
  }

  if (!parsed) {
    throw new Error(
      rawText
        ? `Unexpected non-JSON response from server (HTTP ${res.status}).`
        : `${fallbackError} (empty response).`
    );
  }

  return parsed as T;
}
