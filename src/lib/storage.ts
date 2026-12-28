import {
  DEFAULT_STYLE_PROFILE,
  normalizeSavedOutfits,
  normalizeStyleProfile,
  normalizeSubType,
  normalizeTrips,
  type ProfileData,
  type WardrobeData,
} from '../types/closet';

const PROFILE_CACHE_PREFIX = 'vc_cache_profile_';
const WARDROBE_CACHE_PREFIX = 'vc_cache_wardrobe_';

const IDB_NAME = 'harshas_virtual_closet_images';
const IDB_VERSION = 1;
const IDB_STORE = 'images';

export function createEmptyProfile(): ProfileData {
  return {
    schema_version: '1.0',
    updated_at: new Date().toISOString(),
    units: {
      length: 'in',
      weight: 'lbs',
    },
    body: {
      height_in: null,
      weight_lbs: null,
      chest_in: null,
      shoulders_in: null,
      natural_waist_in: null,
      pant_waist_in: null,
      hip_in: null,
      inseam_in: null,
    },
    sizing_targets: {
      top_size: 'M',
      bottom_waist: null,
      bottom_inseam: null,
      shoe_size: null,
    },
    style_profile: { ...DEFAULT_STYLE_PROFILE },
    savedOutfits: [],
    trips: [],
    reference_images: {
      front_file_id: null,
      side_file_id: null,
    },
    wishlist: [],
    dismissed_recommendations: [],
  };
}

export function createEmptyWardrobe(): WardrobeData {
  return {
    schema_version: '1.0',
    updated_at: new Date().toISOString(),
    items: [],
  };
}

let sharedImageDbPromise: Promise<IDBDatabase> | null = null;

function getImageDB(): Promise<IDBDatabase> {
  if (sharedImageDbPromise) return sharedImageDbPromise;

  sharedImageDbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      sharedImageDbPromise = null;
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => {
        sharedImageDbPromise = null;
      };
      db.onversionchange = () => {
        db.close();
        sharedImageDbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      sharedImageDbPromise = null;
      reject(req.error ?? new Error('Failed to open image cache'));
    };
  });

  return sharedImageDbPromise;
}

const memoryImageCache = new Map<string, string>();

export interface CachedImageMeta {
  fileId: string;
  modifiedTime?: string;
  md5Checksum?: string;
  version: number;
  cachedAt: number;
}

const IMAGE_META_STORAGE_KEY = 'vc_cached_image_meta_v1';

function readAllImageMeta(): Record<string, CachedImageMeta> {
  try {
    const raw = localStorage.getItem(IMAGE_META_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, CachedImageMeta>) : {};
  } catch {
    return {};
  }
}

