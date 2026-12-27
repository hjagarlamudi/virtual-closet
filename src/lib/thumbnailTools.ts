import type { ColorFamily } from '../types/closet';
import { installImglyModelCache } from './modelCache';
import type {
  BgRemovalDevice,
  BgWorkerMessage,
  BgWorkerRequest,
} from '../workers/bgRemoval.worker';

export type BgFillColor = '#FFFFFF' | '#F7F5F0';

export interface RecolorOptions {
  tintColor: string | null;
  tintFamily: ColorFamily | null;
  tintStrength: number; // 0 to 1
  brightness: number; // 50 to 180 (100 = normal)
  contrast: number; // 50 to 180 (100 = normal)
}

export const DEFAULT_RECOLOR_OPTIONS: RecolorOptions = {
  tintColor: null,
  tintFamily: null,
  tintStrength: 0.55,
  brightness: 100,
  contrast: 100,
};

export interface CompressedThumbnail {
  dataUrl: string;
  bytes: number;
  width: number;
  height: number;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image for editing.'));
    img.src = src;
  });
}

function estimateBytes(dataUrl: string): number {
  const base64 = dataUrl.split(',')[1] ?? '';
  return Math.round((base64.length * 3) / 4);
}

function scaleToMaxDimension(
  width: number,
  height: number,
  maxDimension: number
): { width: number; height: number; scale: number } {
  const longest = Math.max(width, height);
  const scale = longest > maxDimension ? maxDimension / longest : 1;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    scale,
  };
}

function encodeWebp800(canvas: HTMLCanvasElement, quality = 0.72): CompressedThumbnail {
  let targetCanvas = canvas;
  const maxDim = 800;
  if (Math.max(canvas.width, canvas.height) > maxDim) {
    const dims = scaleToMaxDimension(canvas.width, canvas.height, maxDim);
    const scaled = document.createElement('canvas');
    scaled.width = dims.width;
    scaled.height = dims.height;
    const sctx = scaled.getContext('2d');
    if (sctx) {
      sctx.drawImage(canvas, 0, 0, scaled.width, scaled.height);
      targetCanvas = scaled;
    }
  }

  let dataUrl = targetCanvas.toDataURL('image/webp', quality);
  if (!dataUrl.startsWith('data:image/webp')) {
    dataUrl = targetCanvas.toDataURL('image/jpeg', 0.78);
  }
  return {
    dataUrl,
    bytes: estimateBytes(dataUrl),
    width: targetCanvas.width,
    height: targetCanvas.height,
  };
}

function formatProgressLabel(key: string, current: number, total: number): string {
  const pct = total > 0 ? Math.min(100, Math.round((current / total) * 100)) : null;
  const k = key.toLowerCase();
  if (k.includes('fetch') || k.includes('download')) {
    return pct !== null
      ? `Downloading background model... ${pct}%`
      : 'Downloading background model...';
  }
  return pct !== null ? `Removing background... ${pct}%` : 'Removing background...';
}

function parseRgbaDimensions(
  mimeType: string,
  fallbackWidth: number,
  fallbackHeight: number
): { width: number; height: number } {
  const widthMatch = /width=(\d+)/i.exec(mimeType);
  const heightMatch = /height=(\d+)/i.exec(mimeType);
  const width = widthMatch ? Number.parseInt(widthMatch[1], 10) : fallbackWidth;
  const height = heightMatch ? Number.parseInt(heightMatch[1], 10) : fallbackHeight;
  return {
    width: Number.isFinite(width) && width > 0 ? width : fallbackWidth,
    height: Number.isFinite(height) && height > 0 ? height : fallbackHeight,
  };
}

// ---------------------------------------------------------------------------
// Dedicated worker lifecycle + desktop WebGPU detection with clean CPU fallback
// ---------------------------------------------------------------------------

interface BgRunResult {
  width: number;
  height: number;
  rgbaBuffer: ArrayBuffer;
}

const MAX_BG_REMOVAL_DIM = 800;

let bgWorker: Worker | null = null;
let workerUnavailable = false;
let gpuFailedThisSession = false;
let webGpuCheckPromise: Promise<boolean> | null = null;
let nextRequestId = 1;
let bgJobQueue: Promise<unknown> = Promise.resolve();

