import {
  CATEGORIES,
  COLOR_FAMILIES,
  getGeminiClient,
  parseGeminiError,
  readJsonBody,
  type ServerlessRequest,
  type ServerlessResponse,
} from "../_lib/gemini.js";

const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MIN_IMAGE_BYTES = 1500;

interface ResolvedImage {
  dataUrl: string;
  sourceUrl: string;
}

function isPrivateIpAddress(ip: string): boolean {
  const lower = ip.toLowerCase();
  return (
    lower.startsWith("10.") ||
    lower.startsWith("127.") ||
    lower.startsWith("169.254.") ||
    lower.startsWith("192.168.") ||
    lower.startsWith("0.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(lower) ||
    lower === "::1" ||
    lower === "::" ||
    lower.startsWith("fc") ||
    lower.startsWith("fd") ||
    lower.startsWith("fe80") ||
    lower.startsWith("::ffff:127.") ||
    lower.startsWith("::ffff:10.") ||
    lower.startsWith("::ffff:192.168.") ||
    lower.startsWith("::ffff:169.254.")
  );
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL | null> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === "localhost" ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.includes(":")
  ) {
    return null;
  }
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(hostname)) {
    return isPrivateIpAddress(hostname) ? null : parsed;
  }
  const dns = await import("dns/promises");
  const resolved = await dns.lookup(hostname, { all: true }).catch(() => []);
  if (resolved.length === 0 || resolved.some((entry) => isPrivateIpAddress(entry.address))) {
    return null;
  }
  return parsed;
}

