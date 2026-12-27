import {
  CATEGORIES,
  COLOR_FAMILIES,
  getGeminiClient,
  parseGeminiError,
  readJsonBody,
  type ServerlessRequest,
  type ServerlessResponse,
} from "../_lib/gemini.js";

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
    const { imageBase64, mimeType } = body;
    if (typeof imageBase64 !== "string" || !imageBase64.trim()) {
      res.status(400).json({ error: "Missing imageBase64 payload." });
      return;
    }

    const safeMime =
      typeof mimeType === "string" && /^image\/(jpeg|png|webp|heic|heif)$/i.test(mimeType)
        ? mimeType
        : "image/jpeg";
    const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: "gemini-3.5-flash-lite",
      system_instruction:
        "You are an expert menswear garment cataloger. Analyze the photo of a single garment and return accurate structured metadata matching the schema. Be concise and practical. Only estimate materials if visually plausible (otherwise return an empty array). Choose category and color_family strictly from the enum lists.",
      input: [
        {
          type: "image",
          mime_type: safeMime,
          data: cleanBase64,
        },
        {
          type: "text",
          text: `Extract metadata for this clothing item. Valid categories: ${CATEGORIES.join(", ")}. Valid color_family values: ${COLOR_FAMILIES.join(", ")}. Pick a concise lowercase PLURAL subcategory (e.g. t-shirts, tank tops, long sleeve shirts, dress shirts, polos, sweaters, hoodies, overshirts, bomber jackets, rain shells, chinos, jeans, dress trousers, shorts, sneakers, boots, dress shoes, loafers, sandals, socks, belts, watches, scarves, gloves, caps, beanies; leave uncountable underwear as 'underwear'). Include 1 to 3 practical use_tags such as casual, office, gym, travel, cold_weather, formal, evening.`,
        },
      ],
      generation_config: { thinking_level: "minimal" },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            category: { type: "string", enum: [...CATEGORIES] },
            subcategory: { type: "string" },
            brand: { type: "string" },
            color_family: { type: "string", enum: [...COLOR_FAMILIES] },
            color_note: { type: "string" },
            tag_size: { type: "string" },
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
            use_tags: {
              type: "array",
              items: { type: "string" },
            },
          },
          required: ["category", "subcategory", "color_family", "materials", "use_tags"],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: "No metadata returned from Gemini." });
      return;
    }

    const parsed = JSON.parse(rawText);
    res.status(200).json({ extracted: parsed });
  } catch (err) {
    const { status, message } = parseGeminiError(err);
    res.status(status).json({ error: message });
  }
}