function writeAllImageMeta(data: Record<string, CachedImageMeta>): void {
  try {
    localStorage.setItem(IMAGE_META_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota errors
  }
}

export function getImageMeta(fileId: string): CachedImageMeta | null {
  const map = readAllImageMeta();
  return map[fileId] ?? null;
}

export function getAllImageMeta(): Record<string, CachedImageMeta> {
  return readAllImageMeta();
}

export function getImageVersions(): Record<string, number> {
  const map = readAllImageMeta();
  const out: Record<string, number> = {};
  for (const [id, meta] of Object.entries(map)) {
    out[id] = meta.version;
  }
  return out;
}

export function recordImageCached(
  fileId: string,
  driveMeta?: { modifiedTime?: string; md5Checksum?: string }
): CachedImageMeta {
  const map = readAllImageMeta();
  const prev = map[fileId];
  const next: CachedImageMeta = {
    fileId,
    modifiedTime: driveMeta?.modifiedTime ?? prev?.modifiedTime,
    md5Checksum: driveMeta?.md5Checksum ?? prev?.md5Checksum,
    version: (prev?.version ?? 0) + 1,
    cachedAt: Date.now(),
  };
  map[fileId] = next;
  writeAllImageMeta(map);
  return next;
}

export function recordImageCachedBatch(
  entries: Array<{ fileId: string; modifiedTime?: string; md5Checksum?: string }>
): Record<string, number> {
  const updatedVersions: Record<string, number> = {};
  if (entries.length === 0) return updatedVersions;
  const map = readAllImageMeta();
  const now = Date.now();
  for (const { fileId, modifiedTime, md5Checksum } of entries) {
    const prev = map[fileId];
    const nextVersion = (prev?.version ?? 0) + 1;
    map[fileId] = {
      fileId,
      modifiedTime: modifiedTime ?? prev?.modifiedTime,
      md5Checksum: md5Checksum ?? prev?.md5Checksum,
      version: nextVersion,
      cachedAt: now,
    };
    updatedVersions[fileId] = nextVersion;
  }
  writeAllImageMeta(map);
  return updatedVersions;
}

/**
 * Cache-busts HTTP/HTTPS image URLs by appending ?v=<version> (or &v=<version>).
 * Leaves base64 data: and blob: URLs untouched (query parameters invalidate base64/blob URLs).
 */
export function cacheBustUrl(
  url: string | null | undefined,
  version?: string | number
): string | null {
  if (!url) return null;
  if (url.startsWith('data:') || url.startsWith('blob:')) return url;
  const v = version ?? Date.now();
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}v=${encodeURIComponent(String(v))}`;
}

export async function clearCachedImages(fileIds?: string[]): Promise<void> {
  const metaMap = readAllImageMeta();
  if (fileIds && fileIds.length > 0) {
    for (const id of fileIds) {
      memoryImageCache.delete(id);
      delete metaMap[id];
    }
  } else {
    memoryImageCache.clear();
    for (const k of Object.keys(metaMap)) {
      delete metaMap[k];
    }
  }
  writeAllImageMeta(metaMap);

  try {
    const db = await getImageDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      if (fileIds && fileIds.length > 0) {
        for (const id of fileIds) {
          store.delete(id);
        }
      } else {
        store.clear();
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore storage deletion errors
  }
}

export async function saveImageBlob(
  fileId: string,
  dataUrl: string,
  driveMeta?: { modifiedTime?: string; md5Checksum?: string }
): Promise<number> {
  memoryImageCache.set(fileId, dataUrl);
  const meta = recordImageCached(fileId, driveMeta);
  try {
    const db = await getImageDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(dataUrl, fileId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Keep image cached in memory for the current session if IndexedDB is blocked
  }
  return meta.version;
}

export async function saveImageBlobsBatch(
  entries: Array<[string, string]>,
  driveMetaMap?: Map<string, { modifiedTime?: string; md5Checksum?: string }>
): Promise<Record<string, number>> {
  if (entries.length === 0) return {};
  const metaEntries: Array<{ fileId: string; modifiedTime?: string; md5Checksum?: string }> = [];
  for (const [fileId, dataUrl] of entries) {
    memoryImageCache.set(fileId, dataUrl);
    const meta = driveMetaMap?.get(fileId);
    metaEntries.push({
      fileId,
      modifiedTime: meta?.modifiedTime,
      md5Checksum: meta?.md5Checksum,
    });
  }
  const updatedVersions = recordImageCachedBatch(metaEntries);
  try {
    const db = await getImageDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      for (const [fileId, dataUrl] of entries) {
        store.put(dataUrl, fileId);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Keep downloaded images cached in memory for the current session if IndexedDB is blocked
  }
  return updatedVersions;
}

export async function deleteImageBlob(fileId: string | null): Promise<void> {
  if (!fileId) return;
  memoryImageCache.delete(fileId);
  const map = readAllImageMeta();
  if (map[fileId]) {
    delete map[fileId];
    writeAllImageMeta(map);
  }
  try {
    const db = await getImageDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(fileId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore storage deletion failure
  }
}

export async function loadCachedImagesByIds(fileIds: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  if (fileIds.length === 0) return out;

  const missing: string[] = [];
  for (const id of fileIds) {
    const mem = memoryImageCache.get(id);
    if (mem) out[id] = mem;
    else missing.push(id);
  }
  if (missing.length === 0) return out;

  try {
    const db = await getImageDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      for (const id of missing) {
        const req = store.get(id);
        req.onsuccess = () => {
          if (typeof req.result === 'string') {
            out[id] = req.result;
            memoryImageCache.set(id, req.result);
          }
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Return any in-memory matches only
  }

  return out;
}

export function loadCachedProfile(uid: string): ProfileData | null {
  try {
    const raw = localStorage.getItem(`${PROFILE_CACHE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ProfileData;
    if (!parsed || parsed.schema_version !== '1.0') return null;
    const empty = createEmptyProfile();
    const rawObj = parsed && typeof parsed === 'object' ? (parsed as unknown as Record<string, unknown>) : {};
    const styleRaw = parsed.style_profile ?? rawObj.styleProfile;
    const savedOutfitsRaw = parsed.savedOutfits ?? rawObj.saved_outfits;
    return {
      ...empty,
      ...parsed,
      units: { length: 'in', weight: 'lbs' },
      body: { ...empty.body, ...(parsed.body ?? {}) },
      sizing_targets: { ...empty.sizing_targets, ...(parsed.sizing_targets ?? {}) },
      style_profile: normalizeStyleProfile(styleRaw),
      savedOutfits: normalizeSavedOutfits(savedOutfitsRaw),
      trips: normalizeTrips(parsed.trips),
      reference_images: {
        front_file_id: parsed.reference_images?.front_file_id ?? null,
        side_file_id: parsed.reference_images?.side_file_id ?? null,
      },
      wishlist: Array.isArray(parsed.wishlist)
        ? parsed.wishlist.map((w) => ({ ...w, sub_type: normalizeSubType(w.sub_type ?? '') }))
        : [],
      dismissed_recommendations: Array.isArray(parsed.dismissed_recommendations)
        ? parsed.dismissed_recommendations
        : [],
    };
  } catch {
    return null;
  }
}

