import {
  CATEGORY_LABELS,
  COLOR_SWATCHES,
  formatItemLabel,
  type Category,
  type ProfileData,
  type StylingPreview,
  type WardrobeItem,
  type WeatherOption,
} from '../types/closet';

export interface StitchTryOnOptions {
  personImageUrl: string | null;
  items: WardrobeItem[];
  images: Record<string, string>;
  situation: string;
  weather: WeatherOption;
  includePerson?: boolean;
}

export interface StitchedSheetResult {
  dataUrl: string;
  blob: Blob;
  width: number;
  height: number;
}

const PROMPT_LAYER_ORDER: Category[] = [
  'essentials',
  'tops',
  'mid_layers',
  'outerwear',
  'bottoms',
  'footwear',
  'headwear',
  'accessories',
];

const SETTING_DESCRIPTIONS: Record<string, string> = {
  casual: 'relaxed natural daylight street or courtyard backdrop',
  office: 'clean modern architectural office or limestone lobby in soft daylight',
  formal: 'refined warm-lit gallery or upscale evening interior',
  gym: 'minimal modern fitness studio with neutral concrete walls and bright even lighting',
};

const WEATHER_DESCRIPTIONS: Record<WeatherOption, string> = {
  hot: 'bright warm summer daylight',
  mild: 'soft overcast spring/fall daylight',
  cold: 'crisp cool winter natural light',
  rainy: 'moody diffused rainy-day outdoor light',
};

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawImageFitted(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  mode: 'cover' | 'contain',
  bgFill = '#F3F0EA'
) {
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxRatio = w / Math.max(1, h);

  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 8);
  ctx.clip();

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (mode === 'cover') {
    let dw = w;
    let dh = h;
    let dx = x;
    let dy = y;
    if (imgRatio > boxRatio) {
      dw = h * imgRatio;
      dx = x - (dw - w) / 2;
    } else {
      dh = w / imgRatio;
      // Anchor toward the top for portraits so faces/heads are not cropped
      dy = y;
    }
    ctx.drawImage(img, dx, dy, dw, dh);
  } else {
    ctx.fillStyle = bgFill;
    ctx.fillRect(x, y, w, h);
    let dw = w;
    let dh = h;
    if (imgRatio > boxRatio) {
      dh = w / imgRatio;
    } else {
      dw = h * imgRatio;
    }
    const dx = x + (w - dw) / 2;
    const dy = y + (h - dh) / 2;
    ctx.drawImage(img, dx, dy, dw, dh);
  }
  ctx.restore();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current) {
    let tail = current;
    if (lines.length === maxLines - 1 && words.join(' ').length > lines.join(' ').length + tail.length) {
      while (tail.length > 3 && ctx.measureText(`${tail}…`).width > maxWidth) {
        tail = tail.slice(0, -1);
      }
      tail = `${tail.trim()}…`;
    }
    lines.push(tail);
  }
  return lines.slice(0, maxLines);
}

function canvasToResult(canvas: HTMLCanvasElement): Promise<StitchedSheetResult> {
  const dataUrl = canvas.toDataURL('image/png');
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve({ dataUrl, blob, width: canvas.width, height: canvas.height });
      } else {
        reject(new Error('Could not encode image to PNG.'));
      }
    }, 'image/png');
  });
}

/**
 * Converts an image URL (data URL or CORS-accessible HTTP URL) into a PNG blob
 * at its full native resolution for clipboard copying or download.
 */
export async function imageUrlToPngBlob(url: string): Promise<StitchedSheetResult> {
  const img = await loadImage(url);
  if (!img) {
    throw new Error('Could not load the personal reference photo.');
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, img.naturalWidth);
  canvas.height = Math.max(1, img.naturalHeight);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize HTML canvas context.');
  }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvasToResult(canvas);
}

interface GridLayoutConfig {
  cols: number;
  rows: number;
  cardW: number;
  cardH: number;
  cardImgH: number;
  cardLabelH: number;
}

