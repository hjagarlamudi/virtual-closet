/// <reference lib="webworker" />

import { installImglyModelCache } from '../lib/modelCache';

export type BgRemovalDevice = 'cpu' | 'gpu';

export interface BgWorkerRequest {
  id: number;
  width: number;
  height: number;
  rgbaBuffer: ArrayBuffer;
  device: BgRemovalDevice;
}

export type BgWorkerMessage =
  | { type: 'progress'; id: number; label: string }
  | {
      type: 'result';
      id: number;
      width: number;
      height: number;
      rgbaBuffer: ArrayBuffer;
      deviceUsed: BgRemovalDevice;
    }
  | { type: 'error'; id: number; error: string; deviceAttempted: BgRemovalDevice };

const ctx: DedicatedWorkerGlobalScope = self as unknown as DedicatedWorkerGlobalScope;

// Enable persistent single-store Cache API for staticimgly.com model/WASM assets
installImglyModelCache();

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

let cachedModulePromise: Promise<typeof import('@imgly/background-removal')> | null = null;
function loadImgly() {
  if (!cachedModulePromise) {
    cachedModulePromise = import('@imgly/background-removal');
  }
  return cachedModulePromise;
}

async function handleRequest(req: BgWorkerRequest): Promise<void> {
  const { id, width, height, rgbaBuffer, device } = req;
  try {
    ctx.postMessage({
      type: 'progress',
      id,
      label: 'Preparing background model...',
    } satisfies BgWorkerMessage);

    const { removeBackground } = await loadImgly();

    // Pass raw RGBA directly so the worker skips createImageBitmap / OffscreenCanvas decoding
    const inputBlob = new Blob([rgbaBuffer], {
      type: `image/x-rgba8;width=${width};height=${height}`,
    });

    const cutoutBlob = await removeBackground(inputBlob, {
      model: 'isnet_quint8',
      device,
      // proxyToWorker is intentionally false inside our dedicated worker
      proxyToWorker: false,
      // Keep output raw RGBA so we skip PNG encoding and transfer zero-copy back to main thread
      output: { format: 'image/x-rgba8', quality: 1 },
      progress: (key: string, current: number, total: number) => {
        ctx.postMessage({
          type: 'progress',
          id,
          label: formatProgressLabel(key, current, total),
        } satisfies BgWorkerMessage);
      },
    });

    const outDims = parseRgbaDimensions(cutoutBlob.type, width, height);
    const outBuffer = await cutoutBlob.arrayBuffer();

    if (outBuffer.byteLength !== outDims.width * outDims.height * 4) {
      throw new Error('Background removal returned an unexpected image buffer size.');
    }

    ctx.postMessage(
      {
        type: 'result',
        id,
        width: outDims.width,
        height: outDims.height,
        rgbaBuffer: outBuffer,
        deviceUsed: device,
      } satisfies BgWorkerMessage,
      [outBuffer]
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Background removal failed in worker.';
    ctx.postMessage({
      type: 'error',
      id,
      error: message,
      deviceAttempted: device,
    } satisfies BgWorkerMessage);
  }
}

// Serialize work so overlapping clicks never double-allocate WASM memory on mobile
let queue: Promise<void> = Promise.resolve();

ctx.onmessage = (event: MessageEvent<BgWorkerRequest>) => {
  const req = event.data;
  queue = queue.then(() => handleRequest(req)).catch(() => {
    // Individual request errors are already posted back above
  });
};
