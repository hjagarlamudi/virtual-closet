import {
  getGeminiClient,
  parseGeminiError,
  readJsonBody,
  type ServerlessRequest,
  type ServerlessResponse,
} from "../_lib/gemini.js";

interface IncomingStop {
  location?: unknown;
  startDate?: unknown;
  endDate?: unknown;
  notes?: unknown;
}

interface IncomingWeatherSummary {
  location?: unknown;
  startDate?: unknown;
  endDate?: unknown;
  source?: unknown;
  summary?: unknown;
  highF?: unknown;
  lowF?: unknown;
  rainLikely?: unknown;
  precipProbability?: unknown;
  condition?: unknown;
}

function clampString(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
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

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch {
    res.status(400).json({ error: "Invalid JSON request body." });
    return;
  }

  try {
    const rawStops = Array.isArray(body.stops) ? body.stops : [];
    const rawItems = Array.isArray(body.items) ? body.items : [];

    const safeStops = rawStops
      .slice(0, 12)
      .filter((s): s is IncomingStop => Boolean(s) && typeof s === "object")
      .map((s) => {
        const notes = clampString(s.notes, 200);
        return {
          location: clampString(s.location, 120),
          startDate: clampString(s.startDate, 20),
          endDate: clampString(s.endDate, 20),
          ...(notes ? { notes } : {}),
        };
      })
      .filter((s) => s.location.length > 0);

    if (safeStops.length === 0) {
      res.status(400).json({ error: "Add at least one destination stop with a location." });
      return;
    }

    if (rawItems.length === 0) {
      res.status(400).json({ error: "Your closet has no eligible items to pack." });
      return;
    }

    const compactItems = rawItems
      .slice(0, 400)
      .filter((it): it is Record<string, unknown> => Boolean(it) && typeof it === "object")
      .map((it) => {
        const numId = Number(it.item_id);
        if (!Number.isInteger(numId) || numId <= 0) return null;
        const out: Record<string, unknown> = {
          item_id: String(numId),
          category: clampString(it.category, 40),
          subcategory: clampString(it.subcategory ?? it.sub_type, 60),
          color_family: clampString(it.color_family, 30),
        };
        const title = clampString(it.title, 100);
        if (title) out.title = title;
        const brand = clampString(it.brand, 60);
        if (brand) out.brand = brand;
        const colorNote = clampString(it.color_note, 60);
        if (colorNote) out.color_note = colorNote;
        const tagSize = clampString(it.tag_size, 30);
        if (tagSize) out.tag_size = tagSize;
        if (typeof it.quantity === "number" && Number.isFinite(it.quantity) && it.quantity > 1) {
          out.quantity = Math.min(99, Math.round(it.quantity));
        }
        if (Array.isArray(it.materials) && it.materials.length > 0) {
          out.materials = it.materials.slice(0, 6);
        }
        if (Array.isArray(it.use_tags) && it.use_tags.length > 0) {
          out.use_tags = it.use_tags.slice(0, 10).map((t) => clampString(t, 40)).filter(Boolean);
        }
        return out;
      })
      .filter((it): it is Record<string, unknown> => it !== null);

    if (compactItems.length === 0) {
      res.status(400).json({ error: "No valid closet items were provided." });
      return;
    }

    const validIdSet = new Set(compactItems.map((it) => String(it.item_id)));
    const isOutfitsOnly = body.mode === "outfits_only";

    const pinnedSeen = new Set<string>();
    const pinnedItemIds: string[] = [];
    if (!isOutfitsOnly && Array.isArray(body.pinnedItemIds)) {
      for (const rawId of body.pinnedItemIds) {
        const clean = String(rawId ?? "").trim();
        if (validIdSet.has(clean) && !pinnedSeen.has(clean)) {
          pinnedSeen.add(clean);
          pinnedItemIds.push(clean);
        }
      }
    }

    const lockedPackedSet = new Set<string>();
    const lockedPackedIds: string[] = [];
    if (isOutfitsOnly) {
      const rawPacked = Array.isArray(body.packedItemIds) ? body.packedItemIds : [];
      for (const rawId of rawPacked) {
        const clean = String(rawId ?? "").trim();
        if (validIdSet.has(clean) && !lockedPackedSet.has(clean)) {
          lockedPackedSet.add(clean);
          lockedPackedIds.push(clean);
        }
      }
      if (lockedPackedIds.length === 0) {
        res.status(400).json({ error: "Add at least one item to your packing checklist first." });
        return;
      }
    }

    const excludeSignatures = Array.isArray(body.excludeSignatures)
      ? body.excludeSignatures
          .slice(0, 30)
          .map((s) => clampString(s, 160))
          .filter(Boolean)
      : [];

    const rawWeather = Array.isArray(body.weatherSummaries) ? body.weatherSummaries : [];
    const safeWeather = rawWeather
      .slice(0, 12)
      .filter((w): w is IncomingWeatherSummary => Boolean(w) && typeof w === "object")
      .map((w) => {
        const entry: Record<string, unknown> = {
          location: clampString(w.location, 120),
          startDate: clampString(w.startDate, 20),
          endDate: clampString(w.endDate, 20),
          source: clampString(w.source, 20) || "fallback",
          summary: clampString(w.summary, 200),
        };
        if (typeof w.highF === "number" && Number.isFinite(w.highF)) {
          entry.highF = Math.round(w.highF);
        }
        if (typeof w.lowF === "number" && Number.isFinite(w.lowF)) {
          entry.lowF = Math.round(w.lowF);
        }
        if (typeof w.rainLikely === "boolean") {
          entry.rainLikely = w.rainLikely;
        }
        if (typeof w.precipProbability === "number" && Number.isFinite(w.precipProbability)) {
          entry.precipProbability = Math.min(100, Math.max(0, Math.round(w.precipProbability)));
        }
        const cond = clampString(w.condition, 60);
        if (cond) entry.condition = cond;
        return entry;
      });

    const safeStyleProfile: Record<string, unknown> = {};
    const profileObj = body.profile && typeof body.profile === "object"
      ? (body.profile as Record<string, unknown>)
      : null;
    const rawStyle = profileObj?.style_profile && typeof profileObj.style_profile === "object"
      ? (profileObj.style_profile as Record<string, unknown>)
      : null;
    if (rawStyle) {
      if (typeof rawStyle.age === "number" && Number.isFinite(rawStyle.age) && rawStyle.age > 0) {
        safeStyleProfile.age = Math.round(rawStyle.age);
      }
      const gender = clampString(rawStyle.gender, 40);
      if (gender) safeStyleProfile.gender = gender;
      const city = clampString(rawStyle.city, 80);
      if (city) safeStyleProfile.city = city;
      const state = clampString(rawStyle.state, 40);
      if (state) safeStyleProfile.state = state;
      const skinTone = clampString(rawStyle.skinTone, 60);
      if (skinTone) safeStyleProfile.skinTone = skinTone;
      const stylePreferences = clampString(rawStyle.stylePreferences, 600);
      if (stylePreferences) safeStyleProfile.stylePreferences = stylePreferences;
    }

    const tripName = clampString(body.tripName, 100) || "Upcoming Trip";
    const vibe = clampString(body.vibe, 500);

    const carryOnBags =
      typeof body.carryOnBags === "number" && Number.isFinite(body.carryOnBags) && body.carryOnBags >= 0
        ? Math.min(6, Math.round(body.carryOnBags))
        : 1;
    const checkedBags =
      typeof body.checkedBags === "number" && Number.isFinite(body.checkedBags) && body.checkedBags >= 0
        ? Math.min(8, Math.round(body.checkedBags))
        : 0;

    const payload: Record<string, unknown> = {
      trip_name: tripName,
      stops: safeStops,
      weather_summaries: safeWeather,
      luggage_capacity: {
        carry_on_bags: carryOnBags,
        checked_bags: checkedBags,
      },
      wardrobe: isOutfitsOnly
        ? compactItems.filter((it) => lockedPackedSet.has(String(it.item_id)))
        : compactItems,
    };
    if (isOutfitsOnly) {
      payload.packed_item_ids = lockedPackedIds;
      if (excludeSignatures.length > 0) {
        payload.previous_outfit_signatures = excludeSignatures;
      }
    } else if (pinnedItemIds.length > 0) {
      payload.pinned_item_ids = pinnedItemIds;
    }
    if (vibe) payload.trip_notes = vibe;
    if (Object.keys(safeStyleProfile).length > 0) payload.style_profile = safeStyleProfile;

    const systemInstruction = isOutfitsOnly
      ? "You are a travel capsule wardrobe stylist. Build 3 to 5 distinct, versatile situational outfit recommendations strictly using ONLY item_id values present in the provided packed_item_ids / wardrobe list.\n\nStrict rules:\n1. Every ID in every suggestedOutfits[].itemIds MUST exist in packed_item_ids.\n2. Name each outfit descriptively by weather, setting, or vibe (e.g., 'Rainy Dinner Outfit', 'Museum & Walking Layers', 'Easy Transit Comfort', 'Smart-Casual Evening', 'Sunny Afternoon Exploring') — do NOT use generic 'Day 1', 'Day 2' labels.\n3. When previous_outfit_signatures is provided, try to propose meaningfully different combinations (sorted pipe-delimited IDs) than the previous ones while staying coherent and practical.\n4. Account for EVERY stop's weather (if source is 'fallback', infer typical seasonal weather from location and dates), overall trip_notes, each stop's individual stops[].notes, luggage_capacity, and style_profile.\n5. Include a brief practical note for each outfit explaining when to wear it or why the pairing works."
      : "You are a travel capsule wardrobe stylist. Given a multi-stop trip itinerary, per-stop weather summaries, optional overall trip_notes, optional per-stop stops[].notes, optional pinned_item_ids, luggage_capacity, style_profile, and the user's wardrobe items, build a tight, versatile capsule packing list and situational outfit recommendations.\n\nStrict rules:\n1. Every ID in packedItemIds MUST exactly match an item_id string present in the provided wardrobe array.\n2. When pinned_item_ids is provided, you MUST include EVERY single ID from pinned_item_ids inside packedItemIds, and build the rest of the capsule packing list and suggestedOutfits thoughtfully around those locked pieces.\n3. Every ID in every suggestedOutfits[].itemIds MUST be a subset of packedItemIds.\n4. Pack lean and mix-and-match friendly — reuse bottoms, outerwear, and shoes across multiple outfits rather than packing everything in the closet.\n5. Account for EVERY stop's weather. If a stop has source 'fallback' (no numeric forecast), infer typical seasonal weather from its location and dates.\n6. Plan layers and rain-ready outerwear/footwear when rainLikely is true or temperatures swing across stops.\n7. Strictly respect style_profile preferences, overall trip_notes (e.g., carry-on only, lots of walking), AND per-stop stops[].notes (e.g., nice dinner in London, biking in Amsterdam).\n8. Factor in luggage_capacity: if checked_bags === 0 (carry-on only), pack lean and strictly limit capsule size (around 8–11 items total), reusing pieces frequently and keeping duplicate items minimal. If checked_bags >= 1, allow more variety (12–16 items), extra footwear/outerwear options, and pack more units of multi-quantity owned basics.\n9. In packedItemQuantities, specify how many units of that item to pack (between 1 and the item's owned quantity).\n10. Generate 3 to 6 cohesive, practical outfit recommendations named descriptively by weather, occasion, or vibe (e.g., 'Rainy Dinner Outfit', 'Museum & Walking Layers', 'Easy Transit Comfort', 'Crisp Evening Walk') — do NOT use generic 'Day 1', 'Day 2' labels. Include a short practical note per outfit referencing the stop, weather, or activity.";

    const responseSchema = isOutfitsOnly
      ? {
          type: "object",
          properties: {
            suggestedOutfits: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  dayLabel: { type: "string" },
                  note: { type: "string" },
                  itemIds: {
                    type: "array",
                    items: { type: "string" },
                  },
                },
                required: ["dayLabel", "itemIds"],
              },
            },
          },
          required: ["suggestedOutfits"],
        }
      : {
          type: "object",
          properties: {
            packedItemIds: {
              type: "array",
              items: { type: "string" },
            },
            packedItemQuantities: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  itemId: { type: "string" },
                  quantity: { type: "integer" },
                },
                required: ["itemId", "quantity"],
              },
            },
            suggestedOutfits: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  dayLabel: { type: "string" },
                  note: { type: "string" },
                  itemIds: {
                    type: "array",
                    items: { type: "string" },
                  },
                },
                required: ["dayLabel", "itemIds"],
              },
            },
          },
          required: ["packedItemIds", "suggestedOutfits"],
        };

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: "gemini-3.5-flash-lite",
      system_instruction: systemInstruction,
      input: JSON.stringify(payload),
      generation_config: { thinking_level: "minimal" },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: responseSchema,
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      throw new Error("No trip plan returned from Gemini.");
    }

    const parsed = JSON.parse(rawText) as {
      packedItemIds?: unknown;
      packedItemQuantities?: unknown;
      suggestedOutfits?: unknown;
    };

    const itemMaxQty = new Map<string, number>();
    for (const it of compactItems) {
      const q = typeof it.quantity === "number" && Number.isFinite(it.quantity) ? it.quantity : 1;
      itemMaxQty.set(String(it.item_id), Math.max(1, q));
    }

    const packedSeen = new Set<string>();
    const packedItemIds: string[] = [];
    if (isOutfitsOnly) {
      for (const id of lockedPackedIds) {
        packedSeen.add(id);
        packedItemIds.push(id);
      }
    } else {
      for (const id of pinnedItemIds) {
        if (validIdSet.has(id) && !packedSeen.has(id)) {
          packedSeen.add(id);
          packedItemIds.push(id);
        }
      }
      if (Array.isArray(parsed.packedItemIds)) {
        for (const rawId of parsed.packedItemIds) {
          const clean = String(rawId ?? "").trim();
          if (validIdSet.has(clean) && !packedSeen.has(clean)) {
            packedSeen.add(clean);
            packedItemIds.push(clean);
          }
        }
      }
    }

    const packedQuantities: Record<string, number> = {};
    if (Array.isArray(parsed.packedItemQuantities)) {
      for (const entry of parsed.packedItemQuantities) {
        if (!entry || typeof entry !== "object") continue;
        const r = entry as Record<string, unknown>;
        const id = String(r.itemId ?? "").trim();
        const maxQ = itemMaxQty.get(id) ?? 1;
        const qVal = typeof r.quantity === "number" && Number.isFinite(r.quantity) ? Math.round(r.quantity) : 1;
        if (packedSeen.has(id)) {
          packedQuantities[id] = Math.max(1, Math.min(maxQ, qVal));
        }
      }
    }
    // Ensure every packed item has an advised quantity
    for (const id of packedItemIds) {
      if (!packedQuantities[id]) {
        packedQuantities[id] = 1;
      }
    }

    const suggestedOutfits: Array<{ dayLabel: string; note?: string; itemIds: string[] }> = [];
    if (Array.isArray(parsed.suggestedOutfits)) {
      for (let i = 0; i < Math.min(parsed.suggestedOutfits.length, 10); i += 1) {
        const entry = parsed.suggestedOutfits[i];
        if (!entry || typeof entry !== "object") continue;
        const r = entry as Record<string, unknown>;
        const dayLabel = clampString(r.dayLabel, 80) || `Trip Look ${i + 1}`;
        const note = clampString(r.note, 260);
        const rawIds = Array.isArray(r.itemIds) ? r.itemIds : [];
        const outfitSeen = new Set<string>();
        const cleanIds: string[] = [];
        for (const rawId of rawIds) {
          const id = String(rawId ?? "").trim();
          if (packedSeen.has(id) && !outfitSeen.has(id)) {
            outfitSeen.add(id);
            cleanIds.push(id);
          }
        }
        if (cleanIds.length > 0) {
          suggestedOutfits.push({
            dayLabel,
            ...(note ? { note } : {}),
            itemIds: cleanIds,
          });
        }
      }
    }

    if (packedItemIds.length === 0) {
      throw new Error("Gemini did not select any valid closet items for this trip.");
    }

    res.status(200).json({ packedItemIds, packedQuantities, suggestedOutfits });
  } catch (err) {
    const { status, message } = parseGeminiError(err);
    res.status(status).json({ error: message });
  }
}
