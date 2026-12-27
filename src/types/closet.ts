export type Category =
  | 'headwear'
  | 'tops'
  | 'mid_layers'
  | 'outerwear'
  | 'bottoms'
  | 'essentials'
  | 'footwear'
  | 'accessories';

export type ColorFamily =
  | 'black'
  | 'white'
  | 'gray'
  | 'navy'
  | 'blue'
  | 'brown'
  | 'khaki'
  | 'olive'
  | 'green'
  | 'red'
  | 'burgundy'
  | 'yellow'
  | 'orange'
  | 'purple'
  | 'pink'
  | 'multicolor';

export type ConstraintState = 'required' | 'optional' | 'disabled';

export type WeatherOption = 'hot' | 'mild' | 'cold' | 'rainy';

export type AppTab = 'profile' | 'closet' | 'outfit' | 'discover';

export interface MaterialSpec {
  fiber: string;
  pct: number;
}

export interface GarmentMeasurements {
  waist_in: number | null;
  inseam_in: number | null;
  rise_in: number | null;
  pit_to_pit_in: number | null;
  length_in: number | null;
}

export interface WardrobeItem {
  item_id: number;
  /** Optional custom display title overriding auto-generated "{brand} {color} {subcategory}" */
  title?: string;
  category: Category;
  subcategory: string;
  brand: string;
  color_family: ColorFamily;
  color_note: string;
  tag_size: string;
  /** Number of identical copies owned (defaults to 1) */
  quantity: number;
  materials: MaterialSpec[];
  measurements: GarmentMeasurements;
  use_tags: string[];
  /** Optional user-driven note (always serialized as string in wardrobe.json) */
  notes: string;
  image_file_id: string | null;
  created_at: string;
}

export interface WardrobeData {
  schema_version: '1.0';
  updated_at: string;
  items: WardrobeItem[];
}

export interface WishlistItem {
  id: string;
  label: string;
  category: Category;
  sub_type: string;
  color_family: ColorFamily;
  gap_reason: string;
  recommended_size: string;
  recommended_material: string;
  est_budget?: string;
  search_query: string;
  saved_at: string;
  rank?: number;
}

export interface DismissedRecommendation {
  id: string;
  label: string;
  reason: string;
  dismissed_at: string;
}

export interface ProfileBody {
  height_in: number | null;
  weight_lbs: number | null;
  chest_in: number | null;
  shoulders_in: number | null;
  natural_waist_in: number | null;
  pant_waist_in: number | null;
  hip_in: number | null;
  inseam_in: number | null;
}

export interface SizingTargets {
  top_size: string;
  bottom_waist: number | null;
  bottom_inseam: number | null;
  shoe_size: string | null;
}

export interface StyleProfile {
  age: number | null;
  gender: string;
  city: string;
  state: string;
  skinTone: string;
  stylePreferences: string;
}

export const DEFAULT_STYLE_PROFILE: StyleProfile = {
  age: null,
  gender: '',
  city: '',
  state: '',
  skinTone: '',
  stylePreferences: '',
};

export function normalizeStyleProfile(raw: unknown): StyleProfile {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_STYLE_PROFILE };
  }
  const r = raw as Record<string, unknown>;
  const ageRaw = r.age;
  let age: number | null = null;
  if (typeof ageRaw === 'number' && Number.isFinite(ageRaw)) {
    age = ageRaw;
  } else if (typeof ageRaw === 'string' && ageRaw.trim() !== '') {
    const parsed = Number(ageRaw.trim());
    if (Number.isFinite(parsed)) age = parsed;
  }

  return {
    age,
    gender: typeof r.gender === 'string' ? r.gender.trim() : '',
    city: typeof r.city === 'string' ? r.city.trim() : '',
    state: typeof r.state === 'string' ? r.state.trim() : '',
    skinTone:
      typeof r.skinTone === 'string'
        ? r.skinTone.trim()
        : typeof r.skin_tone === 'string'
          ? r.skin_tone.trim()
          : '',
    stylePreferences:
      typeof r.stylePreferences === 'string'
        ? r.stylePreferences.trim()
        : typeof r.style_preferences === 'string'
          ? r.style_preferences.trim()
          : '',
  };
}

export interface SavedOutfit {
  id: string;
  name: string;
  occasion?: string;
  note?: string;
  itemIds: number[];
  signature: string;
  aiFeedback?: string;
  createdAt: string;
  updatedAt: string;
}

export function normalizeOutfitItemIds(itemIds: unknown): number[] {
  if (!Array.isArray(itemIds)) return [];
  const seen = new Set<number>();
  const clean: number[] = [];
  for (const raw of itemIds) {
    const num = Number(raw);
    if (Number.isInteger(num) && num > 0 && !seen.has(num)) {
      seen.add(num);
      clean.push(num);
    }
  }
  return clean;
}

export function computeOutfitSignature(itemIds: number[]): string {
  return normalizeOutfitItemIds(itemIds)
    .sort((a, b) => a - b)
    .join('|');
}

