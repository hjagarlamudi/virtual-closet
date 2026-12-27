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
    const {
      query,
      items,
      profile,
      conversation,
      existingRecommendations,
      count,
      minPrice,
      maxPrice,
      category,
      hideInWishlist,
      mode,
      imageBase64,
      imageMimeType,
    } = body;
    const safeItems = Array.isArray(items) ? items : [];
    const dismissed = Array.isArray(profile?.dismissed_recommendations)
      ? profile.dismissed_recommendations
      : [];
    const wishlist = Array.isArray(profile?.wishlist) ? profile.wishlist : [];
    const existingRecs = Array.isArray(existingRecommendations) ? existingRecommendations : [];
    const recCount = Math.min(10, Math.max(1, Math.round(Number(count) || 4)));
    const hasMin =
      minPrice !== null &&
      minPrice !== undefined &&
      minPrice !== "" &&
      Number.isFinite(Number(minPrice));
    const hasMax =
      maxPrice !== null &&
      maxPrice !== undefined &&
      maxPrice !== "" &&
      Number.isFinite(Number(maxPrice));
    const budgetNote =
      hasMin && hasMax
        ? `$${Number(minPrice)} to $${Number(maxPrice)}`
        : hasMax
          ? `under $${Number(maxPrice)}`
          : hasMin
            ? `at least $${Number(minPrice)}`
            : "any reasonable price";
    const safeCategory =
      typeof category === "string" && (CATEGORIES as readonly string[]).includes(category)
        ? category
        : "all";
    const categoryRule =
      safeCategory !== "all"
        ? `ONLY recommend items in the "${safeCategory}" category.`
        : "You may pick across any relevant categories.";
    const skipWishlistRule = hideInWishlist
      ? "NEVER recommend anything already listed in already_on_wishlist."
      : "";

    const hasImage = typeof imageBase64 === "string" && imageBase64.trim().length > 0;
    const safeMime =
      typeof imageMimeType === "string" &&
      /^image\/(jpeg|png|webp|heic|heif)$/i.test(imageMimeType)
        ? imageMimeType
        : "image/jpeg";
    const cleanBase64 = hasImage
      ? imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "")
      : "";

    const compactInventory = safeItems.map((it: Record<string, unknown>) => {
      const out: Record<string, unknown> = {
        category: it.category,
        subcategory: it.subcategory ?? it.sub_type ?? "",
        color_family: it.color_family,
      };
      if (typeof it.brand === "string" && it.brand.trim()) out.brand = it.brand.trim();
      if (typeof it.color_note === "string" && it.color_note.trim()) {
        out.color_note = it.color_note.trim();
      }
      if (Array.isArray(it.materials) && it.materials.length > 0) out.materials = it.materials;
      if (Array.isArray(it.use_tags) && it.use_tags.length > 0) out.use_tags = it.use_tags;
      return out;
    });

    const priorTurns = Array.isArray(conversation)
      ? conversation.slice(-6).map((m: { role: string; text: string }) => ({
          role: m.role,
          text: String(m.text ?? ""),
        }))
      : [];

    const wishlistLabels = wishlist
      .map((w: Record<string, unknown>) => w.label ?? w.title)
      .filter(Boolean);
    const dismissedEntries = dismissed.map((d: Record<string, unknown>) => ({
      label: d.label,
      reason: d.reason,
    }));

    const isWardrobeRefresh = mode === "wardrobe" && !hasImage;
    const trimmedQuery = typeof query === "string" ? query.trim() : "";

    const recItemSchema = {
      type: "object",
      properties: {
        id: { type: "string" },
        label: { type: "string" },
        category: { type: "string", enum: [...CATEGORIES] },
        sub_type: { type: "string" },
        color_family: { type: "string", enum: [...COLOR_FAMILIES] },
        gap_reason: { type: "string" },
        recommended_size: { type: "string" },
        recommended_material: { type: "string" },
        est_budget: { type: "string" },
        search_query: { type: "string" },
      },
      required: [
        "id",
        "label",
        "category",
        "sub_type",
        "color_family",
        "gap_reason",
        "recommended_size",
        "recommended_material",
        "search_query",
      ],
    };

    const schemaProperties: Record<string, unknown> = {
      assistant_reply: { type: "string" },
      recommendations: {
        type: "array",
        items: recItemSchema,
      },
    };
    const requiredFields: string[] = ["assistant_reply", "recommendations"];

    if (isWardrobeRefresh) {
      schemaProperties.wardrobe_summary = {
        type: "object",
        properties: {
          have: { type: "string" },
          missing: { type: "string" },
        },
        required: ["have", "missing"],
      };
      requiredFields.push("wardrobe_summary");
    }

    if (hasImage) {
      schemaProperties.buy_check = {
        type: "object",
        properties: {
          verdict: { type: "string", enum: ["Buy", "Maybe", "Skip"] },
          item_guess: { type: "string" },
          summary: { type: "string" },
          overlap: { type: "string" },
          gap_fit: { type: "string" },
          pairings: {
            type: "array",
            items: { type: "string" },
          },
        },
        required: ["verdict", "item_guess", "summary", "overlap", "gap_fit", "pairings"],
      };
      requiredFields.push("buy_check");
    }

    const payloadJson = JSON.stringify({
      user_query: hasImage
        ? trimmedQuery || "Should I buy this item given what is already in my closet?"
        : trimmedQuery || "Identify the highest-impact gaps or upgrades based on my current closet.",
      target_count: recCount,
      target_budget: budgetNote,
      ...(safeCategory !== "all" ? { target_category: safeCategory } : {}),
      ...(priorTurns.length > 0 ? { recent_conversation: priorTurns } : {}),
      sizing_targets: profile?.sizing_targets ?? {},
      inventory: compactInventory,
      ...(existingRecs.length > 0 ? { already_recommended: existingRecs } : {}),
      ...(wishlistLabels.length > 0 ? { already_on_wishlist: wishlistLabels } : {}),
      ...(dismissedEntries.length > 0 ? { dismissed_do_not_repeat: dismissedEntries } : {}),
    });

    let systemInstruction: string;
    if (isWardrobeRefresh) {
      systemInstruction = `You are a practical, plain-spoken wardrobe advisor. Inspect the user's real wardrobe inventory, sizing targets, wishlist, and dismissed recommendations. First, write wardrobe_summary with two concise plain-English blurbs (1-2 short sentences each, direct and honest, zero hype or filler): "have" summarizes what the wardrobe leans heavily on (dominant categories, styles, and colors), and "missing" names the concrete gaps or weak spots (e.g., bottoms, shorts, nicer layers, footwear). Second, return EXACTLY ${recCount} high-leverage wardrobe gaps or upgrades within the target budget (${budgetNote}). ${categoryRule} ${skipWishlistRule} Use lowercase PLURAL sub_type names (e.g. t-shirts, tank tops, long sleeve shirts, dress shirts, sweaters, rain shells, jeans, chinos, shorts, sneakers, boots, loafers, dress shoes, socks, scarves, belts, caps; leave uncountable underwear as 'underwear'). NEVER repeat items semantically similar to dismissed_recommendations. Give concrete size recommendations using sizing_targets, practical fiber specs, and a clean search_query for Google Shopping / Amazon. Keep assistant_reply concise (under 2 sentences).`;
    } else if (hasImage) {
      systemInstruction = `You are a practical, blunt-but-helpful wardrobe advisor helping a shopper decide in-store whether to buy the photographed item. Compare the photographed piece against the user's real wardrobe inventory, sizing targets, and any recent_conversation / user_query. Fill out buy_check crisply: verdict ("Buy", "Maybe", or "Skip"), item_guess (short label of what is pictured), summary (1 direct sentence explaining the verdict), overlap (concise mention of similar owned items from inventory, or "Nothing close in your closet."), gap_fit (1 short sentence on whether it fills a real wardrobe gap or duplicates what is owned), and pairings (1-2 short outfit pairings using items already in inventory, or empty array if skipping). Keep assistant_reply to 1 very short sentence. CRITICAL recommendations rule: ONLY populate recommendations (1 to ${recCount} items within ${budgetNote}, respecting ${categoryRule || "all categories"}, ${skipWishlistRule}) IF the user explicitly asks to find alternatives, similar options, cheaper versions, or shopping picks (e.g., "find me similar options for cheaper"). For pure buy checks, blank queries, price questions, or fit questions, return recommendations: [] so you do not clutter their prompt results. Use lowercase PLURAL sub_type names when returning recommendations.`;
    } else {
      systemInstruction = `You are a practical wardrobe advisor. Inspect the user's real wardrobe inventory, sizing targets, saved wishlist, existing recommendations, and dismissed recommendations. If the user is asking a conversational follow-up question about an item discussed in recent_conversation (like pairing advice, whether to skip/buy, care, or fit) and is NOT asking for shopping picks or alternatives, answer concisely and directly in assistant_reply and return recommendations: []. Otherwise, return EXACTLY ${recCount} tailored pieces within the target budget (${budgetNote}) that directly answer the user's prompt. ${categoryRule} ${skipWishlistRule} Use lowercase PLURAL sub_type names (e.g. t-shirts, tank tops, long sleeve shirts, dress shirts, sweaters, rain shells, jeans, chinos, shorts, sneakers, boots, loafers, dress shoes, socks, scarves, belts, caps; leave uncountable underwear as 'underwear'). NEVER repeat items semantically similar to dismissed_recommendations or already listed in existing_recommendations. Give concrete size recommendations using sizing_targets, practical fiber specs, and a clean search_query for Google Shopping / Amazon. Keep assistant_reply friendly, direct, and under 2 sentences.`;
    }

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: "gemini-3.5-flash-lite",
      system_instruction: systemInstruction,
      input: hasImage
        ? [
            {
              type: "image",
              mime_type: safeMime,
              data: cleanBase64,
            },
            {
              type: "text",
              text: payloadJson,
            },
          ]
        : payloadJson,
      generation_config: { thinking_level: "minimal" },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: schemaProperties,
          required: requiredFields,
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: "No recommendations returned from Gemini." });
      return;
    }
    const parsed = JSON.parse(rawText);
    if (safeCategory !== "all" && Array.isArray(parsed.recommendations)) {
      parsed.recommendations = parsed.recommendations.filter(
        (r: { category?: string }) => r.category === safeCategory
      );
    }
    res.status(200).json(parsed);
  } catch (err) {
    const { status, message } = parseGeminiError(err);
    res.status(status).json({ error: message });
  }
}