function computeGarmentGrid(itemCount: number, withPerson: boolean): GridLayoutConfig {
  const count = Math.max(1, itemCount);
  const cardLabelH = 88;

  if (!withPerson) {
    const cols = count === 1 ? 1 : count <= 4 ? 2 : count <= 9 ? 3 : 4;
    const rows = Math.ceil(count / cols);
    const cardW = cols === 1 ? 420 : cols === 2 ? 320 : cols === 3 ? 280 : 250;
    const cardImgH = cols === 1 ? 440 : cols === 2 ? 320 : cols === 3 ? 290 : 250;
    return { cols, rows, cardW, cardH: cardImgH + cardLabelH, cardImgH, cardLabelH };
  }

  if (count === 1) {
    const cardW = 420;
    const cardImgH = 520;
    return { cols: 1, rows: 1, cardW, cardH: cardImgH + cardLabelH, cardImgH, cardLabelH };
  }
  if (count === 2) {
    const cardW = 360;
    const cardImgH = 380;
    return { cols: 1, rows: 2, cardW, cardH: cardImgH + cardLabelH, cardImgH, cardLabelH };
  }
  if (count <= 4) {
    const cardW = 300;
    const cardImgH = 380;
    return { cols: 2, rows: 2, cardW, cardH: cardImgH + cardLabelH, cardImgH, cardLabelH };
  }
  if (count <= 6) {
    const cardW = 285;
    const cardImgH = 262;
    return { cols: 2, rows: 3, cardW, cardH: cardImgH + cardLabelH, cardImgH, cardLabelH };
  }
  const cols = 3;
  const rows = Math.ceil(count / cols);
  const cardW = 250;
  const cardImgH = rows <= 3 ? 248 : 220;
  return { cols, rows, cardW, cardH: cardImgH + cardLabelH, cardImgH, cardLabelH };
}

function drawGarmentCard(
  ctx: CanvasRenderingContext2D,
  item: WardrobeItem,
  loadedImg: HTMLImageElement | null,
  idx: number,
  x: number,
  y: number,
  cardW: number,
  cardImgH: number,
  cardH: number
) {
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, x, y, cardW, cardH, 12);
  ctx.fill();
  ctx.strokeStyle = '#E5E1D8';
  ctx.lineWidth = 1;
  ctx.stroke();

  const imgX = x + 10;
  const imgY = y + 10;
  const imgW = cardW - 20;
  const imgH = cardImgH - 12;

  if (loadedImg) {
    drawImageFitted(ctx, loadedImg, imgX, imgY, imgW, imgH, 'contain', '#F5F2EC');
  } else {
    ctx.fillStyle = '#F3F0EA';
    drawRoundedRect(ctx, imgX, imgY, imgW, imgH, 8);
    ctx.fill();

    const swatchColor = COLOR_SWATCHES[item.color_family] ?? '#7E7A72';
    const radius = Math.min(34, Math.floor(Math.min(imgW, imgH) * 0.22));
    ctx.fillStyle = swatchColor;
    ctx.beginPath();
    ctx.arc(imgX + imgW / 2, imgY + imgH / 2 - 12, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#D5CFC2';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#5F5B53';
    ctx.font = '500 12px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(item.subcategory.toUpperCase(), imgX + imgW / 2, imgY + imgH / 2 + radius + 16);
    ctx.textAlign = 'left';
  }

  // Category tag text
  ctx.fillStyle = '#78736A';
  ctx.font = '700 10px system-ui, -apple-system, sans-serif';
  const catText = `${idx + 1}. ${CATEGORY_LABELS[item.category].toUpperCase()}`;
  ctx.fillText(catText, x + 12, y + cardImgH + 18);

  // Garment title wrapped up to 2 lines
  ctx.fillStyle = '#222222';
  ctx.font = '600 13px system-ui, -apple-system, sans-serif';
  const labelLines = wrapTextLines(ctx, formatItemLabel(item), cardW - 24, 2);
  labelLines.forEach((line, lineIdx) => {
    ctx.fillText(line, x + 12, y + cardImgH + 37 + lineIdx * 16);
  });

  // Metadata line (color / size)
  ctx.fillStyle = '#78736A';
  ctx.font = '400 11px system-ui, -apple-system, sans-serif';
  const metaParts: string[] = [];
  if (item.color_note?.trim()) metaParts.push(item.color_note.trim());
  else metaParts.push(item.color_family);
  if (item.tag_size?.trim()) metaParts.push(`Size ${item.tag_size.trim()}`);
  const metaText = wrapTextLines(ctx, metaParts.join(' · '), cardW - 24, 1)[0] ?? '';
  ctx.fillText(metaText, x + 12, y + cardImgH + 74);
}

/**
 * Stitches either:
 * - Combined sheet (`includePerson = true`): A large, high-resolution hero panel for
 *   the personal reference photo on the left (~47%–58% of sheet width, full content height,
 *   uncropped `contain` framing) paired with a clean garment grid on the right.
 * - Garments-only sheet (`includePerson = false`): A clean garment grid designed to be
 *   attached alongside the separate full-resolution personal photo in Gemini.
 */