function isSafariOrMobileBrowser(): boolean {
  if (typeof navigator === 'undefined') return true;
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  const maxTouchPoints = navigator.maxTouchPoints || 0;

  const isMobileOrTablet =
    /android|iphone|ipad|ipod|blackberry|iemobile|opera mini|mobile/i.test(ua) ||
    (platform === 'MacIntel' && maxTouchPoints > 1);
  if (isMobileOrTablet) return true;

  // Desktop Safari / non-Chromium WebKit: prefer CPU WASM to avoid WebGPU shader/VRAM crashes
  const isSafariEngine =
    /safari/i.test(ua) && !/chrome|chromium|crios|edg|opr|brave|firefox|fxios/i.test(ua);
  return isSafariEngine;
}

function shouldTryWebGpu(): Promise<boolean> {
  if (gpuFailedThisSession || isSafariOrMobileBrowser()) {
    return Promise.resolve(false);
  }
  if (!webGpuCheckPromise) {
    webGpuCheckPromise = (async () => {
      try {
        const nav = navigator as Navigator & {
          gpu?: { requestAdapter: () => Promise<unknown> };
        };
        if (!nav.gpu || typeof nav.gpu.requestAdapter !== 'function') {
          return false;
        }
        const adapter = await nav.gpu.requestAdapter();
        return adapter !== null;
      } catch {
        return false;
      }
    })();
  }
  return webGpuCheckPromise;
}

function getOrCreateBgWorker(): Worker | null {
  if (workerUnavailable || typeof Worker === 'undefined') {
    return null;
  }
  if (!bgWorker) {
    try {
      bgWorker = new Worker(
        new URL('../workers/bgRemoval.worker.ts', import.meta.url),
        { type: 'module' }
      );
    } catch {
      workerUnavailable = true;
      return null;
    }
  }
  return bgWorker;
}

function terminateBgWorker(): void {
  if (bgWorker) {
    bgWorker.terminate();
    bgWorker = null;
  }
}

function runWorkerOnce(
  worker: Worker,
  rgbaBuffer: ArrayBuffer,
  width: number,
  height: number,
  device: BgRemovalDevice,
  onProgress?: (label: string) => void
): Promise<BgRunResult> {
  const id = nextRequestId++;

  return new Promise<BgRunResult>((resolve, reject) => {
    const cleanup = () => {
      worker.removeEventListener('message', handleMessage);
      worker.removeEventListener('error', handleError);
      worker.removeEventListener('messageerror', handleMessageError);
    };

    const handleMessage = (event: MessageEvent<BgWorkerMessage>) => {
      const msg = event.data;
      if (!msg || msg.id !== id) return;
      if (msg.type === 'progress') {
        onProgress?.(msg.label);
      } else if (msg.type === 'result') {
        cleanup();
        resolve({
          width: msg.width,
          height: msg.height,
          rgbaBuffer: msg.rgbaBuffer,
        });
      } else if (msg.type === 'error') {
        cleanup();
        reject(new Error(msg.error || 'Background removal failed in worker.'));
      }
    };

    const handleError = (event: ErrorEvent) => {
      cleanup();
      reject(new Error(event.message || 'Background removal worker crashed.'));
    };

    const handleMessageError = () => {
      cleanup();
      reject(new Error('Could not transfer image data to background worker.'));
    };

    worker.addEventListener('message', handleMessage);
    worker.addEventListener('error', handleError);
    worker.addEventListener('messageerror', handleMessageError);

    const payload: BgWorkerRequest = {
      id,
      width,
      height,
      rgbaBuffer,
      device,
    };
    worker.postMessage(payload, [rgbaBuffer]);
  });
}

async function runOnMainThread(
  rgbaBuffer: ArrayBuffer,
  width: number,
  height: number,
  device: BgRemovalDevice,
  onProgress?: (label: string) => void
): Promise<BgRunResult> {
  installImglyModelCache();
  const { removeBackground } = await import('@imgly/background-removal');

  const inputBlob = new Blob([rgbaBuffer], {
    type: `image/x-rgba8;width=${width};height=${height}`,
  });

  const cutoutBlob = await removeBackground(inputBlob, {
    model: 'isnet_quint8',
    device,
    proxyToWorker: false,
    output: { format: 'image/x-rgba8', quality: 1 },
    progress: (key: string, current: number, total: number) => {
      onProgress?.(formatProgressLabel(key, current, total));
    },
  });

  const outDims = parseRgbaDimensions(cutoutBlob.type, width, height);
  const outBuffer = await cutoutBlob.arrayBuffer();
  if (outBuffer.byteLength !== outDims.width * outDims.height * 4) {
    throw new Error('Background removal returned an unexpected image buffer size.');
  }
  return {
    width: outDims.width,
    height: outDims.height,
    rgbaBuffer: outBuffer,
  };
}