export function normalizeSavedOutfits(raw: unknown): SavedOutfit[] {
  if (!Array.isArray(raw)) return [];
  const nowIso = new Date().toISOString();
  const out: SavedOutfit[] = [];

  for (let i = 0; i < raw.length; i += 1) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object') continue;
    const r = entry as Record<string, unknown>;
    const itemIds = normalizeOutfitItemIds(r.itemIds ?? r.item_ids);
    const id =
      typeof r.id === 'string' && r.id.trim()
        ? r.id.trim()
        : `outfit_${i + 1}_${Date.now()}`;
    const name =
      typeof r.name === 'string' && r.name.trim()
        ? r.name.trim()
        : 'Untitled Outfit';
    const occasion =
      typeof r.occasion === 'string' && r.occasion.trim() ? r.occasion.trim() : undefined;
    const note =
      typeof r.note === 'string' && r.note.trim()
        ? r.note.trim()
        : typeof r.notes === 'string' && r.notes.trim()
          ? r.notes.trim()
          : undefined;
    const aiFeedback =
      typeof r.aiFeedback === 'string' && r.aiFeedback.trim()
        ? r.aiFeedback.trim()
        : typeof r.ai_feedback === 'string' && r.ai_feedback.trim()
          ? r.ai_feedback.trim()
          : undefined;
    const createdAt =
      typeof r.createdAt === 'string' && r.createdAt.trim()
        ? r.createdAt
        : typeof r.created_at === 'string' && r.created_at.trim()
          ? r.created_at
          : nowIso;
    const updatedAt =
      typeof r.updatedAt === 'string' && r.updatedAt.trim()
        ? r.updatedAt
        : typeof r.updated_at === 'string' && r.updated_at.trim()
          ? r.updated_at
          : createdAt;

    out.push({
      id,
      name,
      ...(occasion ? { occasion } : {}),
      ...(note ? { note } : {}),
      itemIds,
      signature: computeOutfitSignature(itemIds),
      ...(aiFeedback ? { aiFeedback } : {}),
      createdAt,
      updatedAt,
    });
  }

  return out;
}

export interface ProfileData {
  schema_version: '1.0';
  updated_at: string;
  units: {
    length: 'in';
    weight: 'lbs';
  };
  body: ProfileBody;
  sizing_targets: SizingTargets;
  style_profile: StyleProfile;
  savedOutfits: SavedOutfit[];
  reference_images: {
    front_file_id: string | null;
    side_file_id: string | null;
  };
  wishlist: WishlistItem[];
  dismissed_recommendations: DismissedRecommendation[];
}

export interface DiscoveryRecommendation {
  id: string;
  label: string;
  category: Category;
  sub_type: string;
  color_family: ColorFamily;
  gap_reason: string;
  recommended_size: string;
  recommended_material: string;
  est_budget?: string;
  search_query: string;
}

export interface WardrobeSummary {
  have: string;
  missing: string;
}

export interface BuyCheckVerdict {
  verdict: 'Buy' | 'Maybe' | 'Skip';
  item_guess: string;
  summary: string;
  overlap: string;
  gap_fit: string;
  pairings: string[];
}

export interface DiscoveryMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  created_at: string;
  /** Session-only preview thumbnail for attached photo (not persisted to Drive) */
  image_data_url?: string;
  buy_check?: BuyCheckVerdict;
}

export interface GeneratedOutfit {
  title: string;
  setting_mood: 'studio' | 'office' | 'cold_weather' | 'gym' | 'evening' | 'casual_day';
  selected_item_ids: number[];
  rationale: string;
  missing_note?: string;
}

export interface StylingPreview {
  headline: string;
  backdrop_theme: 'plain_studio' | 'limestone_office' | 'overcast_slate' | 'concrete_gym' | 'warm_evening';
  proportion_note: string;
  layering_steps: string[];
  color_harmony: string;
}

export const CATEGORIES: Category[] = [
  'headwear',
  'tops',
  'mid_layers',
  'outerwear',
  'bottoms',
  'essentials',
  'footwear',
  'accessories',
];

export const CATEGORY_LABELS: Record<Category, string> = {
  headwear: 'Headwear',
  tops: 'Tops',
  mid_layers: 'Mid Layers',
  outerwear: 'Outerwear',
  bottoms: 'Bottoms',
  essentials: 'Essentials',
  footwear: 'Footwear',
  accessories: 'Accessories',
};

export const CATEGORY_SUBTYPES: Record<Category, string[]> = {
  headwear: ['hats', 'caps', 'beanies'],
  tops: [
    't-shirts',
    'tank tops',
    'long sleeve shirts',
    'polos',
    'casual button-downs',
    'dress shirts',
  ],
  mid_layers: ['sweaters', 'cardigans', 'hoodies', 'sweatshirts', 'quarter-zips', 'overshirts'],
  outerwear: [
    'blazers',
    'denim jackets',
    'bomber jackets',
    'casual jackets',
    'rain shells',
    'heavy coats',
    'puffers',
  ],
  bottoms: ['jeans', 'chinos', 'dress trousers', 'joggers', 'sweatpants', 'shorts'],
  essentials: ['underwear', 'undershirts', 'socks', 'thermal base layers'],
  footwear: ['sneakers', 'boots', 'dress shoes', 'loafers', 'sandals'],
  accessories: ['belts', 'watches', 'sunglasses', 'ties', 'scarves', 'gloves', 'bags'],
};

