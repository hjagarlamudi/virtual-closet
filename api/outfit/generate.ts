import {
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
    const { prompt, constraints, weather, items, profile } = body;
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: "Your closet has no items to build an outfit from." });
      return;
    }

    const safeConstraints =
      constraints && typeof constraints === "object"
        ? (constraints as Record<string, string>)
        : {};
    const compactItems = items
      .filter((it: Record<string, unknown>) => safeConstraints[String(it.category)] !== "disabled")
      .map((it: Record<string, unknown>) => {
        const out: { item_id: number } & Record<string, unknown> = {
          item_id: Number(it.item_id),
          category: it.category,
          subcategory: it.subcategory ?? it.sub_type ?? "",
          color_family: it.color_family,
        };
        if (typeof it.title === "string" && it.title.trim()) out.title = it.title.trim();
        if (typeof it.brand === "string" && it.brand.trim()) out.brand = it.brand.trim();
        if (typeof it.color_note === "string" && it.color_note.trim()) {
          out.color_note = it.color_note.trim();
        }
        if (Array.isArray(it.materials) && it.materials.length > 0) out.materials = it.materials;
        if (Array.isArray(it.use_tags) && it.use_tags.length > 0) out.use_tags = it.use_tags;
        return out;
      });

    const safeWeather =
      typeof weather === "string" && ["hot", "mild", "cold", "rainy"].includes(weather)
        ? weather
        : "mild";
    const userPrompt =
      typeof prompt === "string" && prompt.trim()
        ? prompt.trim()
        : `Put together a versatile, well-proportioned outfit suited for ${safeWeather} weather.`;

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: "gemini-3.5-flash-lite",
      system_instruction:
        "You are a personal wardrobe stylist. Build one cohesive outfit strictly using item_id values that exist in the provided wardrobe array. Match the specified weather condition (hot, mild, cold, or rainy) thoughtfully when selecting layers and fabrics. Respect every category constraint: 'required' means select at least 1 item from that category if any exist in the wardrobe; 'disabled' means never select any item from that category; 'optional' means include only if it elevates the outfit. Output concise, practical styling notes without fluff.",
      input: JSON.stringify({
        request: userPrompt,
        weather: safeWeather,
        category_constraints: safeConstraints,
        sizing_and_body: profile?.sizing_targets ?? {},
        wardrobe: compactItems,
      }),
      generation_config: { thinking_level: "minimal" },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            title: { type: "string" },
            setting_mood: {
              type: "string",
              enum: ["studio", "office", "cold_weather", "gym", "evening", "casual_day"],
            },
            selected_item_ids: {
              type: "array",
              items: { type: "string" },
            },
            rationale: { type: "string" },
            missing_note: { type: "string" },
          },
          required: ["title", "setting_mood", "selected_item_ids", "rationale"],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: "No outfit returned from Gemini." });
      return;
    }
    const parsed = JSON.parse(rawText);
    const validIds = new Set(compactItems.map((i) => i.item_id));
    parsed.selected_item_ids = Array.isArray(parsed.selected_item_ids)
      ? parsed.selected_item_ids
          .map((id: unknown) => Number(id))
          .filter((id: number) => Number.isInteger(id) && validIds.has(id))
      : [];

    res.status(200).json({ outfit: parsed });
  } catch (err) {
    const { status, message } = parseGeminiError(err);
    res.status(status).json({ error: message });
  }
}