export async function stitchTryOnCanvas({
  personImageUrl,
  items,
  images,
  situation,
  weather,
  includePerson = true,
}: StitchTryOnOptions): Promise<StitchedSheetResult> {
  const orderedItems = [...items].sort(
    (a, b) => PROMPT_LAYER_ORDER.indexOf(a.category) - PROMPT_LAYER_ORDER.indexOf(b.category)
  );

  const [personImg, ...itemImgs] = await Promise.all([
    includePerson && personImageUrl ? loadImage(personImageUrl) : Promise.resolve(null),
    ...orderedItems.map((it) => {
      const src = it.image_file_id ? images[it.image_file_id] ?? null : null;
      return src ? loadImage(src) : Promise.resolve(null);
    }),
  ]);

  const padding = 32;
  const gap = 18;
  const sectionGap = 28;
  const headerH = 82;

  const grid = computeGarmentGrid(orderedItems.length, includePerson);
  const rightGridW = grid.cols * grid.cardW + (grid.cols - 1) * gap;
  const rightGridH = grid.rows * grid.cardH + (grid.rows - 1) * gap;

  const personLabelH = 98;
  const contentH = includePerson ? Math.max(960, rightGridH) : rightGridH;

  // Give the personal reference photo ~48%–58% of content width so facial/body detail stays high-res
  let personPanelW = 0;
  if (includePerson) {
    const heroImgAreaH = contentH - personLabelH - 22;
    const natRatio = personImg
      ? Math.max(0.5, Math.min(0.95, personImg.naturalWidth / Math.max(1, personImg.naturalHeight)))
      : 0.72;
    const aspectMatchedW = Math.round(heroImgAreaH * natRatio) + 28;
    const minShareW = Math.round(rightGridW * 0.92);
    personPanelW = Math.max(660, minShareW, Math.min(820, aspectMatchedW));
  }

  const width = includePerson
    ? padding * 2 + personPanelW + sectionGap + rightGridW
    : padding * 2 + rightGridW;
  const height = headerH + contentH + padding;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize HTML canvas context.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Background
  ctx.fillStyle = '#F7F5F0';
  ctx.fillRect(0, 0, width, height);

  // Header
  ctx.fillStyle = '#222222';
  ctx.font = '600 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    includePerson ? 'Virtual Try-On Reference Sheet' : 'Selected Garments Reference Sheet',
    padding,
    40
  );

  ctx.fillStyle = '#5F5B53';
  ctx.font = '400 14px system-ui, -apple-system, sans-serif';
  const sitLabel = situation.charAt(0).toUpperCase() + situation.slice(1);
  const wxLabel = weather.charAt(0).toUpperCase() + weather.slice(1);
  const subtitle = includePerson
    ? `${sitLabel} · ${wxLabel} weather · ${orderedItems.length} selected ${orderedItems.length === 1 ? 'item' : 'items'} · Primary photo left, garments right`
    : `${sitLabel} · ${wxLabel} weather · ${orderedItems.length} selected ${orderedItems.length === 1 ? 'item' : 'items'} · Pair with separate full-res photo`;
  ctx.fillText(subtitle, padding, 63);

  // Left Hero Zone: Personal Reference Photo
  if (includePerson) {
    const px = padding;
    const py = headerH;

    ctx.fillStyle = '#FFFFFF';
    drawRoundedRect(ctx, px, py, personPanelW, contentH, 14);
    ctx.fill();
    ctx.strokeStyle = '#1E4E79';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    const imgX = px + 14;
    const imgY = py + 14;
    const imgW = personPanelW - 28;
    const imgH = contentH - personLabelH - 22;

    if (personImg) {
      // Use contain so the head, face, hair, shoulders, and feet are never cropped or distorted
      drawImageFitted(ctx, personImg, imgX, imgY, imgW, imgH, 'contain', '#EFEBE3');
    } else {
      ctx.fillStyle = '#EFEBE3';
      drawRoundedRect(ctx, imgX, imgY, imgW, imgH, 8);
      ctx.fill();
      ctx.fillStyle = '#5F5B53';
      ctx.font = '600 18px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('No Front Photo', imgX + imgW / 2, imgY + imgH / 2 - 10);
      ctx.font = '400 14px system-ui, -apple-system, sans-serif';
      ctx.fillText('Add a clear front reference photo in the Profile tab', imgX + imgW / 2, imgY + imgH / 2 + 16);
      ctx.textAlign = 'left';
    }

    const footerY = py + contentH - personLabelH;

    // Subtle divider above hero caption
    ctx.strokeStyle = '#EFEBE3';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px + 14, footerY + 2);
    ctx.lineTo(px + personPanelW - 14, footerY + 2);
    ctx.stroke();

    // Badge + Label
    ctx.fillStyle = '#1E4E79';
    drawRoundedRect(ctx, px + 18, footerY + 18, 174, 24, 5);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 11px system-ui, -apple-system, sans-serif';
    ctx.fillText('PRIMARY SUBJECT · PERSON', px + 30, footerY + 34);

    ctx.fillStyle = '#222222';
    ctx.font = '600 18px system-ui, -apple-system, sans-serif';
    ctx.fillText('Personal Reference Photo', px + 18, footerY + 66);

    ctx.fillStyle = '#5F5B53';
    ctx.font = '400 13px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      'Preserve exact face, skin tone, hair, build & body proportions — swap clothing only',
      px + 18,
      footerY + 86
    );
  }

  // Right Zone (or Full Canvas for garments-only): Garment Thumbnail Grid
  const gridStartX = includePerson ? padding + personPanelW + sectionGap : padding;
  const gridOffsetY =
    includePerson && contentH > rightGridH ? Math.round((contentH - rightGridH) / 2) : 0;
  const gridStartY = headerH + gridOffsetY;

  orderedItems.forEach((item, idx) => {
    const col = idx % grid.cols;
    const row = Math.floor(idx / grid.cols);
    const x = gridStartX + col * (grid.cardW + gap);
    const y = gridStartY + row * (grid.cardH + gap);
    drawGarmentCard(ctx, item, itemImgs[idx], idx, x, y, grid.cardW, grid.cardImgH, grid.cardH);
  });

  return canvasToResult(canvas);
}

