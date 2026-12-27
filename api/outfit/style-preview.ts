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
    const { selectedItems, profile, prompt } = body;
    if (!Array.isArray(selectedItems) || selectedItems.length === 0) {
      res.status(400).json({ error: "Select at least one garment to generate a styling preview." });
      return;
    }

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: "gemini-3.5-flash-lite",
      system_instruction:
        "You are a tailored menswear styling assistant producing a concise fit, proportion, and layering preview tailored to the user's body specs and the chosen pieces. Be crisp, concrete, and realistic about drape, hem breaks, collar/cuff layering, and color contrast.",
      input: JSON.stringify({
        context: typeof prompt === "string" ? prompt : "",
        body: profile?.body ?? {},
        sizing_targets: profile?.sizing_targets ?? {},
        selected_items: selectedItems,
      }),
      generation_config: { thinking_level: "minimal" },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            headline: { type: "string" },
            backdrop_theme: {
              type: "string",
              enum: [
                "plain_studio",
                "limestone_office",
                "overcast_slate",
                "concrete_gym",
                "warm_evening",
              ],
            },
            proportion_note: { type: "string" },
            layering_steps: {
              type: "array",
              items: { type: "string" },
            },
            color_harmony: { type: "string" },
          },
          required: ["headline", "backdrop_theme", "proportion_note", "layering_steps", "color_harmony"],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: "No styling preview returned from Gemini." });
      return;
    }
    res.status(200).json({ preview: JSON.parse(rawText) });
  } catch (err) {
    const { status, message } = parseGeminiError(err);
    res.status(status).json({ error: message });
  }
}