export const COLOR_FAMILIES: ColorFamily[] = [
  'black',
  'white',
  'gray',
  'navy',
  'blue',
  'brown',
  'khaki',
  'olive',
  'green',
  'red',
  'burgundy',
  'yellow',
  'orange',
  'purple',
  'pink',
  'multicolor',
];

export const COLOR_SWATCHES: Record<ColorFamily, string> = {
  black: '#1F1F1F',
  white: '#FAF9F6',
  gray: '#8B8B88',
  navy: '#1E2D45',
  blue: '#3A6B9C',
  brown: '#7A5438',
  khaki: '#B6A078',
  olive: '#586043',
  green: '#2F684A',
  red: '#A62D2D',
  burgundy: '#6E2232',
  yellow: '#CFA134',
  orange: '#C4682E',
  purple: '#5D4476',
  pink: '#C98A95',
  multicolor: '#7E7A72',
};

export const ALL_OPTIONAL_CONSTRAINTS: Record<Category, ConstraintState> = {
  headwear: 'optional',
  tops: 'optional',
  mid_layers: 'optional',
  outerwear: 'optional',
  bottoms: 'optional',
  essentials: 'optional',
  footwear: 'optional',
  accessories: 'optional',
};

function titleCaseWord(value: string): string {
  return value
    .replace(/_/g, ' ')
    .split(/(\s+|\/|-)/)
    .map((part) => {
      if (!part || /^(\s+|\/|-)$/.test(part)) return part;
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join('');
}

/**
 * Generates default label without category prefix:
 * {brand} {color_family} {subcategory}
 * Example: Amazon Essentials Brown Chinos
 */
export function formatAutoItemLabel(
  item: Pick<WardrobeItem, 'brand' | 'color_family' | 'subcategory'>
): string {
  const parts: string[] = [];
  if (item.brand && item.brand.trim()) parts.push(item.brand.trim());
  parts.push(titleCaseWord(item.color_family));
  parts.push(titleCaseWord(item.subcategory));
  return parts.join(' ');
}

/**
 * Returns the item's custom title when set, otherwise the auto-generated label.
 */
export function formatItemLabel(
  item: Pick<WardrobeItem, 'title' | 'brand' | 'color_family' | 'subcategory'>
): string {
  if (item.title && item.title.trim()) return item.title.trim();
  return formatAutoItemLabel(item);
}

const SUBTYPE_PLURAL_MAP: Record<string, string> = {
  hat: 'hats',
  cap: 'caps',
  beanie: 'beanies',
  shirt: 'shirts',
  't-shirt': 't-shirts',
  'tank top': 'tank tops',
  'long sleeve shirt': 'long sleeve shirts',
  polo: 'polos',
  henley: 'henleys',
  'casual button-down': 'casual button-downs',
  'dress shirt': 'dress shirts',
  sweater: 'sweaters',
  cardigan: 'cardigans',
  hoodie: 'hoodies',
  sweatshirt: 'sweatshirts',
  'quarter-zip': 'quarter-zips',
  overshirt: 'overshirts',
  'heavy overshirt': 'overshirts',
  'heavy overshirts': 'overshirts',
  vest: 'vests',
  blazer: 'blazers',
  'sport coat': 'sport coats',
  'denim jacket': 'denim jackets',
  'bomber jacket': 'bomber jackets',
  'leather jacket': 'leather jackets',
  'casual jacket': 'casual jackets',
  'rain shell': 'rain shells',
  'heavy coat': 'heavy coats',
  puffer: 'puffers',
  coat: 'coats',
  jacket: 'jackets',
  pant: 'pants',
  jean: 'jeans',
  chino: 'chinos',
  'dress trouser': 'dress trousers',
  trouser: 'trousers',
  jogger: 'joggers',
  sweatpant: 'sweatpants',
  short: 'shorts',
  undershirt: 'undershirts',
  sock: 'socks',
  'thermal base layer': 'thermal base layers',
  shoe: 'shoes',
  sneaker: 'sneakers',
  boot: 'boots',
  'dress shoe': 'dress shoes',
  loafer: 'loafers',
  sandal: 'sandals',
  belt: 'belts',
  watch: 'watches',
  tie: 'ties',
  scarf: 'scarves',
  glove: 'gloves',
  bag: 'bags',
};

export function normalizeSubType(subType: string): string {
  const trimmed = subType.trim();
  return SUBTYPE_PLURAL_MAP[trimmed.toLowerCase()] ?? trimmed;
}

export function formatCategoryPath(category: Category, subType: string): string {
  return `${CATEGORY_LABELS[category]}/${titleCaseWord(normalizeSubType(subType))}`;
}

export function formatMaterials(materials: MaterialSpec[]): string {
  if (!materials.length) return '';
  return materials.map((m) => `${m.pct}% ${titleCaseWord(m.fiber)}`).join(', ');
}