function readCanvasRgbaBuffer(canvas: HTMLCanvasElement): ArrayBuffer {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D context is unavailable.');
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return imgData.data.buffer.slice(0);
}

async function executeBackgroundRemoval(
  sourceDataUrl: string,
  backgroundHex: BgFillColor,
  onProgress?: (label: string) => void
): Promise<CompressedThumbnail> {
  onProgress?.('Preparing image...');
  const sourceImg = await loadImage(sourceDataUrl);
  const dims = scaleToMaxDimension(
    sourceImg.naturalWidth,
    sourceImg.naturalHeight,
    MAX_BG_REMOVAL_DIM
  );

  // Pre-resize by longest edge <= 800px so tall portraits and legacy high-res Drive
  // images never spike mobile WASM memory.
  const inputCanvas = document.createElement('canvas');
  inputCanvas.width = dims.width;
  inputCanvas.height = dims.height;
  const inCtx = inputCanvas.getContext('2d', { willReadFrequently: true });
  if (!inCtx) throw new Error('Canvas 2D context is unavailable.');
  inCtx.drawImage(sourceImg, 0, 0, dims.width, dims.height);

  const tryGpu = await shouldTryWebGpu();
  const initialDevice: BgRemovalDevice = tryGpu ? 'gpu' : 'cpu';

  let result: BgRunResult | null = null;
  const worker = getOrCreateBgWorker();

  if (worker) {
    try {
      result = await runWorkerOnce(
        worker,
        readCanvasRgbaBuffer(inputCanvas),
        dims.width,
        dims.height,
        initialDevice,
        onProgress
      );
    } catch (workerErr) {
      terminateBgWorker();

      if (initialDevice === 'gpu') {
        // Desktop WebGPU failed: latch CPU mode and respawn a clean WASM worker so the
        // latched onnxruntime-web/webgpu singleton and any leaked VRAM are released.
        gpuFailedThisSession = true;
        onProgress?.('Switching to compatibility mode...');
        const cpuWorker = getOrCreateBgWorker();
        if (cpuWorker) {
          try {
            result = await runWorkerOnce(
              cpuWorker,
              readCanvasRgbaBuffer(inputCanvas),
              dims.width,
              dims.height,
              'cpu',
              onProgress
            );
          } catch {
            terminateBgWorker();
            result = await runOnMainThread(
              readCanvasRgbaBuffer(inputCanvas),
              dims.width,
              dims.height,
              'cpu',
              onProgress
            );
          }
        } else {
          result = await runOnMainThread(
            readCanvasRgbaBuffer(inputCanvas),
            dims.width,
            dims.height,
            'cpu',
            onProgress
          );
        }
      } else {
        // CPU worker failed (e.g., restricted worker/CSP environment): fall back to main thread
        workerUnavailable = true;
        try {
          result = await runOnMainThread(
            readCanvasRgbaBuffer(inputCanvas),
            dims.width,
            dims.height,
            'cpu',
            onProgress
          );
        } catch {
          throw workerErr;
        }
      }
    }
  } else {
    try {
      result = await runOnMainThread(
        readCanvasRgbaBuffer(inputCanvas),
        dims.width,
        dims.height,
        initialDevice,
        onProgress
      );
    } catch (mainErr) {
      if (initialDevice === 'gpu') {
        gpuFailedThisSession = true;
        onProgress?.('Switching to compatibility mode...');
        result = await runOnMainThread(
          readCanvasRgbaBuffer(inputCanvas),
          dims.width,
          dims.height,
          'cpu',
          onProgress
        );
      } else {
        throw mainErr;
      }
    }
  }

  onProgress?.('Compositing onto clean background...');

  // Alpha-composite raw RGBA cutout onto solid #FFFFFF or #F7F5F0 via temp canvas
  // (using drawImage rather than putImageData so translucent garment edges blend cleanly).
  const cutoutCanvas = document.createElement('canvas');
  cutoutCanvas.width = result.width;
  cutoutCanvas.height = result.height;
  const cutoutCtx = cutoutCanvas.getContext('2d');
  if (!cutoutCtx) throw new Error('Canvas 2D context is unavailable.');
  const cutoutImageData = new ImageData(
    new Uint8ClampedArray(result.rgbaBuffer),
    result.width,
    result.height
  );
  cutoutCtx.putImageData(cutoutImageData, 0, 0);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = result.width;
  outCanvas.height = result.height;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) throw new Error('Canvas 2D context is unavailable.');
  outCtx.fillStyle = backgroundHex;
  outCtx.fillRect(0, 0, result.width, result.height);
  outCtx.drawImage(cutoutCanvas, 0, 0, result.width, result.height);

  return encodeWebp800(outCanvas, 0.72);
}