async function safeFetchPublicUrl(
  rawUrl: string,
  options: { timeoutMs?: number; accept?: string } = {}
): Promise<{ response: Response; finalUrl: string } | null> {
  const timeoutMs = options.timeoutMs ?? 3800;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let currentUrl = rawUrl;

  try {
    for (let hop = 0; hop < 5; hop += 1) {
      const safeUrl = await assertSafePublicUrl(currentUrl);
      if (!safeUrl) return null;

      const response = await fetch(safeUrl.toString(), {
        signal: controller.signal,
        redirect: "manual",
        headers: {
          "User-Agent": BROWSER_USER_AGENT,
          Accept:
            options.accept ??
            "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9",
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) return null;
        currentUrl = new URL(location, safeUrl).toString();
        continue;
      }

      return { response, finalUrl: safeUrl.toString() };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .trim();
}

function isUsefulProductImageUrl(candidate: string): boolean {
  const lower = candidate.toLowerCase();
  if (!lower.startsWith("http://") && !lower.startsWith("https://")) return false;
  if (/\.(svg|ico)(\?|$)/i.test(lower)) return false;
  if (
    /(sprite|favicon|1x1|spacer|pixel|tracking|captcha|spinner|loader|transparent-pixel|nav-sprite|amazon-logo|brand-logo)/i.test(
      lower
    )
  ) {
    return false;
  }
  return true;
}

function normalizeCandidateUrl(raw: string, baseUrl: string): string | null {
  const decoded = decodeHtmlEntities(raw);
  if (!decoded || decoded.startsWith("data:")) return null;
  try {
    const resolved = new URL(decoded, baseUrl).toString();
    return isUsefulProductImageUrl(resolved) ? resolved : null;
  } catch {
    return null;
  }
}

function collectJsonLdImages(node: unknown, out: string[]): void {
  if (!node || out.length >= 8) return;
  if (typeof node === "string") {
    out.push(node);
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      collectJsonLdImages(item, out);
      if (out.length >= 8) break;
    }
    return;
  }
  if (typeof node === "object") {
    const obj = node as Record<string, unknown>;
    if ("image" in obj) {
      collectJsonLdImages(obj.image, out);
    }
    if (typeof obj.contentUrl === "string") {
      out.push(obj.contentUrl);
    } else if (typeof obj.url === "string" && obj["@type"] === "ImageObject") {
      out.push(obj.url);
    }
    if (Array.isArray(obj["@graph"])) {
      collectJsonLdImages(obj["@graph"], out);
    }
  }
}

function extractMetaContent(html: string, attrName: string, attrValue: string): string[] {
  const results: string[] = [];
  const p1 = new RegExp(
    `<meta[^>]+${attrName}=["']${attrValue}["'][^>]+content=["']([^"']+)["']`,
    "gi"
  );
  const p2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+${attrName}=["']${attrValue}["']`,
    "gi"
  );
  for (const m of html.matchAll(p1)) {
    if (m[1]) results.push(m[1]);
  }
  for (const m of html.matchAll(p2)) {
    if (m[1]) results.push(m[1]);
  }
  return results;
}

function extractImageCandidatesFromHtml(html: string, baseUrl: string): string[] {
  const candidates: string[] = [];
  const add = (raw: string | undefined) => {
    if (!raw) return;
    const normalized = normalizeCandidateUrl(raw, baseUrl);
    if (normalized && !candidates.includes(normalized)) {
      candidates.push(normalized);
    }
  };

  // 1. Amazon high-res product image attributes
  const oldHires = html.match(/id=["']landingImage["'][^>]*data-old-hires=["']([^"']+)["']/i) ??
    html.match(/data-old-hires=["']([^"']+)["']/i);
  add(oldHires?.[1]);

  const dynamicImgMatch = html.match(/data-a-dynamic-image=["']([^"']+)["']/i);
  if (dynamicImgMatch?.[1]) {
    try {
      const parsed = JSON.parse(decodeHtmlEntities(dynamicImgMatch[1])) as Record<
        string,
        [number, number]
      >;
      const sorted = Object.entries(parsed).sort(
        (a, b) => (b[1]?.[0] ?? 0) * (b[1]?.[1] ?? 0) - (a[1]?.[0] ?? 0) * (a[1]?.[1] ?? 0)
      );
      for (const [imgUrl] of sorted.slice(0, 2)) {
        add(imgUrl);
      }
    } catch {
      // Ignore malformed dynamic image JSON
    }
  }

  const landingImgSrc =
    html.match(/id=["']landingImage["'][^>]*\bsrc=["']([^"']+)["']/i) ??
    html.match(/id=["']imgBlkFront["'][^>]*\bsrc=["']([^"']+)["']/i);
  add(landingImgSrc?.[1]);

  // 2. OpenGraph / Twitter product images
  for (const val of extractMetaContent(html, "property", "og:image:secure_url")) add(val);
  for (const val of extractMetaContent(html, "property", "og:image")) add(val);
  for (const val of extractMetaContent(html, "name", "twitter:image")) add(val);
  for (const val of extractMetaContent(html, "name", "twitter:image:src")) add(val);
  for (const val of extractMetaContent(html, "itemprop", "image")) add(val);

  // 3. JSON-LD Product / ImageObject metadata
  const ldMatches = [
    ...html.matchAll(
      /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
    ),
  ].slice(0, 4);
  for (const match of ldMatches) {
    const rawJson = match[1]?.trim();
    if (!rawJson) continue;
    try {
      const parsed = JSON.parse(rawJson);
      const ldImgs: string[] = [];
      collectJsonLdImages(parsed, ldImgs);
      for (const img of ldImgs) add(img);
    } catch {
      // Ignore invalid JSON-LD blocks
    }
  }

  return candidates.slice(0, 8);
}

function detectRasterMimeFromBytes(
  bytes: Uint8Array,
  headerContentType: string
): "image/jpeg" | "image/png" | "image/webp" | "image/gif" | "image/avif" | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "image/png";
  }
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
    return "image/gif";
  }
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  if (
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
    if (brand.startsWith("avif") || brand.startsWith("avis")) {
      return "image/avif";
    }
  }
  // Fallback only if server explicitly claims raster image
  const lowerCt = headerContentType.toLowerCase().split(";")[0]?.trim() ?? "";
  if (
    lowerCt === "image/jpeg" ||
    lowerCt === "image/png" ||
    lowerCt === "image/webp" ||
    lowerCt === "image/gif" ||
    lowerCt === "image/avif"
  ) {
    return lowerCt;
  }
  return null;
}

async function readResponseAsImageDataUrl(
  response: Response,
  sourceUrl: string
): Promise<ResolvedImage | null> {
  if (!response.ok) return null;
  const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
  if (contentType && !contentType.startsWith("image/")) return null;
  if (contentType.includes("svg") || contentType.includes("icon")) return null;

  const contentLength = Number(response.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_IMAGE_BYTES) {
    return null;
  }

  try {
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength < MIN_IMAGE_BYTES || buffer.byteLength > MAX_IMAGE_BYTES) {
      return null;
    }
    const bytes = new Uint8Array(buffer);
    const mime = detectRasterMimeFromBytes(bytes, contentType);
    if (!mime) return null;
    return {
      dataUrl: `data:${mime};base64,${Buffer.from(buffer).toString("base64")}`,
      sourceUrl,
    };
  } catch {
    return null;
  }
}

async function fetchFirstValidImage(candidates: string[]): Promise<ResolvedImage | null> {
  for (const imageUrl of candidates.slice(0, 5)) {
    const fetched = await safeFetchPublicUrl(imageUrl, {
      timeoutMs: 3200,
      accept: "image/webp,image/png,image/jpeg,image/avif,image/*;q=0.8",
    });
    if (!fetched) continue;
    const resolved = await readResponseAsImageDataUrl(fetched.response, fetched.finalUrl);
    if (resolved) return resolved;
  }
  return null;
}

function isHtmlBlockedCaptcha(html: string): boolean {
  return (
    /api-services-support@amazon\.com/i.test(html) ||
    /Type the characters you see in this image/i.test(html) ||
    /Robot Check/i.test(html) ||
    /cf-browser-verification/i.test(html) ||
    /validateCaptcha/i.test(html)
  );
}

function extractPageMetadataContext(html: string): string {
  const cleanText = (snippet: string) =>
    snippet
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/\s+/g, " ")
      .trim();

  const parts: string[] = [];
  const ogTitle = html.match(
    /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i
  );
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const prodTitle = html.match(/id=["']productTitle["'][^>]*>([\s\S]*?)<\/span>/i);
  if (prodTitle?.[1]) parts.push(`Title: ${cleanText(prodTitle[1])}`);
  else if (ogTitle?.[1]) parts.push(`Title: ${cleanText(ogTitle[1])}`);
  else if (titleMatch?.[1]) parts.push(`Title: ${cleanText(titleMatch[1])}`);

  const ogDesc = html.match(
    /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i
  );
  const metaDesc = html.match(
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i
  );
  if (ogDesc?.[1]) parts.push(`Description: ${cleanText(ogDesc[1])}`);
  else if (metaDesc?.[1]) parts.push(`Description: ${cleanText(metaDesc[1])}`);

  const ldMatches = [
    ...html.matchAll(
      /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
    ),
  ]
    .slice(0, 2)
    .map((m) => m[1]?.trim().slice(0, 1500))
    .filter(Boolean);
  if (ldMatches.length > 0) {
    parts.push(`Structured Data: ${ldMatches.join("\n")}`);
  }

  const sectionPatterns = [
    /id=["']productOverview_feature_div["'][^>]*>([\s\S]{0,8000})/i,
    /id=["']feature-bullets["'][^>]*>([\s\S]{0,8000})/i,
    /id=["']detailBullets_feature_div["'][^>]*>([\s\S]{0,8000})/i,
    /id=["']productFactsDesktop_feature_div["'][^>]*>([\s\S]{0,8000})/i,
    /id=["']productDescription["'][^>]*>([\s\S]{0,6000})/i,
  ];
  for (const pattern of sectionPatterns) {
    const match = html.match(pattern);
    if (match?.[1]) {
      const txt = cleanText(match[1]).slice(0, 1400);
      if (txt.length > 20) parts.push(`Specs: ${txt}`);
    }
  }

  const bodyOnly = html.replace(/<head[\s\S]*?<\/head>/i, "");
  const stripped = cleanText(bodyOnly);
  const specSnippets = stripped
    .match(
      /[^.?!;]{0,60}(?:\b\d{1,3}%\s*(?:cotton|polyester|nylon|wool|linen|spandex|elastane|rayon|modal|bamboo|viscose|fleece|lyocell|silk|acrylic)\b|\b(?:fabric|material)\s*type\b|\binseam\b|\bwaist\b|\bpit\s*to\s*pit\b|\brise\b|\bchest\b)[^.?!;]{0,90}/gi
    )
    ?.slice(0, 8);
  if (specSnippets && specSnippets.length > 0) {
    const uniqueSnippets = [...new Set(specSnippets.map((s) => s.trim()))];
    parts.push(`Matched Specs: ${uniqueSnippets.join(" | ")}`);
  }

  return parts.join("\n").slice(0, 5500);
}

async function searchProductImage(
  ai: ReturnType<typeof getGeminiClient>,
  searchQuery: string
): Promise<ResolvedImage | null> {
  const cleaned = searchQuery.trim().slice(0, 200);
  if (!cleaned) return null;

  try {
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: `Find official retail product pages for this clothing item: ${cleaned}`,
      tools: [{ type: "google_search" }],
      generation_config: { thinking_level: "minimal" },
      store: false,
    });

    const citedUrls: string[] = [];
    const addCited = (url: unknown) => {
      if (typeof url === "string" && /^https?:\/\//i.test(url) && !citedUrls.includes(url)) {
        citedUrls.push(url);
      }
    };

    for (const step of interaction.steps ?? []) {
      if (step.type === "model_output") {
        for (const block of step.content ?? []) {
          if (block.type === "text") {
            for (const ann of block.annotations ?? []) {
              if (ann.type === "url_citation") {
                addCited(ann.url);
              }
            }
          }
        }
      } else if ((step as { type?: string }).type === "google_search_result") {
        const resultList = (step as { result?: Array<{ url?: string }> }).result;
        if (Array.isArray(resultList)) {
          for (const item of resultList) {
            addCited(item?.url);
          }
        }
      }
    }

    if (citedUrls.length === 0) return null;

    const pageResults = await Promise.allSettled(
      citedUrls.slice(0, 4).map(async (pageUrl) => {
        const fetched = await safeFetchPublicUrl(pageUrl, { timeoutMs: 2800 });
        if (!fetched) return [];
        const ct = (fetched.response.headers.get("content-type") ?? "").toLowerCase();
        if (ct.startsWith("image/")) {
          return [fetched.finalUrl];
        }
        if (!fetched.response.ok || !ct.includes("text/html")) return [];
        const html = (await fetched.response.text()).slice(0, 900_000);
        if (isHtmlBlockedCaptcha(html)) return [];
        return extractImageCandidatesFromHtml(html, fetched.finalUrl);
      })
    );

    const imageCandidates: string[] = [];
    for (const res of pageResults) {
      if (res.status === "fulfilled") {
        for (const img of res.value) {
          if (!imageCandidates.includes(img)) imageCandidates.push(img);
        }
      }
    }

    if (imageCandidates.length === 0) return null;
    return await fetchFirstValidImage(imageCandidates);
  } catch {
    return null;
  }
}

export default async function handler(req: ServerlessRequest, res: ServerlessResponse) {
  if (req.method === "OPTIONS") {
    res.setHeader("Allow", "POST, OPTIONS");
    res.status(204).end();
    return;
  }
  if (req.method && req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    res.status(405).json({ error: "Method not allowed. Use POST." });
    return;
  }

  let body: Record<string, any>;
  try {
    body = await readJsonBody(req);
  } catch {
    res.status(400).json({ error: "Invalid JSON request body." });
    return;
  }

  try {
    const { query, notes, imageOnly } = body;
    const rawQuery = typeof query === "string" ? query.trim() : "";
    const rawNotes = typeof notes === "string" ? notes.trim() : "";
    const ai = getGeminiClient();

    if (imageOnly) {
      const combinedQuery = [rawQuery, rawNotes].filter(Boolean).join(" ").trim();
      if (!combinedQuery) {
        res.status(400).json({ error: "Enter a product link or description to search for a photo." });
        return;
      }
      const urlMatchOnly = combinedQuery.match(/https?:\/\/[^\s]+/i);
      const urlOnly = urlMatchOnly ? urlMatchOnly[0].replace(/[),.;]+$/, "") : null;
      let resolved: ResolvedImage | null = null;
      if (urlOnly) {
        const fetched = await safeFetchPublicUrl(urlOnly, { timeoutMs: 3200 });
        if (fetched) {
          const ct = (fetched.response.headers.get("content-type") ?? "").toLowerCase();
          if (ct.startsWith("image/")) {
            resolved = await readResponseAsImageDataUrl(fetched.response, fetched.finalUrl);
          } else if (fetched.response.ok && ct.includes("text/html")) {
            const html = (await fetched.response.text()).slice(0, 1_200_000);
            if (!isHtmlBlockedCaptcha(html)) {
              const candidates = extractImageCandidatesFromHtml(html, fetched.finalUrl);
              resolved = await fetchFirstValidImage(candidates);
            }
          }
        }
      }
      if (!resolved) {
        const searchHint = urlOnly
          ? decodeURIComponent(new URL(urlOnly).pathname)
              .replace(/[/_\-+]+/g, " ")
              .replace(/\b(dp|gp|product|products|p|s|ref)\b/gi, " ")
              .replace(/\s+/g, " ")
              .trim()
          : combinedQuery;
        resolved = await searchProductImage(ai, searchHint || combinedQuery);
      }

      res.status(200).json({
        image_data_url: resolved?.dataUrl ?? null,
        image_source_url: resolved?.sourceUrl ?? null,
      });
      return;
    }

    if (!rawQuery && !rawNotes) {
      res.status(400).json({ error: "Paste a product link or describe the item first." });
      return;
    }

    const urlMatch = rawQuery.match(/https?:\/\/[^\s]+/i);
    const detectedUrl = urlMatch ? urlMatch[0].replace(/[),.;]+$/, "") : null;

    let fetchedContext = "";
    let slugHint = "";
    let blockedBySite = false;
    let htmlImageCandidates: string[] = [];
    let directImage: ResolvedImage | null = null;

    if (detectedUrl) {
      try {
        const parsedUrl = new URL(detectedUrl);
        if (parsedUrl.protocol === "http:" || parsedUrl.protocol === "https:") {
          slugHint = decodeURIComponent(parsedUrl.pathname)
            .replace(/[/_\-+]+/g, " ")
            .replace(/\b(dp|gp|product|products|p|s|ref)\b/gi, " ")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 260);

          const fetched = await safeFetchPublicUrl(parsedUrl.toString(), { timeoutMs: 3800 });
          if (fetched) {
            const { response: pageRes, finalUrl } = fetched;
            const contentType = (pageRes.headers.get("content-type") ?? "").toLowerCase();
            if (pageRes.ok && contentType.startsWith("image/")) {
              directImage = await readResponseAsImageDataUrl(pageRes, finalUrl);
            } else if (pageRes.ok && contentType.includes("text/html")) {
              const html = (await pageRes.text()).slice(0, 1_500_000);
              if (isHtmlBlockedCaptcha(html)) {
                blockedBySite = true;
              } else {
                fetchedContext = extractPageMetadataContext(html);
                htmlImageCandidates = extractImageCandidatesFromHtml(html, finalUrl);
              }
            } else if (
              pageRes.status === 403 ||
              pageRes.status === 503 ||
              pageRes.status === 429
            ) {
              blockedBySite = true;
            }
          } else {
            blockedBySite = true;
          }
        }
      } catch {
        // Invalid URL syntax — treat entire string as plain product text
      }
    }

    const catalogPromise = ai.interactions.create({
      model: "gemini-3.5-flash-lite",
      system_instruction:
        "You are a practical menswear garment cataloger. Parse a product link, scraped page metadata/specs, and/or user text describing clothing they bought (including multi-packs or multiple colors) and return 1 or more separate wardrobe item variants matching the schema. Extract exact fabric/material percentages (e.g. [{fiber:'cotton',pct:60},{fiber:'polyester',pct:40}]) whenever listed in the fetched page metadata or user notes—do NOT invent fake percentages if none are stated. Extract optional garment measurements in inches (waist_in, inseam_in, rise_in, pit_to_pit_in, length_in) whenever explicitly stated in the page specs, tag size (e.g. 34x32 -> waist_in:34, inseam_in:32), or user notes; otherwise use null. If the user specifies multiple colors (e.g. '5 shirts: 2 gray, 2 dark blue, 1 light blue'), split them into separate variant objects (3 objects with quantities 2, 2, 1) and map each color to the closest valid color_family while preserving the exact shade in color_note. Use concise lowercase PLURAL subcategory names (e.g. t-shirts, tank tops, long sleeve shirts, dress shirts, polos, sweaters, hoodies, overshirts, bomber jackets, rain shells, chinos, jeans, dress trousers, shorts, sneakers, boots, dress shoes, loafers, sandals, socks, belts, watches, scarves, gloves, caps, beanies; leave uncountable underwear as 'underwear'). Keep source_summary to 1 short sentence.",
      input: directImage
        ? [
            {
              type: "image",
              mime_type: directImage.dataUrl.slice(
                5,
                directImage.dataUrl.indexOf(";base64,")
              ),
              data: directImage.dataUrl.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, ""),
            },
            {
              type: "text",
              text: JSON.stringify({
                user_input: rawQuery,
                ...(rawNotes ? { pack_or_color_details: rawNotes } : {}),
                ...(slugHint ? { url_slug_hint: slugHint } : {}),
              }),
            },
          ]
        : JSON.stringify({
            user_input: rawQuery,
            ...(rawNotes ? { pack_or_color_details: rawNotes } : {}),
            ...(detectedUrl ? { url: detectedUrl } : {}),
            ...(slugHint ? { url_slug_hint: slugHint } : {}),
            fetched_page_metadata:
              fetchedContext ||
              "(page metadata unavailable — infer from user_input, url_slug_hint, and pack_or_color_details)",
          }),
      generation_config: { thinking_level: "minimal" },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            source_summary: { type: "string" },
            variants: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  title: { type: "string" },
                  category: { type: "string", enum: [...CATEGORIES] },
                  subcategory: { type: "string" },
                  brand: { type: "string" },
                  color_family: { type: "string", enum: [...COLOR_FAMILIES] },
                  color_note: { type: "string" },
                  tag_size: { type: "string" },
                  quantity: { type: "integer" },
                  materials: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        fiber: { type: "string" },
                        pct: { type: "integer" },
                      },
                      required: ["fiber", "pct"],
                    },
                  },
                  measurements: {
                    type: "object",
                    properties: {
                      waist_in: { type: ["number", "null"] },
                      inseam_in: { type: ["number", "null"] },
                      rise_in: { type: ["number", "null"] },
                      pit_to_pit_in: { type: ["number", "null"] },
                      length_in: { type: ["number", "null"] },
                    },
                  },
                  use_tags: {
                    type: "array",
                    items: { type: "string" },
                  },
                },
                required: [
                  "category",
                  "subcategory",
                  "color_family",
                  "quantity",
                  "materials",
                  "use_tags",
                ],
              },
            },
          },
          required: ["source_summary", "variants"],
        },
      },
    });

    // Run direct HTML image fetch or description search in parallel with cataloging when possible
    const initialImagePromise: Promise<ResolvedImage | null> = directImage
      ? Promise.resolve(directImage)
      : htmlImageCandidates.length > 0
        ? fetchFirstValidImage(htmlImageCandidates)
        : !detectedUrl
          ? searchProductImage(ai, rawQuery || rawNotes)
          : Promise.resolve(null);

    const [interaction, initialImage] = await Promise.all([catalogPromise, initialImagePromise]);

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: "No product details returned from Gemini." });
      return;
    }

    const parsed = JSON.parse(rawText);
    const variants = Array.isArray(parsed.variants) ? parsed.variants.slice(0, 12) : [];
    if (variants.length === 0) {
      res.status(422).json({
        error:
          "Could not identify any clothing items from that input. Try adding the brand, item type, and colors.",
      });
      return;
    }

    // If a URL was blocked or yielded no usable HTML image, fall back to searching using parsed details
    let resolvedImage = initialImage;
    if (!resolvedImage && detectedUrl) {
      const first = variants[0] as Record<string, unknown>;
      const fallbackQuery = [
        typeof first.brand === "string" ? first.brand : "",
        typeof first.title === "string" ? first.title : "",
        !first.title && typeof first.color_note === "string" ? first.color_note : "",
        !first.title && typeof first.subcategory === "string" ? first.subcategory : "",
      ]
        .filter(Boolean)
        .join(" ")
        .trim();
      resolvedImage = await searchProductImage(ai, fallbackQuery || slugHint || rawNotes);
    }

    res.status(200).json({
      source_summary: typeof parsed.source_summary === "string" ? parsed.source_summary : "",
      used_url_fallback: Boolean(detectedUrl && !fetchedContext && !directImage),
      blocked_by_site: Boolean(detectedUrl && blockedBySite && !fetchedContext && !directImage),
      image_data_url: resolvedImage?.dataUrl ?? null,
      image_source_url: resolvedImage?.sourceUrl ?? null,
      variants,
    });
  } catch (err) {
    const { status, message } = parseGeminiError(err);
    res.status(status).json({ error: message });
  }
}
