import {
  CATEGORIES,
  computeOutfitSignature,
  type Category,
  type ConstraintState,
  type WardrobeItem,
} from '../types/closet';

function pickRandom<T>(arr: T[]): T | undefined {
  if (arr.length === 0) return undefined;
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Picks a truly random outfit without weather, situation, or color filtering,
 * while guaranteeing structural coherence (always includes bottoms, footwear,
 * and an upper garment when those categories exist and aren't disabled).
 */
export function pickRandomOutfit(
  items: WardrobeItem[],
  constraints: Record<Category, ConstraintState>,
  currentSelectedIds: number[] = [],
  pinnedItems: WardrobeItem[] = []
): number[] {
  if (items.length === 0 && pinnedItems.length === 0) return [];

  const byCategory = new Map<Category, WardrobeItem[]>();
  for (const cat of CATEGORIES) {
    byCategory.set(
      cat,
      items.filter((it) => it.category === cat)
    );
  }

  const pinnedIds = Array.from(new Set(pinnedItems.map((it) => it.item_id)));
  const pinnedCategories = new Set<Category>(pinnedItems.map((it) => it.category));

  const topsAvailable =
    pinnedCategories.has('tops') ||
    (constraints.tops !== 'disabled' && (byCategory.get('tops')?.length ?? 0) > 0);
  const currentSig =
    currentSelectedIds.length > 0 ? computeOutfitSignature(currentSelectedIds) : '';

  const rollOnce = (): number[] => {
    const chosen: number[] = [...pinnedIds];
    const chosenSet = new Set<number>(pinnedIds);

    for (const cat of CATEGORIES) {
      if (pinnedCategories.has(cat)) continue;
      const state = constraints[cat];
      if (state === 'disabled') continue;
      const pool = (byCategory.get(cat) ?? []).filter((it) => !chosenSet.has(it.item_id));
      if (pool.length === 0) continue;

      const isCoreBase =
        cat === 'tops' ||
        cat === 'bottoms' ||
        cat === 'footwear' ||
        (cat === 'mid_layers' && !topsAvailable);

      if (state === 'required' || isCoreBase || Math.random() > 0.5) {
        const pick = pickRandom(pool);
        if (pick) {
          chosen.push(pick.item_id);
          chosenSet.add(pick.item_id);
        }
      }
    }
    return chosen;
  };

  let chosen = rollOnce();
  // Re-roll up to a few times only so repeated clicks don't show the exact same combo if alternatives exist
  if (currentSig) {
    for (let i = 0; i < 6 && computeOutfitSignature(chosen) === currentSig; i += 1) {
      const next = rollOnce();
      if (next.length > 0) chosen = next;
    }
  }

  return chosen;
}
