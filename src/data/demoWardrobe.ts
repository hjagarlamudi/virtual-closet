import {
  CATEGORY_LABELS,
  computeOutfitSignature,
  formatItemLabel,
  type Category,
  type ConstraintState,
  type DiscoveryRecommendation,
  type GeneratedOutfit,
  type ProfileData,
  type StyleProfile,
  type StylingPreview,
  type TripStop,
  type TripSuggestedOutfit,
  type WardrobeData,
  type WardrobeItem,
  type WardrobeSummary,
  type WeatherOption,
} from '../types/closet';

function makeGarmentSvg(options: {
  fill: string;
  accent: string;
  stroke: string;
  shape:
    | 'tshirt'
    | 'shirt'
    | 'polo'
    | 'sweater'
    | 'hoodie'
    | 'jacket'
    | 'blazer'
    | 'jeans'
    | 'chinos'
    | 'sneaker'
    | 'boot'
    | 'belt';
  brand: string;
  subtitle: string;
}): string {
  const { fill, accent, stroke, shape, brand, subtitle } = options;

  let pathMarkup = '';
  switch (shape) {
    case 'tshirt':
      pathMarkup = `
        <path d="M98 76 L132 62 C142 78 158 78 168 62 L202 76 L246 112 L222 146 L196 128 L196 270 L104 270 L104 128 L78 146 L54 112 Z" fill="${fill}" stroke="${stroke}" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M132 62 C140 84 160 84 168 62" fill="none" stroke="${stroke}" stroke-width="2.5"/>
        <path d="M104 128 L104 106 M196 128 L196 106" stroke="${accent}" stroke-width="1.6" opacity="0.5"/>
      `;
      break;
    case 'shirt':
      pathMarkup = `
        <path d="M100 72 L134 56 L166 56 L200 72 L248 118 L228 198 L206 194 L196 130 L196 276 L104 276 L104 130 L94 194 L72 198 L52 118 Z" fill="${fill}" stroke="${stroke}" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M134 56 L150 86 L166 56" fill="${accent}" opacity="0.35" stroke="${stroke}" stroke-width="2"/>
        <line x1="150" y1="86" x2="150" y2="274" stroke="${stroke}" stroke-width="2" opacity="0.55"/>
        <circle cx="150" cy="116" r="2.2" fill="${stroke}" opacity="0.7"/>
        <circle cx="150" cy="148" r="2.2" fill="${stroke}" opacity="0.7"/>
        <circle cx="150" cy="180" r="2.2" fill="${stroke}" opacity="0.7"/>
        <circle cx="150" cy="212" r="2.2" fill="${stroke}" opacity="0.7"/>
        <rect x="164" y="122" width="22" height="24" rx="2" fill="none" stroke="${stroke}" stroke-width="1.6" opacity="0.55"/>
      `;
      break;
    case 'polo':
      pathMarkup = `
        <path d="M100 74 L132 58 L168 58 L200 74 L244 114 L220 148 L196 130 L196 270 L104 270 L104 130 L80 148 L56 114 Z" fill="${fill}" stroke="${stroke}" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M130 58 L150 84 L170 58" fill="${accent}" stroke="${stroke}" stroke-width="2"/>
        <line x1="150" y1="84" x2="150" y2="128" stroke="${stroke}" stroke-width="2.2"/>
        <circle cx="150" cy="99" r="2.3" fill="${accent}"/>
        <circle cx="150" cy="116" r="2.3" fill="${accent}"/>
      `;
      break;
    case 'sweater':
      pathMarkup = `
        <path d="M98 76 L130 60 C142 74 158 74 170 60 L202 76 L248 134 L226 232 L202 226 L196 134 L196 274 L104 274 L104 134 L98 226 L74 232 L52 134 Z" fill="${fill}" stroke="${stroke}" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M128 62 C140 84 160 84 172 62" fill="none" stroke="${stroke}" stroke-width="5" opacity="0.25"/>
        <rect x="104" y="256" width="92" height="18" fill="${accent}" opacity="0.3"/>
        <line x1="112" y1="256" x2="112" y2="274" stroke="${stroke}" stroke-width="1" opacity="0.35"/>
        <line x1="128" y1="256" x2="128" y2="274" stroke="${stroke}" stroke-width="1" opacity="0.35"/>
        <line x1="144" y1="256" x2="144" y2="274" stroke="${stroke}" stroke-width="1" opacity="0.35"/>
        <line x1="160" y1="256" x2="160" y2="274" stroke="${stroke}" stroke-width="1" opacity="0.35"/>
        <line x1="176" y1="256" x2="176" y2="274" stroke="${stroke}" stroke-width="1" opacity="0.35"/>
      `;
      break;
    case 'hoodie':
      pathMarkup = `
        <path d="M116 68 C118 42 182 42 184 68 L206 80 L250 138 L228 232 L202 228 L196 136 L196 276 L104 276 L104 136 L98 228 L72 232 L50 138 L94 80 Z" fill="${fill}" stroke="${stroke}" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M124 68 C134 94 166 94 176 68" fill="none" stroke="${accent}" stroke-width="2.2" opacity="0.7"/>
        <line x1="142" y1="88" x2="142" y2="126" stroke="${accent}" stroke-width="2" opacity="0.7"/>
        <line x1="158" y1="88" x2="158" y2="126" stroke="${accent}" stroke-width="2" opacity="0.7"/>
        <path d="M122 204 L178 204 L184 242 L116 242 Z" fill="${accent}" opacity="0.16" stroke="${accent}" stroke-width="1.5"/>
      `;
      break;
    case 'jacket':
      pathMarkup = `
        <path d="M98 70 L132 54 L168 54 L202 70 L252 128 L230 232 L204 228 L196 134 L196 284 L104 284 L104 134 L96 228 L70 232 L48 128 Z" fill="${fill}" stroke="${stroke}" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M126 56 L150 96 L174 56" fill="${accent}" opacity="0.8" stroke="${stroke}" stroke-width="2"/>
        <line x1="150" y1="96" x2="150" y2="282" stroke="${stroke}" stroke-width="2.5"/>
        <rect x="114" y="138" width="24" height="22" rx="2" fill="none" stroke="${stroke}" stroke-width="1.6" opacity="0.6"/>
        <rect x="162" y="138" width="24" height="22" rx="2" fill="none" stroke="${stroke}" stroke-width="1.6" opacity="0.6"/>
        <rect x="112" y="196" width="28" height="36" rx="2" fill="none" stroke="${stroke}" stroke-width="1.8" opacity="0.65"/>
        <rect x="160" y="196" width="28" height="36" rx="2" fill="none" stroke="${stroke}" stroke-width="1.8" opacity="0.65"/>
      `;
      break;
    case 'blazer':
      pathMarkup = `
        <path d="M98 72 L134 54 L166 54 L202 72 L248 128 L228 232 L204 228 L196 136 L196 282 C176 288 160 286 150 278 C140 286 124 288 104 282 L104 136 L96 228 L72 232 L52 128 Z" fill="${fill}" stroke="${stroke}" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M134 54 L150 162 L166 54" fill="#F4F1EA" stroke="${stroke}" stroke-width="2"/>
        <path d="M134 54 L118 96 L150 162 M166 54 L182 96 L150 162" fill="${fill}" stroke="${accent}" stroke-width="1.8" opacity="0.9"/>
        <circle cx="150" cy="184" r="3.2" fill="${accent}"/>
        <circle cx="150" cy="210" r="3.2" fill="${accent}"/>
        <line x1="114" y1="216" x2="136" y2="216" stroke="${accent}" stroke-width="2" opacity="0.7"/>
        <line x1="164" y1="216" x2="186" y2="216" stroke="${accent}" stroke-width="2" opacity="0.7"/>
      `;
      break;
    case 'jeans':
      pathMarkup = `
        <path d="M96 58 L204 58 L210 286 L160 286 L150 132 L140 286 L90 286 Z" fill="${fill}" stroke="${stroke}" stroke-width="2.5" stroke-linejoin="round"/>
        <line x1="96" y1="74" x2="204" y2="74" stroke="${accent}" stroke-width="1.8" opacity="0.8"/>
        <line x1="150" y1="58" x2="150" y2="112" stroke="${accent}" stroke-width="1.8" opacity="0.8"/>
        <path d="M98 102 C116 106 124 94 126 76" fill="none" stroke="${accent}" stroke-width="1.8" opacity="0.85"/>
        <path d="M202 102 C184 106 176 94 174 76" fill="none" stroke="${accent}" stroke-width="1.8" opacity="0.85"/>
        <line x1="91" y1="274" x2="139" y2="274" stroke="${accent}" stroke-width="3" opacity="0.9"/>
        <line x1="161" y1="274" x2="209" y2="274" stroke="${accent}" stroke-width="3" opacity="0.9"/>
      `;
      break;
    case 'chinos':
      pathMarkup = `
        <path d="M98 58 L202 58 L204 284 L162 284 L150 134 L138 284 L96 284 Z" fill="${fill}" stroke="${stroke}" stroke-width="2.5" stroke-linejoin="round"/>
        <line x1="98" y1="74" x2="202" y2="74" stroke="${stroke}" stroke-width="1.6" opacity="0.4"/>
        <line x1="150" y1="58" x2="150" y2="110" stroke="${stroke}" stroke-width="1.6" opacity="0.4"/>
        <line x1="100" y1="86" x2="112" y2="122" stroke="${stroke}" stroke-width="1.8" opacity="0.45"/>
        <line x1="200" y1="86" x2="188" y2="122" stroke="${stroke}" stroke-width="1.8" opacity="0.45"/>
        <line x1="120" y1="142" x2="116" y2="280" stroke="${accent}" stroke-width="1.2" opacity="0.45"/>
        <line x1="180" y1="142" x2="184" y2="280" stroke="${accent}" stroke-width="1.2" opacity="0.45"/>
      `;
      break;
    case 'sneaker':
      pathMarkup = `
        <path d="M54 206 C54 190 66 174 82 162 L114 140 L132 162 C152 170 182 178 214 184 C236 188 248 200 248 216 L248 226 L54 226 Z" fill="${fill}" stroke="${stroke}" stroke-width="2.5" stroke-linejoin="round"/>
        <rect x="52" y="216" width="198" height="18" rx="6" fill="${accent}" stroke="${stroke}" stroke-width="2"/>
        <line x1="122" y1="154" x2="144" y2="174" stroke="${stroke}" stroke-width="1.6" opacity="0.5"/>
        <line x1="138" y1="164" x2="160" y2="178" stroke="${stroke}" stroke-width="1.6" opacity="0.5"/>
        <line x1="156" y1="170" x2="176" y2="181" stroke="${stroke}" stroke-width="1.6" opacity="0.5"/>
      `;
      break;
    case 'boot':
      pathMarkup = `
        <path d="M72 114 L132 108 L142 158 C164 172 192 182 222 188 C238 192 246 202 246 218 L246 232 L68 232 Z" fill="${fill}" stroke="${stroke}" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M188 182 C192 198 194 214 194 230" fill="none" stroke="${stroke}" stroke-width="1.8" opacity="0.65"/>
        <path d="M64 230 L248 230 L248 244 L178 244 L168 238 L120 238 L114 246 L64 246 Z" fill="${accent}" stroke="${stroke}" stroke-width="2"/>
        <line x1="136" y1="124" x2="148" y2="128" stroke="${accent}" stroke-width="2"/>
        <line x1="138" y1="138" x2="152" y2="142" stroke="${accent}" stroke-width="2"/>
        <line x1="141" y1="152" x2="158" y2="156" stroke="${accent}" stroke-width="2"/>
      `;
      break;
    case 'belt':
      pathMarkup = `
        <rect x="44" y="156" width="180" height="34" rx="10" fill="${fill}" stroke="${stroke}" stroke-width="2.5"/>
        <rect x="202" y="146" width="46" height="54" rx="7" fill="none" stroke="${accent}" stroke-width="6"/>
        <line x1="202" y1="173" x2="232" y2="173" stroke="${accent}" stroke-width="4" stroke-linecap="round"/>
        <circle cx="90" cy="173" r="3" fill="#F4F1EA"/>
        <circle cx="114" cy="173" r="3" fill="#F4F1EA"/>
        <circle cx="138" cy="173" r="3" fill="#F4F1EA"/>
        <circle cx="162" cy="173" r="3" fill="#F4F1EA"/>
      `;
      break;
  }

  const safeBrand = brand.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const safeSub = subtitle.replace(/&/g, '&amp;').replace(/</g, '&lt;');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400" width="600" height="800">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#FAF9F6"/>
        <stop offset="100%" stop-color="#EFEBE3"/>
      </linearGradient>
    </defs>
    <rect width="300" height="400" fill="url(#bg)"/>
    <ellipse cx="150" cy="306" rx="78" ry="11" fill="#222222" opacity="0.06"/>
    ${pathMarkup}
    <text x="150" y="346" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="11" font-weight="600" letter-spacing="1.4" fill="#78736A">${safeBrand.toUpperCase()}</text>
    <text x="150" y="366" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="500" fill="#222222">${safeSub}</text>
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const DEMO_CREATED_AT = '2026-01-15T10:00:00.000Z';

export const DEMO_IMAGES: Record<string, string> = {
  demo_img_1: makeGarmentSvg({
    fill: '#FAF9F6',
    accent: '#D8D3C9',
    stroke: '#4C4A46',
    shape: 'tshirt',
    brand: 'Uniqlo',
    subtitle: 'Supima Crewneck Tee',
  }),
  demo_img_2: makeGarmentSvg({
    fill: '#B8CDE0',
    accent: '#E9F0F7',
    stroke: '#334C66',
    shape: 'shirt',
    brand: 'Brooks Brothers',
    subtitle: 'Oxford Button-Down',
  }),
  demo_img_3: makeGarmentSvg({
    fill: '#1E2D45',
    accent: '#C9D3DF',
    stroke: '#101826',
    shape: 'polo',
    brand: 'Sunspel',
    subtitle: 'Riviera Pique Polo',
  }),
  demo_img_4: makeGarmentSvg({
    fill: '#8E8E8A',
    accent: '#C7C5BF',
    stroke: '#444441',
    shape: 'sweater',
    brand: 'J.Crew',
    subtitle: 'Merino Crewneck',
  }),
  demo_img_5: makeGarmentSvg({
    fill: '#232426',
    accent: '#9A9EA6',
    stroke: '#111214',
    shape: 'hoodie',
    brand: 'Reigning Champ',
    subtitle: 'Midweight Hoodie',
  }),
  demo_img_6: makeGarmentSvg({
    fill: '#586043',
    accent: '#3F2D21',
    stroke: '#2F3423',
    shape: 'jacket',
    brand: 'Barbour',
    subtitle: 'Waxed Field Jacket',
  }),
  demo_img_7: makeGarmentSvg({
    fill: '#1E2D45',
    accent: '#7A5438',
    stroke: '#111A29',
    shape: 'blazer',
    brand: 'Spier & Mackay',
    subtitle: 'Hopsack Blazer',
  }),
  demo_img_8: makeGarmentSvg({
    fill: '#2C3F59',
    accent: '#C48E4E',
    stroke: '#182436',
    shape: 'jeans',
    brand: '3sixteen',
    subtitle: 'Selvedge Straight Jeans',
  }),
  demo_img_9: makeGarmentSvg({
    fill: '#B6A078',
    accent: '#827153',
    stroke: '#594D38',
    shape: 'chinos',
    brand: 'Bonobos',
    subtitle: 'Stretch Slim Chinos',
  }),
  demo_img_10: makeGarmentSvg({
    fill: '#FAF9F6',
    accent: '#E8E3D9',
    stroke: '#4F4D48',
    shape: 'sneaker',
    brand: 'Common Projects',
    subtitle: 'Achilles Low',
  }),
  demo_img_11: makeGarmentSvg({
    fill: '#7A4E31',
    accent: '#3B281B',
    stroke: '#3D2415',
    shape: 'boot',
    brand: 'Grant Stone',
    subtitle: 'Diesel Cap-Toe Boot',
  }),
  demo_img_12: makeGarmentSvg({
    fill: '#6E4528',
    accent: '#B59B69',
    stroke: '#3B2414',
    shape: 'belt',
    brand: 'Tanner Goods',
    subtitle: 'Standard Leather Belt',
  }),
};

const DEMO_ITEMS: WardrobeItem[] = [
  {
    item_id: 1,
    title: 'White Supima Crewneck Tee',
    category: 'tops',
    subcategory: 't-shirts',
    brand: 'Uniqlo',
    color_family: 'white',
    color_note: 'crisp optic white',
    tag_size: 'M',
    quantity: 3,
    materials: [{ fiber: 'cotton', pct: 100 }],
    measurements: { waist_in: null, inseam_in: null, rise_in: null, pit_to_pit_in: 20.5, length_in: 27.5 },
    use_tags: ['casual', 'layering', 'travel'],
    notes: 'Everyday base layer under jackets and knitwear.',
    image_file_id: 'demo_img_1',
    created_at: DEMO_CREATED_AT,
  },
  {
    item_id: 2,
    title: 'Light Blue Oxford Button-Down',
    category: 'tops',
    subcategory: 'casual button-downs',
    brand: 'Brooks Brothers',
    color_family: 'blue',
    color_note: 'light blue pinpoint',
    tag_size: 'M',
    quantity: 1,
    materials: [{ fiber: 'cotton', pct: 100 }],
    measurements: { waist_in: null, inseam_in: null, rise_in: null, pit_to_pit_in: 21.25, length_in: 29 },
    use_tags: ['office', 'casual', 'smart casual'],
    notes: 'Great collar roll unbuttoned or under a blazer.',
    image_file_id: 'demo_img_2',
    created_at: DEMO_CREATED_AT,
  },
  {
    item_id: 3,
    title: 'Navy Riviera Pique Polo',
    category: 'tops',
    subcategory: 'polos',
    brand: 'Sunspel',
    color_family: 'navy',
    color_note: 'deep midnight navy',
    tag_size: 'M',
    quantity: 1,
    materials: [{ fiber: 'cotton', pct: 100 }],
    measurements: { waist_in: null, inseam_in: null, rise_in: null, pit_to_pit_in: 20.25, length_in: 27.25 },
    use_tags: ['casual', 'warm weather', 'dinner'],
    notes: 'Breathable open-weave pique for mild to hot days.',
    image_file_id: 'demo_img_3',
    created_at: DEMO_CREATED_AT,
  },
  {
    item_id: 4,
    title: 'Heather Gray Merino Sweater',
    category: 'mid_layers',
    subcategory: 'sweaters',
    brand: 'J.Crew',
    color_family: 'gray',
    color_note: 'heather charcoal gray',
    tag_size: 'M',
    quantity: 1,
    materials: [{ fiber: 'merino wool', pct: 100 }],
    measurements: { waist_in: null, inseam_in: null, rise_in: null, pit_to_pit_in: 20.75, length_in: 26.75 },
    use_tags: ['office', 'layering', 'fall'],
    notes: 'Thin enough to layer cleanly over an oxford shirt.',
    image_file_id: 'demo_img_4',
    created_at: DEMO_CREATED_AT,
  },
  {
    item_id: 5,
    title: 'Midweight Black Fleece Hoodie',
    category: 'mid_layers',
    subcategory: 'hoodies',
    brand: 'Reigning Champ',
    color_family: 'black',
    color_note: 'matte washed black',
    tag_size: 'M',
    quantity: 1,
    materials: [{ fiber: 'cotton', pct: 100 }],
    measurements: { waist_in: null, inseam_in: null, rise_in: null, pit_to_pit_in: 21.5, length_in: 27.0 },
    use_tags: ['casual', 'gym', 'travel'],
    notes: 'Structured French terry with gusseted side panels.',
    image_file_id: 'demo_img_5',
    created_at: DEMO_CREATED_AT,
  },
  {
    item_id: 6,
    title: 'Olive Waxed Field Jacket',
    category: 'outerwear',
    subcategory: 'casual jackets',
    brand: 'Barbour',
    color_family: 'olive',
    color_note: 'sage waxed cotton',
    tag_size: '38',
    quantity: 1,
    materials: [{ fiber: 'cotton', pct: 100 }],
    measurements: { waist_in: null, inseam_in: null, rise_in: null, pit_to_pit_in: 22.5, length_in: 30.5 },
    use_tags: ['rainy', 'casual', 'outerwear'],
    notes: 'Weather-resistant waxed finish with corduroy collar.',
    image_file_id: 'demo_img_6',
    created_at: DEMO_CREATED_AT,
  },
  {
    item_id: 7,
    title: 'Navy Hopsack Blazer',
    category: 'outerwear',
    subcategory: 'blazers',
    brand: 'Spier & Mackay',
    color_family: 'navy',
    color_note: 'textured navy wool',
    tag_size: '38R',
    quantity: 1,
    materials: [{ fiber: 'wool', pct: 100 }],
    measurements: { waist_in: null, inseam_in: null, rise_in: null, pit_to_pit_in: 20.5, length_in: 29.5 },
    use_tags: ['office', 'formal', 'smart casual'],
    notes: 'Half-canvas unpadded shoulder for relaxed tailoring.',
    image_file_id: 'demo_img_7',
    created_at: DEMO_CREATED_AT,
  },
  {
    item_id: 8,
    title: 'Indigo Selvedge Straight Jeans',
    category: 'bottoms',
    subcategory: 'jeans',
    brand: '3sixteen',
    color_family: 'blue',
    color_note: 'deep raw indigo',
    tag_size: '32',
    quantity: 1,
    materials: [{ fiber: 'cotton', pct: 100 }],
    measurements: { waist_in: 32, inseam_in: 30.5, rise_in: 11, pit_to_pit_in: null, length_in: null },
    use_tags: ['casual', 'fall', 'daily'],
    notes: '14.5oz Japanese selvedge denim, hemmed with slight break.',
    image_file_id: 'demo_img_8',
    created_at: DEMO_CREATED_AT,
  },
  {
    item_id: 9,
    title: 'Khaki Stretch Slim Chinos',
    category: 'bottoms',
    subcategory: 'chinos',
    brand: 'Bonobos',
    color_family: 'khaki',
    color_note: 'warm british khaki',
    tag_size: '32x30',
    quantity: 1,
    materials: [
      { fiber: 'cotton', pct: 98 },
      { fiber: 'elastane', pct: 2 },
    ],
    measurements: { waist_in: 32.5, inseam_in: 30, rise_in: 10.25, pit_to_pit_in: null, length_in: null },
    use_tags: ['office', 'casual', 'travel'],
    notes: 'Versatile mid-weight twill that pairs with navy and olive.',
    image_file_id: 'demo_img_9',
    created_at: DEMO_CREATED_AT,
  },
  {
    item_id: 10,
    title: 'White Achilles Low Sneakers',
    category: 'footwear',
    subcategory: 'sneakers',
    brand: 'Common Projects',
    color_family: 'white',
    color_note: 'matte full-grain white',
    tag_size: '43 / 10',
    quantity: 1,
    materials: [{ fiber: 'leather', pct: 100 }],
    measurements: { waist_in: null, inseam_in: null, rise_in: null, pit_to_pit_in: null, length_in: null },
    use_tags: ['casual', 'smart casual', 'travel'],
    notes: 'Minimal low profile pairs cleanly with jeans or chinos.',
    image_file_id: 'demo_img_10',
    created_at: DEMO_CREATED_AT,
  },
  {
    item_id: 11,
    title: 'Brown Cap-Toe Service Boots',
    category: 'footwear',
    subcategory: 'boots',
    brand: 'Grant Stone',
    color_family: 'brown',
    color_note: 'crimson chromexcel',
    tag_size: '9.5D',
    quantity: 1,
    materials: [{ fiber: 'leather', pct: 100 }],
    measurements: { waist_in: null, inseam_in: null, rise_in: null, pit_to_pit_in: null, length_in: null },
    use_tags: ['fall', 'rainy', 'office'],
    notes: 'Goodyear welted with studded rubber sole for wet weather.',
    image_file_id: 'demo_img_11',
    created_at: DEMO_CREATED_AT,
  },
  {
    item_id: 12,
    title: 'Chestnut Leather Belt',
    category: 'accessories',
    subcategory: 'belts',
    brand: 'Tanner Goods',
    color_family: 'brown',
    color_note: 'vegetable-tanned chestnut',
    tag_size: '34',
    quantity: 1,
    materials: [{ fiber: 'leather', pct: 100 }],
    measurements: { waist_in: null, inseam_in: null, rise_in: null, pit_to_pit_in: null, length_in: null },
    use_tags: ['office', 'casual', 'daily'],
    notes: 'Matches the brown service boots cleanly with brass hardware.',
    image_file_id: 'demo_img_12',
    created_at: DEMO_CREATED_AT,
  },
];

export function createDemoProfile(): ProfileData {
  return {
    schema_version: '1.0',
    updated_at: DEMO_CREATED_AT,
    units: {
      length: 'in',
      weight: 'lbs',
    },
    body: {
      height_in: 70,
      weight_lbs: 168,
      chest_in: 39,
      shoulders_in: 18,
      natural_waist_in: 31.5,
      pant_waist_in: 32,
      hip_in: 37.5,
      inseam_in: 30.5,
    },
    sizing_targets: {
      top_size: 'M',
      bottom_waist: 32,
      bottom_inseam: 30,
      shoe_size: '10',
    },
    style_profile: {
      age: 29,
      gender: 'Male',
      city: 'San Francisco',
      state: 'CA',
      skinTone: 'Olive',
      stylePreferences:
        'Modern minimalist and smart casual. Prefers relaxed tailored cuts, natural breathable fabrics (merino wool, selvedge denim, linen, oxford cloth), and versatile earthy neutrals (olive, navy, ecru, charcoal). Avoid synthetic sheen and loud logos.',
    },
    savedOutfits: [
      {
        id: 'demo_outfit_1',
        name: 'SF Smart-Casual Office',
        itemIds: [2, 7, 9, 11, 12],
        signature: computeOutfitSignature([2, 7, 9, 11, 12]),
        createdAt: DEMO_CREATED_AT,
        updatedAt: DEMO_CREATED_AT,
      },
      {
        id: 'demo_outfit_2',
        name: 'Weekend Field Layer',
        itemIds: [1, 6, 8, 10],
        signature: computeOutfitSignature([1, 6, 8, 10]),
        createdAt: DEMO_CREATED_AT,
        updatedAt: DEMO_CREATED_AT,
      },
      {
        id: 'demo_outfit_3',
        name: 'Cozy Coffee & Errands',
        itemIds: [4, 8, 10],
        signature: computeOutfitSignature([4, 8, 10]),
        createdAt: DEMO_CREATED_AT,
        updatedAt: DEMO_CREATED_AT,
      },
    ],
    trips: [
      {
        id: 'demo_trip_london_amsterdam',
        name: 'London & Amsterdam Autumn Loop',
        stops: [
          { location: 'London, UK', startDate: '2026-10-12', endDate: '2026-10-15', notes: 'Museums & 1 nice dinner' },
          { location: 'Amsterdam, Netherlands', startDate: '2026-10-15', endDate: '2026-10-18', notes: 'Canal walks & casual cafes' },
        ],
        vibe: 'Lots of walking, museums by day, 1 nice dinner, carry-on only',
        carryOnBags: 1,
        checkedBags: 0,
        packedQuantities: { '1': 2 },
        packedItemIds: ['1', '2', '4', '6', '7', '8', '9', '10', '11', '12'],
        checkedItemIds: ['1', '6', '8', '11'],
        suggestedOutfits: [
          {
            dayLabel: 'Rainy Pub Walk',
            note: 'Waxed field jacket handles light drizzle; boots stay comfortable on cobblestones.',
            itemIds: ['1', '4', '6', '8', '11', '12'],
          },
          {
            dayLabel: 'Gallery & Market Exploring',
            note: 'Easy mid-layer pairing under the Barbour jacket with clean sneakers for dry intervals.',
            itemIds: ['2', '4', '6', '9', '10', '12'],
          },
          {
            dayLabel: 'Smart-Casual Dinner',
            note: 'Sharp look using the hopsack blazer packed as your dress-up anchor.',
            itemIds: ['2', '7', '9', '11', '12'],
          },
          {
            dayLabel: 'Easy Transit Layers',
            note: 'Comfortable layered travel outfit that transitions straight into evening canal walks.',
            itemIds: ['1', '4', '6', '8', '10'],
          },
        ],
      },
    ],
    reference_images: {
      front_file_id: null,
      side_file_id: null,
    },
    wishlist: [
      {
        id: 'demo_wish_1',
        label: 'Charcoal Flannel Dress Trousers',
        category: 'bottoms',
        sub_type: 'dress trousers',
        color_family: 'gray',
        gap_reason: 'Elevates the navy blazer for formal evenings and client meetings.',
        recommended_size: '32x30',
        recommended_material: '100% wool flannel',
        est_budget: '$140–$200',
        search_query: 'charcoal wool flannel dress trousers slim tapered 32x30',
        saved_at: DEMO_CREATED_AT,
        rank: 1,
      },
    ],
    dismissed_recommendations: [],
  };
}

export function createDemoWardrobe(): WardrobeData {
  return {
    schema_version: '1.0',
    updated_at: DEMO_CREATED_AT,
    items: DEMO_ITEMS.map((item) => ({
      ...item,
      materials: item.materials.map((m) => ({ ...m })),
      measurements: { ...item.measurements },
      use_tags: [...item.use_tags],
    })),
  };
}

export const DEMO_WARDROBE_SUMMARY: WardrobeSummary = {
  have: 'Strong smart-casual core: white tee, oxford shirt, navy blazer, olive waxed jacket, selvedge denim, khaki chinos, white sneakers, and brown boots.',
  missing: 'Formal tailored trousers, dark penny loafers, and a dedicated lightweight rain shell or dress shirt for sharper occasions.',
};

export const DEMO_WARDROBE_RECS: DiscoveryRecommendation[] = [
  {
    id: 'demo_rec_1',
    label: 'Crisp White Poplin Dress Shirt',
    category: 'tops',
    sub_type: 'dress shirts',
    color_family: 'white',
    gap_reason: 'Unlocks sharper formal and evening combinations under the navy hopsack blazer.',
    recommended_size: '15.5 / 33',
    recommended_material: '100% two-ply cotton poplin',
    est_budget: '$80–$120',
    search_query: 'white two-ply cotton poplin dress shirt spread collar',
  },
  {
    id: 'demo_rec_2',
    label: 'Dark Brown Suede Penny Loafers',
    category: 'footwear',
    sub_type: 'loafers',
    color_family: 'brown',
    gap_reason: 'Bridges the gap between white sneakers and heavy service boots for office and dinner outfits.',
    recommended_size: '9.5D / 10',
    recommended_material: 'Goodyear-welted suede',
    est_budget: '$180–$280',
    search_query: 'dark brown suede penny loafers goodyear welt',
  },
  {
    id: 'demo_rec_3',
    label: 'Charcoal Wool Dress Trousers',
    category: 'bottoms',
    sub_type: 'dress trousers',
    color_family: 'gray',
    gap_reason: 'Pairs cleanly with the navy blazer and heather sweater for polished cold-weather looks.',
    recommended_size: '32x30',
    recommended_material: '100% worsted or flannel wool',
    est_budget: '$120–$190',
    search_query: 'charcoal gray wool dress trousers flat front 32x30',
  },
  {
    id: 'demo_rec_4',
    label: 'Minimalist Steel Field Watch',
    category: 'accessories',
    sub_type: 'watches',
    color_family: 'black',
    gap_reason: 'Adds subtle polish to simple tee-and-denim or polo outfits without feeling flashy.',
    recommended_size: '38mm case',
    recommended_material: 'Brushed stainless steel',
    est_budget: '$120–$250',
    search_query: '38mm brushed steel field watch black dial',
  },
];

export function buildDemoOutfit(
  items: WardrobeItem[],
  constraints: Record<Category, ConstraintState>,
  situation: 'casual' | 'office' | 'formal' | 'gym',
  weather: WeatherOption,
  localWeatherSummary?: string | null,
  excludedSignatures: string[] = [],
  pinnedItemIds: number[] = []
): GeneratedOutfit {
  const pinnedSet = new Set(pinnedItemIds);
  const pinnedItems = items.filter((it) => pinnedSet.has(it.item_id));
  const pinnedCategories = new Set<Category>(pinnedItems.map((it) => it.category));

  const byCategory = (cat: Category) => items.filter((it) => it.category === cat);
  const pickPreferred = (cat: Category, preferredIds: number[], offset = 0): WardrobeItem | undefined => {
    if (pinnedCategories.has(cat)) return undefined;
    if (constraints[cat] === 'disabled') return undefined;
    const pool = byCategory(cat);
    if (pool.length === 0) return undefined;
    const ordered: WardrobeItem[] = [];
    for (const id of preferredIds) {
      const found = pool.find((it) => it.item_id === id);
      if (found) ordered.push(found);
    }
    for (const it of pool) {
      if (!ordered.some((o) => o.item_id === it.item_id)) ordered.push(it);
    }
    return ordered[offset % ordered.length];
  };

  const presets: Record<
    typeof situation,
    {
      title: string;
      mood: GeneratedOutfit['setting_mood'];
      rationale: string;
      tops: number[];
      mid: number[];
      outer: number[];
      bottoms: number[];
      footwear: number[];
      accessories: number[];
    }
  > = {
    office: {
      title: 'Refined Smart-Casual Office',
      mood: 'office',
      rationale:
        'Sample preview (Demo Mode): balances structured tailoring with breathable shirting and grounded leather accents.',
      tops: [2, 3, 1],
      mid: [4, 5],
      outer: [7, 6],
      bottoms: [9, 8],
      footwear: [11, 10],
      accessories: [12],
    },
    formal: {
      title: 'Clean Evening Tailoring',
      mood: 'evening',
      rationale:
        'Sample preview (Demo Mode): anchors an evening look with sharp layering, clean trousers, and cohesive leather tone.',
      tops: [2, 3, 1],
      mid: [4],
      outer: [7, 6],
      bottoms: [9, 8],
      footwear: [11, 10],
      accessories: [12],
    },
    gym: {
      title: 'Off-Duty Training Layer',
      mood: 'gym',
      rationale:
        'Sample preview (Demo Mode): keeps things minimal with a breathable base layer and comfortable everyday trainers.',
      tops: [1, 3],
      mid: [5, 4],
      outer: [6],
      bottoms: [8, 9],
      footwear: [10, 11],
      accessories: [],
    },
    casual: {
      title: 'Weekend Heritage Layers',
      mood: 'casual_day',
      rationale:
        'Sample preview (Demo Mode): combines relaxed everyday texture and tonal contrast for an effortless silhouette.',
      tops: [3, 1, 2],
      mid: [4, 5],
      outer: [6, 7],
      bottoms: [8, 9],
      footwear: [10, 11],
      accessories: [12],
    },
  };

  const preset = presets[situation];
  const excludedSet = new Set(excludedSignatures);

  const buildCandidate = (variantIdx: number): number[] => {
    const selected: number[] = pinnedItems.map((it) => it.item_id);
    const pushIf = (item?: WardrobeItem) => {
      if (item && !selected.includes(item.item_id)) {
        selected.push(item.item_id);
      }
    };

    pushIf(pickPreferred('tops', preset.tops, variantIdx));
    const includeMid =
      constraints.mid_layers === 'required' ||
      (constraints.mid_layers === 'optional' &&
        (weather === 'cold' || weather === 'rainy' || situation === 'gym' || variantIdx % 3 === 1));
    if (includeMid) pushIf(pickPreferred('mid_layers', preset.mid, Math.floor(variantIdx / 2)));

    const includeOuter =
      constraints.outerwear === 'required' ||
      (constraints.outerwear === 'optional' &&
        (weather !== 'hot' || situation === 'office' || situation === 'formal'));
    if (includeOuter) pushIf(pickPreferred('outerwear', preset.outer, variantIdx));

    pushIf(pickPreferred('bottoms', preset.bottoms, Math.floor(variantIdx / 2)));
    pushIf(pickPreferred('footwear', preset.footwear, Math.floor(variantIdx / 3)));

    const includeAcc =
      constraints.accessories === 'required' ||
      (constraints.accessories === 'optional' && situation !== 'gym' && variantIdx % 2 === 0);
    if (includeAcc) pushIf(pickPreferred('accessories', preset.accessories, variantIdx));

    for (const cat of Object.keys(constraints) as Category[]) {
      if (
        !pinnedCategories.has(cat) &&
        constraints[cat] === 'required' &&
        !selected.some((id) => items.find((i) => i.item_id === id)?.category === cat)
      ) {
        pushIf(byCategory(cat)[0]);
      }
    }
    return selected;
  };

  let chosen = buildCandidate(0);
  for (let v = 0; v < 12; v += 1) {
    const candidate = buildCandidate(v);
    if (candidate.length > 0 && !excludedSet.has(computeOutfitSignature(candidate))) {
      chosen = candidate;
      break;
    }
  }

  return {
    title: preset.title,
    setting_mood: weather === 'cold' ? 'cold_weather' : preset.mood,
    selected_item_ids: chosen,
    rationale: localWeatherSummary
      ? `${preset.rationale} Layered for ${localWeatherSummary}.`
      : preset.rationale,
  };
}

export function buildDemoOutfitFeedback(
  selectedItems: WardrobeItem[],
  occasion?: string,
  note?: string,
  styleProfile?: StyleProfile
): string {
  const names = selectedItems.slice(0, 4).map((it) => formatItemLabel(it));
  const colors = Array.from(new Set(selectedItems.map((it) => it.color_family)));
  const materials = Array.from(
    new Set(selectedItems.flatMap((it) => it.materials.map((m) => m.fiber)).filter(Boolean))
  ).slice(0, 3);
  const occasionPhrase = occasion?.trim() ? `for ${occasion.trim()}` : 'for everyday wear';
  const colorSummary = colors.length > 0 ? colors.join(', ') : 'neutral';
  const materialSummary = materials.length > 0 ? ` (${materials.join(' / ')})` : '';
  const prefNote = styleProfile?.stylePreferences
    ? ' Aligns cleanly with your minimalist natural-fabric preferences.'
    : '';
  const noteHint = note?.trim() ? ` Fits the brief "${note.trim()}".` : '';

  return `Sample preview (Demo Mode): Pairing ${names.join(' + ')} works cohesively ${occasionPhrase} with balanced ${colorSummary} tones${materialSummary}.${prefNote}${noteHint} Consider cuffing or tucking the base layer slightly to sharpen the waist line.`;
}

export function buildDemoStylePreview(
  selectedItems: WardrobeItem[],
  situation: 'casual' | 'office' | 'formal' | 'gym',
  weather: WeatherOption
): StylingPreview {
  const orderedLabels = selectedItems.map((it) => ({
    label: formatItemLabel(it),
    category: CATEGORY_LABELS[it.category],
  }));

  const backdropMap: Record<typeof situation, StylingPreview['backdrop_theme']> = {
    casual: weather === 'rainy' || weather === 'cold' ? 'overcast_slate' : 'plain_studio',
    office: 'limestone_office',
    formal: 'warm_evening',
    gym: 'concrete_gym',
  };

  return {
    headline: 'Sample preview (Demo Mode)',
    backdrop_theme: backdropMap[situation],
    proportion_note:
      'Balanced medium top silhouette over a 32x30 slim-straight trouser line creates a clean leg break with minimal bunching at the ankle.',
    layering_steps: orderedLabels.map(
      (entry, i) => `Step ${i + 1} (${entry.category}): Layer ${entry.label} cleanly at the collar and hem.`
    ),
    color_harmony:
      'Grounded earth and navy neutrals keep contrast restrained and cohesive across daylight or evening lighting.',
  };
}

export const DEMO_SAMPLE_BUY_CHECK = {
  verdict: 'Buy' as const,
  item_guess: 'Sample preview (Demo Mode) · Dark Brown Suede Loafers',
  summary:
    'Live Gemini analysis is disabled in Demo Mode — this pre-baked sample shows how a buy-check verdict looks against your closet.',
  overlap: 'No loafers currently in the sample closet; bridges white sneakers and service boots.',
  gap_fit: 'Pairs with smart-casual office and evening outfits using the navy blazer and khaki chinos.',
  pairings: ['Navy Hopsack Blazer', 'Khaki Stretch Slim Chinos', 'Light Blue Oxford Button-Down'],
};

export function buildDemoTripOutfits(
  packedItems: WardrobeItem[],
  stops: TripStop[],
  vibe?: string,
  variationIndex = 0
): TripSuggestedOutfit[] {
  if (packedItems.length === 0) return [];
  const byCat = (cat: Category) =>
    packedItems.filter((it) => it.category === cat).map((it) => String(it.item_id));
  const pickAt = (pool: string[], idx: number): string | undefined =>
    pool.length > 0 ? pool[(idx + variationIndex) % pool.length] : undefined;

  const tops = byCat('tops');
  const mids = byCat('mid_layers');
  const outers = byCat('outerwear');
  const bottoms = byCat('bottoms');
  const footwear = byCat('footwear');
  const accessories = byCat('accessories');
  const headwear = byCat('headwear');

  const packedSet = new Set(packedItems.map((it) => String(it.item_id)));
  const clean = (ids: Array<string | undefined>): string[] =>
    Array.from(new Set(ids.filter((id): id is string => Boolean(id) && packedSet.has(id!))));

  const stop0 = stops[0]?.location?.trim();
  const stop1 = stops[1]?.location?.trim() || stop0;
  const stop0Note = stops[0]?.notes?.trim();
  const stop1Note = stops[1]?.notes?.trim() || stop0Note;
  const vibeSuffix = vibe?.trim() ? ` · ${vibe.trim()}` : '';
  const stop0Suffix = stop0Note ? ` (${stop0Note})` : '';
  const stop1Suffix = stop1Note ? ` (${stop1Note})` : '';

  const templates: TripSuggestedOutfit[] = [
    {
      dayLabel: stop0 ? `Rainy Walk in ${stop0.split(',')[0]}` : 'Rainy City Walk',
      note: `Sample preview (Demo Mode): practical layering built from your packing list${stop0Suffix}${vibeSuffix}.`,
      itemIds: clean([pickAt(tops, 0), pickAt(mids, 0), pickAt(outers, 0), pickAt(bottoms, 0), pickAt(footwear, 0), pickAt(accessories, 0)]),
    },
    {
      dayLabel: 'Casual Daytime Exploring',
      note: 'Sample preview (Demo Mode): versatile mix-and-match combo reusing core packed pieces.',
      itemIds: clean([pickAt(tops, 1), pickAt(outers, 0), pickAt(bottoms, 1), pickAt(footwear, 1), pickAt(headwear, 0), pickAt(accessories, 0)]),
    },
    {
      dayLabel: stop1 ? `Nice Dinner (${stop1.split(',')[0]})` : 'Smart-Casual Dinner',
      note: `Sample preview (Demo Mode): sharpest evening combination from your current checklist${stop1Suffix}.`,
      itemIds: clean([pickAt(tops, 1), pickAt(mids, 1), pickAt(outers, 1), pickAt(bottoms, 1), pickAt(footwear, 1), pickAt(accessories, 0)]),
    },
    {
      dayLabel: 'Easy Transit & Travel',
      note: 'Sample preview (Demo Mode): comfortable layered outfit for train, flight, or long walk days.',
      itemIds: clean([pickAt(tops, 0), pickAt(mids, 0), pickAt(bottoms, 0), pickAt(footwear, 0)]),
    },
  ];

  // Guarantee non-empty unique outfit combinations from whatever the user packed
  const seen = new Set<string>();
  const out: TripSuggestedOutfit[] = [];
  for (const tpl of templates) {
    if (tpl.itemIds.length === 0) continue;
    const sig = [...tpl.itemIds].sort().join('|');
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push(tpl);
  }
  if (out.length === 0 && packedItems.length > 0) {
    out.push({
      dayLabel: 'Packed Capsule Look',
      note: 'Sample preview (Demo Mode): outfit assembled from your current packing checklist.',
      itemIds: packedItems.slice(0, 5).map((it) => String(it.item_id)),
    });
  }
  return out;
}

export function buildDemoTripPlan(
  items: WardrobeItem[],
  stops: TripStop[],
  vibe?: string,
  _carryOnBags = 1,
  checkedBags = 0,
  pinnedItemIds: string[] = []
): {
  packedItemIds: string[];
  packedQuantities: Record<string, number>;
  suggestedOutfits: TripSuggestedOutfit[];
} {
  const validSet = new Set(items.map((it) => String(it.item_id)));
  const cleanPinned = pinnedItemIds.filter((id) => validSet.has(id));
  const pickExisting = (preferred: string[], fallbackCat?: Category, max = 2): string[] => {
    const picked: string[] = [];
    for (const id of preferred) {
      if (validSet.has(id) && !picked.includes(id)) {
        picked.push(id);
      }
    }
    if (picked.length === 0 && fallbackCat) {
      for (const it of items) {
        if (it.category === fallbackCat && picked.length < max) {
          picked.push(String(it.item_id));
        }
      }
    }
    return picked;
  };

  const isChecked = checkedBags > 0;
  const tops = pickExisting(['1', '2', '3'], 'tops', isChecked ? 3 : 2);
  const mids = pickExisting(['4', '5'], 'mid_layers', isChecked ? 2 : 1);
  const outers = pickExisting(['6', '7'], 'outerwear', isChecked ? 2 : 1);
  const bottoms = pickExisting(['8', '9'], 'bottoms', 2);
  const footwear = pickExisting(['10', '11'], 'footwear', isChecked ? 2 : 1);
  const accessories = pickExisting(['12'], 'accessories', 1);

  const packedItemIds = Array.from(
    new Set([...cleanPinned, ...tops, ...mids, ...outers, ...bottoms, ...footwear, ...accessories])
  ).filter((id) => validSet.has(id));

  const packedQuantities: Record<string, number> = {};
  for (const id of packedItemIds) {
    const item = items.find((it) => String(it.item_id) === id);
    if (item && item.quantity > 1) {
      packedQuantities[id] = isChecked ? item.quantity : Math.min(item.quantity, 2);
    } else {
      packedQuantities[id] = 1;
    }
  }

  const packedItems = packedItemIds
    .map((id) => items.find((it) => String(it.item_id) === id))
    .filter((it): it is WardrobeItem => Boolean(it));

  return {
    packedItemIds,
    packedQuantities,
    suggestedOutfits: buildDemoTripOutfits(packedItems, stops, vibe, 0),
  };
}