/**
 * Runs @imgly/background-removal locally using isnet_quint8 inside a dedicated
 * ES module Web Worker (with automatic CPU WASM failover on desktop WebGPU errors,
 * Safari/mobile CPU safety, persistent Cache API storage, longest-edge 800px resize,
 * and zero-copy raw RGBA handoff), then composites onto #FFFFFF or #F7F5F0 WebP.
 */
export function removePhotoBackground(
  sourceDataUrl: string,
  backgroundHex: BgFillColor,
  onProgress?: (label: string) => void
): Promise<CompressedThumbnail> {
  const run = () => executeBackgroundRemoval(sourceDataUrl, backgroundHex, onProgress);
  const queued = bgJobQueue.then(run, run);
  bgJobQueue = queued.catch(() => {
    // Keep queue alive after a rejected job
  });
  return queued;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = Number.parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

/**
 * Checks whether a pixel is close to a flat solid white or warm cream background
 * so recolor / invert adjustments preserve clean studio backgrounds.
 */
function isCleanBackgroundPixel(r: number, g: number, b: number, a: number): boolean {
  if (a < 20) return true;
  const isPureWhite = r >= 244 && g >= 244 && b >= 244;
  const isWarmCream =
    Math.abs(r - 247) <= 10 && Math.abs(g - 245) <= 10 && Math.abs(b - 240) <= 10;
  return isPureWhite || isWarmCream;
}

export function hasRecolorChanges(options: RecolorOptions): boolean {
  return (
    Boolean(options.tintColor && options.tintStrength > 0) ||
    options.brightness !== 100 ||
    options.contrast !== 100
  );
}

/**
 * Draws the source image onto the provided canvas with client-side
 * brightness, contrast, invert (black <-> white), and luminance-preserving tinting.
 */
export function renderRecoloredToCanvas(
  img: HTMLImageElement,
  canvas: HTMLCanvasElement,
  options: RecolorOptions,
  maxWidth = 800
): void {
  const scale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));

  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  if (!hasRecolorChanges(options)) return;

  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;

  const brightFactor = options.brightness / 100;
  const contrastFactor = options.contrast / 100;
  const tintStrength = options.tintColor ? Math.max(0, Math.min(1, options.tintStrength)) : 0;
  const [tr, tg, tb] = options.tintColor ? hexToRgb(options.tintColor) : [0, 0, 0];

  for (let i = 0; i < data.length; i += 4) {
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];
    const a = data[i + 3];

    if (isCleanBackgroundPixel(r, g, b, a)) continue;

    if (tintStrength > 0) {
      // Preserve fabric folds & highlights via normalized luminance mapping
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const shade = 0.28 + lum * 0.92;
      const targetR = tr * shade;
      const targetG = tg * shade;
      const targetB = tb * shade;
      r = r * (1 - tintStrength) + targetR * tintStrength;
      g = g * (1 - tintStrength) + targetG * tintStrength;
      b = b * (1 - tintStrength) + targetB * tintStrength;
    }

    // Apply brightness and contrast
    r = ((r / 255 - 0.5) * contrastFactor + 0.5) * 255 * brightFactor;
    g = ((g / 255 - 0.5) * contrastFactor + 0.5) * 255 * brightFactor;
    b = ((b / 255 - 0.5) * contrastFactor + 0.5) * 255 * brightFactor;

    data[i] = clampByte(r);
    data[i + 1] = clampByte(g);
    data[i + 2] = clampByte(b);
  }

  ctx.putImageData(imageData, 0, 0);
}

/**
 * Generates a compressed 800px WebP thumbnail from a source image data URL
 * with the chosen client-side recolor options applied.
 */
export async function exportRecoloredThumbnail(
  sourceDataUrl: string,
  options: RecolorOptions
): Promise<CompressedThumbnail> {
  const img = await loadImage(sourceDataUrl);
  const canvas = document.createElement('canvas');
  renderRecoloredToCanvas(img, canvas, options, 800);
  return encodeWebp800(canvas, 0.72);
}

/**
 * Generates a small live preview data URL without full 800px encode overhead.
 */
export async function renderRecolorPreviewUrl(
  sourceDataUrl: string,
  options: RecolorOptions
): Promise<string> {
  const img = await loadImage(sourceDataUrl);
  const canvas = document.createElement('canvas');
  renderRecoloredToCanvas(img, canvas, options, 400);
  return canvas.toDataURL('image/webp', 0.75);
}
