export interface ProcessedPhoto {
  /** Compressed base64 (without data: prefix) reused for Gemini vision tagging */
  extractionBase64: string;
  extractionMimeType: 'image/webp' | 'image/jpeg';
  /** Compressed WebP (~800px max width, 68% quality) data URL for storage & display */
  compressedDataUrl: string;
  compressedBytes: number;
  width: number;
  height: number;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the selected photo.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode the captured image.'));
    img.src = src;
  });
}

/**
 * Decodes an image file respecting EXIF Orientation metadata so portrait
 * camera shots stay upright. Prefers `createImageBitmap(..., { imageOrientation: 'from-image' })`
 * to avoid buffering giant base64 strings on mobile devices, with an HTMLImageElement fallback.
 */
async function decodeOrientedImage(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall back to HTMLImageElement if imageOrientation option or codec fails in createImageBitmap
    }
  }

  let objectUrl: string | null = null;
  try {
    objectUrl = URL.createObjectURL(file);
    const img = await loadImage(objectUrl);
    const urlToRevoke = objectUrl;
    objectUrl = null;
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      cleanup: () => URL.revokeObjectURL(urlToRevoke),
    };
  } catch {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }
    const rawDataUrl = await readFileAsDataUrl(file);
    const img = await loadImage(rawDataUrl);
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      cleanup: () => {},
    };
  }
}

/**
 * Resizes an image via HTML <canvas> keeping aspect ratio intact.
 * Drawing onto a fresh canvas also strips raw EXIF orientation tags after normalizing pixels upright.
 */
function renderScaledDataUrl(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  maxWidth: number,
  mimeType: string,
  quality: number
): { dataUrl: string; width: number; height: number } {
  const maxDimension = Math.max(sourceWidth, sourceHeight);
  const scale = maxDimension > maxWidth ? maxWidth / maxDimension : 1;
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is unavailable.');

  ctx.fillStyle = '#F3F0EA';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);

  const dataUrl = canvas.toDataURL(mimeType, quality);
  return { dataUrl, width, height };
}

function estimateDataUrlBytes(dataUrl: string): number {
  const base64 = dataUrl.split(',')[1] ?? '';
  return Math.round((base64.length * 3) / 4);
}

/**
 * Checks whether a picked/captured File looks like a supported image,
 * tolerating empty MIME types sometimes emitted by mobile camera intents.
 */
export function isLikelyImageFile(file: File): boolean {
  if (file.type) {
    return file.type.startsWith('image/');
  }
  return /\.(jpe?g|png|webp|gif|heic|heif|avif|bmp)$/i.test(file.name);
}

/**
 * Processes a raw camera/file photo in a single pass:
 * Normalizes EXIF orientation, compresses to ~800px WebP @ 68% quality (~40–80 KB),
 * and reuses it for both Drive/local storage and Gemini tagging. Falls back to
 * 800px JPEG @ 72% only on older browsers without canvas WebP encoding.
 */
export async function processCapturedPhoto(file: File): Promise<ProcessedPhoto> {
  const decoded = await decodeOrientedImage(file);

  try {
    let compressed = renderScaledDataUrl(
      decoded.source,
      decoded.width,
      decoded.height,
      800,
      'image/webp',
      0.68
    );
    let mimeType: 'image/webp' | 'image/jpeg' = 'image/webp';
    if (!compressed.dataUrl.startsWith('data:image/webp')) {
      compressed = renderScaledDataUrl(
        decoded.source,
        decoded.width,
        decoded.height,
        800,
        'image/jpeg',
        0.72
      );
      mimeType = 'image/jpeg';
    }

    const extractionBase64 = compressed.dataUrl.replace(
      /^data:image\/[a-zA-Z0-9+.-]+;base64,/,
      ''
    );

    return {
      extractionBase64,
      extractionMimeType: mimeType,
      compressedDataUrl: compressed.dataUrl,
      compressedBytes: estimateDataUrlBytes(compressed.dataUrl),
      width: compressed.width,
      height: compressed.height,
    };
  } finally {
    decoded.cleanup();
  }
}

export async function processImageDataUrl(dataUrl: string): Promise<ProcessedPhoto> {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  const mime = blob.type && blob.type.startsWith('image/') ? blob.type : 'image/jpeg';
  const ext = mime.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'jpg';
  const file = new File([blob], `product-lookup.${ext}`, { type: mime });
  return processCapturedPhoto(file);
}

export function formatKilobytes(bytes: number): string {
  const kb = Math.max(1, Math.round(bytes / 1024));
  return `${kb} KB`;
}