export function saveCachedProfile(uid: string, profile: ProfileData): ProfileData {
  const next: ProfileData = {
    ...profile,
    schema_version: '1.0',
    updated_at: new Date().toISOString(),
    style_profile: normalizeStyleProfile(profile.style_profile),
    savedOutfits: normalizeSavedOutfits(profile.savedOutfits),
    trips: normalizeTrips(profile.trips),
  };
  try {
    localStorage.setItem(`${PROFILE_CACHE_PREFIX}${uid}`, JSON.stringify(next));
  } catch {
    // Storage quota exceeded — keep app running with in-memory state
  }
  return next;
}

function parseLegacyItemId(rawId: unknown): number | null {
  if (typeof rawId === 'number' && Number.isInteger(rawId) && rawId > 0) {
    return rawId;
  }
  if (typeof rawId === 'string') {
    const trimmed = rawId.trim();
    if (/^\d+$/.test(trimmed)) {
      const n = Number(trimmed);
      return Number.isInteger(n) && n > 0 ? n : null;
    }
    const legacy = /^item_(\d+)$/i.exec(trimmed);
    if (legacy) {
      const n = Number(legacy[1]);
      return Number.isInteger(n) && n > 0 ? n : null;
    }
  }
  return null;
}

export function normalizeWardrobeData(raw: unknown): {
  wardrobe: WardrobeData;
  migrated: boolean;
} {
  const empty = createEmptyWardrobe();
  if (!raw || typeof raw !== 'object') return { wardrobe: empty, migrated: false };
  const obj = raw as { schema_version?: unknown; updated_at?: unknown; items?: unknown };
  if (obj.schema_version !== '1.0' || !Array.isArray(obj.items)) {
    return { wardrobe: empty, migrated: false };
  }

  let migrated = false;
  const items: WardrobeData['items'] = [];
  const rawOrderIds: Array<number | null> = [];

  for (const entry of obj.items) {
    if (!entry || typeof entry !== 'object') {
      migrated = true;
      continue;
    }
    const rawItem = entry as Record<string, unknown>;

    const parsedId = parseLegacyItemId(rawItem.item_id);
    if (typeof rawItem.item_id !== 'number' || parsedId === null) {
      migrated = true;
    }
    rawOrderIds.push(parsedId);

    const hasLegacySubType = 'sub_type' in rawItem;
    const rawSub =
      typeof rawItem.subcategory === 'string' && rawItem.subcategory.trim()
        ? rawItem.subcategory
        : typeof rawItem.sub_type === 'string'
          ? rawItem.sub_type
          : '';
    if (hasLegacySubType) migrated = true;

    if ('fit_status' in rawItem || 'fit_note' in rawItem) {
      migrated = true;
    }

    const notesStr = typeof rawItem.notes === 'string' ? rawItem.notes : '';
    if (typeof rawItem.notes !== 'string') {
      migrated = true;
    }

    const rawMeas =
      rawItem.measurements && typeof rawItem.measurements === 'object'
        ? (rawItem.measurements as Record<string, unknown>)
        : {};
    const optNum = (v: unknown): number | null => {
      if (v === null || v === undefined || v === '') return null;
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };

    const quantity =
      typeof rawItem.quantity === 'number' && Number.isFinite(rawItem.quantity) && rawItem.quantity >= 1
        ? Math.round(rawItem.quantity)
        : 1;

    const cleanItem: WardrobeData['items'][number] = {
      item_id: parsedId ?? 0,
      ...(typeof rawItem.title === 'string' && rawItem.title.trim()
        ? { title: rawItem.title.trim() }
        : {}),
      category: rawItem.category as WardrobeData['items'][number]['category'],
      subcategory: normalizeSubType(rawSub),
      brand: typeof rawItem.brand === 'string' ? rawItem.brand : '',
      color_family: rawItem.color_family as WardrobeData['items'][number]['color_family'],
      color_note: typeof rawItem.color_note === 'string' ? rawItem.color_note : '',
      tag_size: typeof rawItem.tag_size === 'string' ? rawItem.tag_size : '',
      quantity,
      materials: Array.isArray(rawItem.materials)
        ? (rawItem.materials as WardrobeData['items'][number]['materials'])
        : [],
      measurements: {
        waist_in: optNum(rawMeas.waist_in),
        inseam_in: optNum(rawMeas.inseam_in),
        rise_in: optNum(rawMeas.rise_in),
        pit_to_pit_in: optNum(rawMeas.pit_to_pit_in),
        length_in: optNum(rawMeas.length_in),
      },
      use_tags: Array.isArray(rawItem.use_tags)
        ? rawItem.use_tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean)
        : [],
      notes: notesStr,
      image_file_id: typeof rawItem.image_file_id === 'string' ? rawItem.image_file_id : null,
      ...(rawItem.unavailable === true ? { unavailable: true } : {}),
      created_at:
        typeof rawItem.created_at === 'string' ? rawItem.created_at : new Date().toISOString(),
    };
    items.push(cleanItem);
  }

  // Compact IDs sequentially (1..N) oldest-first so existing items become 1, 2, 3, ...
  const sortedIndices = items.map((_, idx) => idx).sort((a, b) => {
    const tA = Date.parse(items[a].created_at);
    const tB = Date.parse(items[b].created_at);
    if (Number.isFinite(tA) && Number.isFinite(tB) && tA !== tB) return tA - tB;
    return (rawOrderIds[a] ?? Number.MAX_SAFE_INTEGER) - (rawOrderIds[b] ?? Number.MAX_SAFE_INTEGER);
  });

  sortedIndices.forEach((itemIdx, pos) => {
    const sequentialId = pos + 1;
    if (items[itemIdx].item_id !== sequentialId) {
      migrated = true;
    }
    items[itemIdx].item_id = sequentialId;
  });

  return {
    wardrobe: {
      schema_version: '1.0',
      updated_at: typeof obj.updated_at === 'string' ? obj.updated_at : new Date().toISOString(),
      items,
    },
    migrated,
  };
}

