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
    const {
      mode,
      prompt,
      constraints,
      weather,
      local_weather,
      items,
      profile,
      excluded_signatures,
      pinned_item_ids,
    } = body;
    const isPromptOnly = mode === "prompt";
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: "Your closet has no items to build an outfit from." });
      return;
    }
    if (isPromptOnly && (typeof prompt !== "string" || !prompt.trim())) {
      res.status(400).json({ error: "Enter a description of the outfit or occasion first." });
      return;
    }

    const canonicalSig = (ids: number[]): string =>
      Array.from(new Set(ids.filter((id) => Number.isInteger(id) && id > 0)))
        .sort((a, b) => a - b)
        .join("|");

    const pinnedSet = new Set<number>(
      Array.isArray(pinned_item_ids)
        ? pinned_item_ids
            .map((raw) => Number(raw))
            .filter((n) => Number.isInteger(n) && n > 0)
        : []
    );

    const excludedSet = new Set<string>(
      Array.isArray(excluded_signatures)
        ? excluded_signatures
            .map((s) => (typeof s === "string" ? s.trim() : ""))
            .filter(Boolean)
            .map((sig) =>
              canonicalSig(
                sig
                  .split("|")
                  .map((p) => Number(p))
              )
            )
            .filter(Boolean)
        : []
    );

    const safeConstraints =
      constraints && typeof constraints === "object"
        ? (constraints as Record<string, string>)
        : {};
    const compactItems = items
      .filter((it: Record<string, unknown>) => {
        const numId = Number(it.item_id);
        return pinnedSet.has(numId) || safeConstraints[String(it.category)] !== "disabled";
      })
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

    const validIds = new Set(compactItems.map((i) => i.item_id));
    const validPinnedIds = Array.from(pinnedSet).filter((id) => validIds.has(id));

    const safeWeather =
      !isPromptOnly &&
      typeof weather === "string" &&
      ["hot", "mild", "cold", "rainy"].includes(weather)
        ? weather
        : !isPromptOnly
          ? "mild"
          : null;

    let safeLocalWeather: Record<string, unknown> | null = null;
    if (!isPromptOnly && local_weather && typeof local_weather === "object") {
      const lw = local_weather as Record<string, unknown>;
      const tempF = typeof lw.temperature_f === "number" && Number.isFinite(lw.temperature_f)
        ? Math.round(lw.temperature_f)
        : null;
      const condition = typeof lw.condition === "string" && lw.condition.trim()
        ? lw.condition.trim()
        : null;
      if (tempF !== null && condition) {
        safeLocalWeather = {
          temperature_f: tempF,
          condition,
          precipitation_in:
            typeof lw.precipitation_in === "number" && Number.isFinite(lw.precipitation_in)
              ? Math.max(0, Number(lw.precipitation_in.toFixed(2)))
              : 0,
          rain_in:
            typeof lw.rain_in === "number" && Number.isFinite(lw.rain_in)
              ? Math.max(0, Number(lw.rain_in.toFixed(2)))
              : 0,
        };
        if (typeof lw.high_f === "number" && Number.isFinite(lw.high_f)) {
          safeLocalWeather.high_f = Math.round(lw.high_f);
        }
        if (typeof lw.low_f === "number" && Number.isFinite(lw.low_f)) {
          safeLocalWeather.low_f = Math.round(lw.low_f);
        }
        if (
          typeof lw.peak_precip_probability === "number" &&
          Number.isFinite(lw.peak_precip_probability)
        ) {
          safeLocalWeather.peak_precip_probability = Math.min(
            100,
            Math.max(0, Math.round(lw.peak_precip_probability))
          );
        }
        if (typeof lw.peak_precip_time === "string" && lw.peak_precip_time.trim()) {
          safeLocalWeather.peak_precip_time = lw.peak_precip_time.trim();
        }
        if (typeof lw.forecast_later_wet === "boolean") {
          safeLocalWeather.forecast_later_wet = lw.forecast_later_wet;
        }
        if (typeof lw.later_wet_condition === "string" && lw.later_wet_condition.trim()) {
          safeLocalWeather.later_wet_condition = lw.later_wet_condition.trim();
        }
        if (typeof lw.rest_of_day_summary === "string" && lw.rest_of_day_summary.trim()) {
          safeLocalWeather.rest_of_day_summary = lw.rest_of_day_summary.trim();
        }
        if (typeof lw.location === "string" && lw.location.trim()) {
          safeLocalWeather.location = lw.location.trim();
        }
        if (typeof lw.weather_code === "number" && Number.isFinite(lw.weather_code)) {
          safeLocalWeather.weather_code = Math.round(lw.weather_code);
        }
      }
    }

    const safeStyleProfile: Record<string, unknown> = {};
    const rawStyle = profile?.style_profile;
    if (rawStyle && typeof rawStyle === "object") {
      const sp = rawStyle as Record<string, unknown>;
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

    const weatherSummaryForDefault = safeLocalWeather
      ? typeof safeLocalWeather.rest_of_day_summary === "string"
        ? safeLocalWeather.rest_of_day_summary
        : `${safeLocalWeather.temperature_f}°F and ${String(safeLocalWeather.condition).toLowerCase()}`
      : safeWeather
        ? `${safeWeather} weather`
        : "everyday versatility";

    const userPrompt =
      typeof prompt === "string" && prompt.trim()
        ? prompt.trim()
        : `Put together a versatile, well-proportioned outfit suited for ${weatherSummaryForDefault}.`;

    const inputPayload: Record<string, unknown> = {
      request: userPrompt,
      category_constraints: safeConstraints,
      sizing_and_body: profile?.sizing_targets ?? {},
      wardrobe: compactItems,
    };
    if (validPinnedIds.length > 0) {
      inputPayload.pinned_item_ids = validPinnedIds.map(String);
    }
    if (!isPromptOnly && safeWeather) {
      inputPayload.weather_preset = safeWeather;
    }
    if (!isPromptOnly && safeLocalWeather) {
      inputPayload.local_weather = safeLocalWeather;
    }
    if (Object.keys(safeStyleProfile).length > 0) {
      inputPayload.style_profile = safeStyleProfile;
    }
    if (excludedSet.size > 0) {
      inputPayload.excluded_outfit_signatures = Array.from(excludedSet);
    }

    const ai = getGeminiClient();

    const runInteraction = async (extraDirective?: string) => {
      const payload = extraDirective
        ? { ...inputPayload, deduplication_note: extraDirective }
        : inputPayload;
      const interaction = await ai.interactions.create({
        model: "gemini-3.5-flash-lite",
        system_instruction:
          "You are a personal wardrobe stylist. Build one cohesive outfit strictly using item_id values that exist in the provided wardrobe array. When pinned_item_ids is provided, you MUST include every single ID in pinned_item_ids inside selected_item_ids (even if its category is marked 'disabled'), and build the remaining required and optional unlocked slots strictly around those pinned pieces so colors, formality, and layers harmonize cleanly. Never repeat any exact item combination whose sorted pipe-delimited item_id signature appears in excluded_outfit_signatures — pick a meaningfully fresh combination instead. When local_weather is provided, prioritize BOTH current conditions and the full rest-of-day forecast through midnight (high_f/low_f temperature swing, peak_precip_probability, peak_precip_time, forecast_later_wet, later_wet_condition, and rest_of_day_summary) over weather_preset. Plan for changing conditions later today: include removable layers or outerwear when temperatures drop or warm up across the day, and choose weather-appropriate outerwear and water-resistant footwear whenever rain or snow is forecast later even if it is currently dry. When local_weather is omitted and weather_preset is provided, match weather_preset (hot, mild, cold, or rainy) thoughtfully. When both local_weather and weather_preset are omitted (prompt-only mode), follow ONLY the user's request, pinned_item_ids (if any), style_profile, and category_constraints — infer occasion, formality, and weather purely from the request itself and do not assume any external preset. When style_profile is provided, tailor silhouettes, color harmony, and pieces to the user's age, gender, skinTone, and stylePreferences (strictly respecting any noted dislikes or things to avoid). Respect every category constraint for unlocked slots: 'required' means select at least 1 item from that category if any exist in the wardrobe; 'disabled' means never select any unlocked item from that category; 'optional' means include only if it elevates the outfit. Output concise, practical styling notes without fluff.",
        input: JSON.stringify(payload),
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
        throw new Error("No outfit returned from Gemini.");
      }
      const parsed = JSON.parse(rawText);
      const rawSelected = Array.isArray(parsed.selected_item_ids)
        ? parsed.selected_item_ids
            .map((id: unknown) => Number(id))
            .filter((id: number) => Number.isInteger(id) && validIds.has(id))
        : [];
      // Deterministically guarantee all pinned items stay locked in the returned outfit
      const merged: number[] = [];
      const seen = new Set<number>();
      for (const pid of validPinnedIds) {
        if (!seen.has(pid)) {
          seen.add(pid);
          merged.push(pid);
        }
      }
      for (const id of rawSelected) {
        if (!seen.has(id)) {
          seen.add(id);
          merged.push(id);
        }
      }
      parsed.selected_item_ids = merged;
      return parsed;
    };

    let parsed = await runInteraction();
    const firstSig = canonicalSig(parsed.selected_item_ids);
    if (firstSig && excludedSet.has(firstSig)) {
      const retry = await runInteraction(
        `Your previous selection (${firstSig}) matched an already-saved outfit. Pick a different combination of unlocked items (while keeping all pinned_item_ids) not in excluded_outfit_signatures.`
      );
      const retrySig = canonicalSig(retry.selected_item_ids);
      if (retry.selected_item_ids.length > 0 && !excludedSet.has(retrySig)) {
        parsed = retry;
      }
    }

    res.status(200).json({ outfit: parsed });
  } catch (err) {
    const { status, message } = parseGeminiError(err);
    res.status(status).json({ error: message });
  }
}