/**
 * Generates a detailed Gemini image-generation prompt describing exact likeness
 * preservation from the primary reference photo, garments, layering order, fit, and setting.
 */
export function buildGeminiTryOnPrompt({
  items,
  profile,
  situation,
  weather,
  customPrompt,
  stylePreview,
  separatePersonImage = false,
}: {
  items: WardrobeItem[];
  profile: ProfileData;
  situation: string;
  weather: WeatherOption;
  customPrompt: string;
  stylePreview: StylingPreview | null;
  separatePersonImage?: boolean;
}): string {
  const ordered = [...items].sort(
    (a, b) => PROMPT_LAYER_ORDER.indexOf(a.category) - PROMPT_LAYER_ORDER.indexOf(b.category)
  );

  const garmentLines = ordered.map((item, idx) => {
    const details: string[] = [];
    if (item.color_note?.trim()) details.push(item.color_note.trim());
    else details.push(item.color_family);
    if (item.tag_size?.trim()) details.push(`size ${item.tag_size.trim()}`);
    if (item.materials.length > 0) {
      details.push(
        item.materials
          .slice(0, 2)
          .map((m) => `${m.pct}% ${m.fiber}`)
          .join('/')
      );
    }
    return `${idx + 1}. ${CATEGORY_LABELS[item.category]}: ${formatItemLabel(item)}${
      details.length > 0 ? ` (${details.join(', ')})` : ''
    }`;
  });

  const fitHints: string[] = [];
  if (profile.body.height_in) fitHints.push(`${profile.body.height_in} in tall`);
  if (profile.body.weight_lbs) fitHints.push(`${profile.body.weight_lbs} lbs`);
  if (stylePreview?.proportion_note) {
    fitHints.push(stylePreview.proportion_note);
  }

  const layeringLine =
    stylePreview && stylePreview.layering_steps.length > 0
      ? `Layering: ${stylePreview.layering_steps.join(' ')}`
      : `Layer inside-out in the numbered order shown (1 through ${ordered.length}).`;

  const settingText = `${SETTING_DESCRIPTIONS[situation] ?? SETTING_DESCRIPTIONS.casual}, ${
    WEATHER_DESCRIPTIONS[weather] ?? WEATHER_DESCRIPTIONS.mild
  }`;
  const noteSuffix = customPrompt.trim() ? ` Styling note: ${customPrompt.trim()}.` : '';

  const introLine = separatePersonImage
    ? 'Generate a photorealistic full-body portrait of the EXACT person in the first attached image (the personal reference photo), dressed exclusively in the garments shown in the second attached image (the numbered garments reference sheet).'
    : 'Generate a photorealistic full-body portrait of the EXACT person shown in the large left panel (labeled "PRIMARY SUBJECT · PERSON"), dressed exclusively in the garments shown in the numbered panels on the right.';

  const likenessLine =
    'STRICT LIKENESS PRESERVATION: Copy the exact identity from the primary personal reference photo without altering or regenerating them. Preserve their exact facial features and structure (eyes, eyebrows, nose, mouth, jawline, ears), apparent age, skin tone and complexion, hairstyle, hairline, hair texture/color, facial hair (if any), neck/shoulder width, torso-to-leg ratio, natural build, and body proportions. Do not beautify, slim, muscularize, smooth, or substitute a different person—ONLY swap in the specified clothing.';

  return [
    introLine,
    likenessLine,
    `Selected garments:\n${garmentLines.join('\n')}`,
    layeringLine,
    fitHints.length > 0 ? `Fit & build: ${fitHints.join('; ')}.` : '',
    `Setting & lighting: ${settingText}.${noteSuffix}`,
    'Keep garment colors, textures, collars, cuffs, drape, and shoe details faithful to the garment references. Natural candid posture, editorial photography, no text overlays, labels, or split panels.',
  ]
    .filter(Boolean)
    .join('\n\n');
}