export function loadCachedWardrobe(uid: string): WardrobeData | null {
  try {
    const raw = localStorage.getItem(`${WARDROBE_CACHE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    const { wardrobe, migrated } = normalizeWardrobeData(parsed);
    if (!parsed || typeof parsed !== 'object' || (parsed as { schema_version?: unknown }).schema_version !== '1.0') {
      return null;
    }
    if (migrated) {
      saveCachedWardrobe(uid, wardrobe);
    }
    return wardrobe;
  } catch {
    return null;
  }
}

export function saveCachedWardrobe(uid: string, wardrobe: WardrobeData): WardrobeData {
  const next: WardrobeData = {
    ...wardrobe,
    schema_version: '1.0',
    updated_at: new Date().toISOString(),
  };
  try {
    localStorage.setItem(`${WARDROBE_CACHE_PREFIX}${uid}`, JSON.stringify(next));
  } catch {
    // Ignore quota failure
  }
  return next;
}

/**
 * Generates sequential numeric item IDs starting at 1 (no leading zeros).
 */
export function generateNextItemId(existing: WardrobeData['items']): number {
  let maxNum = 0;
  for (const item of existing) {
    const n = parseLegacyItemId(item.item_id);
    if (n !== null && n > maxNum) maxNum = n;
  }
  return maxNum + 1;
}

export function generateNextItemIds(existing: WardrobeData['items'], count: number): number[] {
  let maxNum = 0;
  for (const item of existing) {
    const n = parseLegacyItemId(item.item_id);
    if (n !== null && n > maxNum) maxNum = n;
  }
  const ids: number[] = [];
  for (let i = 1; i <= count; i++) {
    ids.push(maxNum + i);
  }
  return ids;
}

export async function clearUserLocalCache(uid: string | null, imageFileIds: string[]): Promise<void> {
  if (uid) {
    try {
      localStorage.removeItem(`${PROFILE_CACHE_PREFIX}${uid}`);
      localStorage.removeItem(`${WARDROBE_CACHE_PREFIX}${uid}`);
      localStorage.removeItem(IMAGE_META_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  } else {
    try {
      localStorage.removeItem(IMAGE_META_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  for (const id of imageFileIds) {
    memoryImageCache.delete(id);
  }
  memoryImageCache.clear();
  try {
    const db = await getImageDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore IndexedDB wipe errors
  }
}
