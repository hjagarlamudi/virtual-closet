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
    const { outfitName, occasion, note, items, styleProfile } = body;
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: "Select at least one item to get AI feedback." });
      return;
    }

    const compactItems = items.slice(0, 15).map((it: Record<string, unknown>) => {
      const out: Record<string, unknown> = {
        category: it.category,
        subcategory: it.subcategory ?? it.sub_type ?? "",
        color_family: it.color_family,
      };
      if (typeof it.title === "string" && it.title.trim()) out.title = it.title.trim();
      if (typeof it.brand === "string" && it.brand.trim()) out.brand = it.brand.trim();
      if (typeof it.color_note === "string" && it.color_note.trim()) {
        out.color_note = it.color_note.trim();
      }
      if (typeof it.tag_size === "string" && it.tag_size.trim()) {
        out.tag_size = it.tag_size.trim();
      }
      if (Array.isArray(it.materials) && it.materials.length > 0) out.materials = it.materials;
      if (it.measurements && typeof it.measurements === "object") out.measurements = it.measurements;
      if (Array.isArray(it.use_tags) && it.use_tags.length > 0) out.use_tags = it.use_tags;
      if (typeof it.notes === "string" && it.notes.trim()) out.notes = it.notes.trim();
      return out;
    });

    const safeStyleProfile: Record<string, unknown> = {};
    if (styleProfile && typeof styleProfile === "object") {
      const sp = styleProfile as Record<string, unknown>;
      if (typeof sp.age === "number" && Number.isFinite(sp.age) && sp.age > 0) {
        safeStyleProfile.age = Math.round(sp.age);
      }
      if (typeof sp.gender === "string" && sp.gender.trim()) {
        safeStyleProfile.gender = sp.gender.trim();
      }
      if (typeof sp.city === "string" && sp.city.trim()) {
        safeStyleProfile.city = sp.city.trim();
      }
      if (typeof sp.state === "string" && sp.state.trim()) {
        safeStyleProfile.state = sp.state.trim();
      }
      if (typeof sp.skinTone === "string" && sp.skinTone.trim()) {
        safeStyleProfile.skinTone = sp.skinTone.trim();
      }
      if (typeof sp.stylePreferences === "string" && sp.stylePreferences.trim()) {
        safeStyleProfile.stylePreferences = sp.stylePreferences.trim();
      }
    }

    const payload: Record<string, unknown> = {
      items: compactItems,
    };
    if (typeof outfitName === "string" && outfitName.trim()) {
      payload.outfit_name = outfitName.trim();
    }
    if (typeof occasion === "string" && occasion.trim()) {
      payload.occasion = occasion.trim();
    }
    if (typeof note === "string" && note.trim()) {
      payload.note = note.trim();
    }
    if (Object.keys(safeStyleProfile).length > 0) {
      payload.style_profile = safeStyleProfile;
    }

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: "gemini-3.5-flash-lite",
      system_instruction:
        "You are a concise, constructive wardrobe stylist. Review the outfit items (colors, fits, materials, occasion, notes) and any provided style_profile context. Give practical feedback in 3 to 4 crisp sentences: (1) how well the colors, textures, and proportions work together, (2) fit/occasion suitability relative to their style_profile, and (3) one specific, actionable styling tweak or swap suggestion if helpful. Plain text only—no markdown headers or bullet lists.",
      input: JSON.stringify(payload),
      generation_config: { thinking_level: "minimal" },
      store: false,
    });

    const feedback = interaction.output_text?.trim();
    if (!feedback) {
      res.status(502).json({ error: "No feedback returned from Gemini." });
      return;
    }

    res.status(200).json({ feedback });
  } catch (err) {
    const { status, message } = parseGeminiError(err);
    res.status(status).json({ error: message });
  }
}
