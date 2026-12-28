import {
  normalizeSavedOutfits,
  normalizeStyleProfile,
  normalizeSubType,
  normalizeTrips,
  type ProfileData,
  type WardrobeData,
} from '../types/closet';
import { getValidAccessToken } from './googleAuth';
import { createEmptyProfile, createEmptyWardrobe, normalizeWardrobeData } from './storage';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

export const CLOSET_ROOT_FOLDER = 'VirtualCloset';
export const PROFILE_IMAGES_FOLDER = 'profile_images';
export const WARDROBE_IMAGES_FOLDER = 'wardrobe_images';
export const PROFILE_JSON_FILE = 'profile.json';
export const WARDROBE_JSON_FILE = 'wardrobe.json';

export const DRIVE_ENABLE_API_URL =
  'https://console.cloud.google.com/apis/library/drive.googleapis.com?project=gen-lang-client-0224448937';

export class DriveAuthError extends Error {
  constructor(message = 'Your Google Drive session expired. Please sign in again.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

export class DriveApiError extends Error {
  status: number;
  reason?: string;
  actionUrl?: string;

  constructor(status: number, message: string, reason?: string, actionUrl?: string) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
    this.reason = reason;
    this.actionUrl = actionUrl;
  }
}

export interface ClosetFolders {
  rootId: string;
  profileImagesId: string;
  wardrobeImagesId: string;
}

export interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  md5Checksum?: string;
  version?: string;
}

interface DriveErrorPayload {
  error?: {
    code?: number;
    message?: string;
    status?: string;
    errors?: Array<{ reason?: string; message?: string; domain?: string }>;
  };
}

function escapeQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function parseDriveError(res: Response, fallbackContext: string): Promise<Error> {
  let reason = '';
  let apiMessage = '';
  try {
    const body = (await res.json()) as DriveErrorPayload;
    reason = body.error?.errors?.[0]?.reason ?? body.error?.status ?? '';
    apiMessage = body.error?.message ?? '';
  } catch {
    // Non-JSON error body
  }

  const lowerMsg = apiMessage.toLowerCase();
  const lowerReason = reason.toLowerCase();

  if (
    res.status === 401 ||
    lowerReason === 'insufficientpermissions' ||
    lowerReason === 'permission_denied' && lowerMsg.includes('insufficient authentication scopes') ||
    lowerMsg.includes('insufficient authentication scopes') ||
    lowerMsg.includes('request had insufficient authentication scopes')
  ) {
    return new DriveAuthError(
      'Google Drive permission was not granted. Please sign in again and allow Google Drive access.'
    );
  }

  if (
    res.status === 403 &&
    (lowerReason === 'accessnotconfigured' ||
      lowerMsg.includes('has not been used in project') ||
      lowerMsg.includes('is disabled'))
  ) {
    return new DriveApiError(
      403,
      'Google Drive API is not enabled for this project yet. Enable it in Google Cloud Console, wait a moment, then retry.',
      reason || 'accessNotConfigured',
      DRIVE_ENABLE_API_URL
    );
  }

  if (res.status === 403) {
    const detail = apiMessage || reason || 'Access denied';
    return new DriveApiError(
      403,
      `${fallbackContext} (403): ${detail}`,
      reason || undefined
    );
  }

  const detail = apiMessage ? `: ${apiMessage}` : '';
  return new DriveApiError(
    res.status,
    `${fallbackContext} (${res.status})${detail}`,
    reason || undefined
  );
}

async function driveFetch(
  url: string,
  token: string,
  init: RequestInit = {}
): Promise<Response> {
  // Proactively renew if the token is within 5 minutes of expiring
  const activeToken = (await getValidAccessToken()) ?? token;
  const sendWith = (bearer: string) => {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${bearer}`);
    return fetch(url, { ...init, headers });
  };

  let res = await sendWith(activeToken);
  if (res.status === 401) {
    // Attempt one silent token renewal before surfacing DriveAuthError
    const renewed = await getValidAccessToken({ forceRefresh: true });
    if (renewed && renewed !== activeToken) {
      res = await sendWith(renewed);
    }
    if (res.status === 401) {
      throw new DriveAuthError();
    }
  }
  return res;
}

async function findItemByName(
  token: string,
  name: string,
  parentId: string | 'root',
  mimeType?: string
): Promise<DriveFileMeta | null> {
  const qParts = [
    `name = '${escapeQueryValue(name)}'`,
    'trashed = false',
  ];
  // With drive.file scope, top-level folders created by this app are already isolated;
  // omitting "'root' in parents" avoids strict parent-query issues across Drive accounts.
  if (parentId !== 'root') {
    qParts.push(`'${escapeQueryValue(parentId)}' in parents`);
  }
  if (mimeType) {
    qParts.push(`mimeType = '${mimeType}'`);
  }
  const params = new URLSearchParams({
    q: qParts.join(' and '),
    fields: 'files(id,name,mimeType)',
    pageSize: '10',
    spaces: 'drive',
  });
  const res = await driveFetch(`${DRIVE_API}/files?${params.toString()}`, token, {
    cache: 'no-store',
  });
  if (!res.ok) {
    throw await parseDriveError(res, `Google Drive lookup failed for "${name}"`);
  }
  const data = (await res.json()) as { files?: DriveFileMeta[] };
  return data.files?.[0] ?? null;
}

export async function listFilesInFolder(
  token: string,
  folderId: string,
  fields = 'nextPageToken,files(id,name,mimeType,modifiedTime,md5Checksum,version)'
): Promise<DriveFileMeta[]> {
  const out: DriveFileMeta[] = [];
  let pageToken: string | undefined;

  do {
    const params = new URLSearchParams({
      q: `'${escapeQueryValue(folderId)}' in parents and trashed = false`,
      fields,
      pageSize: '100',
      spaces: 'drive',
    });
    if (pageToken) params.set('pageToken', pageToken);

    const res = await driveFetch(`${DRIVE_API}/files?${params.toString()}`, token, {
      cache: 'no-store',
    });
    if (!res.ok) {
      throw await parseDriveError(res, 'Could not list files in Google Drive');
    }
    const data = (await res.json()) as { files?: DriveFileMeta[]; nextPageToken?: string };
    if (Array.isArray(data.files)) out.push(...data.files);
    pageToken = data.nextPageToken;
  } while (pageToken);

  return out;
}

export async function fetchFileMetadata(
  token: string,
  fileId: string
): Promise<DriveFileMeta | null> {
  const res = await driveFetch(
    `${DRIVE_API}/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,modifiedTime,md5Checksum,version`,
    token,
    { cache: 'no-store' }
  );
  if (res.status === 404) return null;
  if (!res.ok) return null;
  return (await res.json()) as DriveFileMeta;
}

export async function fetchDriveImagesMetadata(
  token: string,
  folders: ClosetFolders,
  knownFileIds?: string[]
): Promise<Map<string, DriveFileMeta>> {
  const map = new Map<string, DriveFileMeta>();
  try {
    const [wardrobeFiles, profileFiles] = await Promise.all([
      listFilesInFolder(token, folders.wardrobeImagesId).catch(() => []),
      listFilesInFolder(token, folders.profileImagesId).catch(() => []),
    ]);
    for (const file of wardrobeFiles) {
      if (file.id) map.set(file.id, file);
    }
    for (const file of profileFiles) {
      if (file.id) map.set(file.id, file);
    }
  } catch {
    // Return whatever was collected or empty map
  }

  if (knownFileIds && knownFileIds.length > 0) {
    const missingIds = knownFileIds.filter((id) => id && !map.has(id));
    if (missingIds.length > 0) {
      const concurrency = Math.min(6, missingIds.length);
      let idx = 0;
      const worker = async () => {
        while (idx < missingIds.length) {
          const id = missingIds[idx++];
          try {
            const meta = await fetchFileMetadata(token, id);
            if (meta?.id) map.set(meta.id, meta);
          } catch {
            // Ignore individual metadata lookup failures
          }
        }
      };
      await Promise.all(Array.from({ length: concurrency }, () => worker()));
    }
  }

  return map;
}

async function createFolder(
  token: string,
  name: string,
  parentId?: string
): Promise<DriveFileMeta> {
  const metadata: Record<string, unknown> = {
    name,
    mimeType: FOLDER_MIME,
  };
  if (parentId) {
    metadata.parents = [parentId];
  }
  const res = await driveFetch(`${DRIVE_API}/files?fields=id,name,mimeType`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(metadata),
  });
  if (!res.ok) {
    throw await parseDriveError(res, `Could not create folder "${name}" in Google Drive`);
  }
  return (await res.json()) as DriveFileMeta;
}

async function ensureFolder(
  token: string,
  name: string,
  parentId: string | 'root'
): Promise<string> {
  const existing = await findItemByName(token, name, parentId, FOLDER_MIME);
  if (existing) return existing.id;
  const created = await createFolder(token, name, parentId === 'root' ? undefined : parentId);
  return created.id;
}

export async function ensureClosetFolders(token: string): Promise<ClosetFolders> {
  const rootId = await ensureFolder(token, CLOSET_ROOT_FOLDER, 'root');
  const [profileImagesId, wardrobeImagesId] = await Promise.all([
    ensureFolder(token, PROFILE_IMAGES_FOLDER, rootId),
    ensureFolder(token, WARDROBE_IMAGES_FOLDER, rootId),
  ]);
  return { rootId, profileImagesId, wardrobeImagesId };
}

async function createMultipartFile(
  token: string,
  metadata: Record<string, unknown>,
  blob: Blob
): Promise<DriveFileMeta> {
  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  form.append('file', blob, String(metadata.name ?? 'file'));

  const res = await driveFetch(
    `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,md5Checksum,version`,
    token,
    { method: 'POST', body: form }
  );
  if (!res.ok) {
    throw await parseDriveError(res, `Google Drive upload failed for "${String(metadata.name)}"`);
  }
  return (await res.json()) as DriveFileMeta;
}

async function updateFileMedia(
  token: string,
  fileId: string,
  blob: Blob,
  contentType: string
): Promise<DriveFileMeta> {
  const res = await driveFetch(
    `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(fileId)}?uploadType=media&fields=id,name,mimeType,modifiedTime,md5Checksum,version`,
    token,
    {
      method: 'PATCH',
      headers: { 'Content-Type': contentType },
      body: blob,
    }
  );
  if (!res.ok) {
    throw await parseDriveError(res, 'Google Drive update failed');
  }
  return (await res.json()) as DriveFileMeta;
}

export async function readJsonFile<T>(
  token: string,
  parentId: string,
  filename: string,
  knownFileId?: string | null
): Promise<{ fileId: string; data: T } | null> {
  if (knownFileId) {
    const directRes = await driveFetch(
      `${DRIVE_API}/files/${encodeURIComponent(knownFileId)}?alt=media`,
      token,
      { cache: 'no-store' }
    );
    if (directRes.ok) {
      const data = (await directRes.json()) as T;
      return { fileId: knownFileId, data };
    }
    if (directRes.status !== 404) {
      throw await parseDriveError(directRes, `Could not read "${filename}" from Google Drive`);
    }
  }

  const meta = await findItemByName(token, filename, parentId);
  if (!meta) return null;

  const res = await driveFetch(
    `${DRIVE_API}/files/${encodeURIComponent(meta.id)}?alt=media`,
    token,
    { cache: 'no-store' }
  );
  if (res.status === 404) return null;
  if (!res.ok) {
    throw await parseDriveError(res, `Could not read "${filename}" from Google Drive`);
  }
  const data = (await res.json()) as T;
  return { fileId: meta.id, data };
}

export async function upsertJsonFile<T>(
  token: string,
  parentId: string,
  filename: string,
  data: T,
  knownFileId?: string | null
): Promise<string> {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  let targetId = knownFileId ?? null;
  if (!targetId) {
    const existing = await findItemByName(token, filename, parentId);
    targetId = existing?.id ?? null;
  }

  if (targetId) {
    try {
      const updated = await updateFileMedia(token, targetId, blob, 'application/json');
      return updated.id;
    } catch (err) {
      if (err instanceof DriveAuthError) throw err;
      // If cached ID was deleted externally in Drive, fall through to create a fresh file
    }
  }

  const created = await createMultipartFile(
    token,
    { name: filename, parents: [parentId], mimeType: 'application/json' },
    blob
  );
  return created.id;
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, b64 = ''] = dataUrl.split(',');
  const mimeMatch = /data:([^;]+);/.exec(header ?? '');
  const mimeType = mimeMatch?.[1] ?? 'image/webp';
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to decode Drive image.'));
    reader.readAsDataURL(blob);
  });
}

export async function upsertImageInFolder(
  token: string,
  folderId: string,
  filename: string,
  dataUrl: string,
  existingFileId?: string | null
): Promise<DriveFileMeta> {
  const blob = dataUrlToBlob(dataUrl);
  let targetId = existingFileId ?? null;
  if (!targetId) {
    const existing = await findItemByName(token, filename, folderId);
    targetId = existing?.id ?? null;
  }

  if (targetId) {
    try {
      return await updateFileMedia(token, targetId, blob, blob.type || 'image/webp');
    } catch (err) {
      if (err instanceof DriveAuthError) throw err;
    }
  }

  return await createMultipartFile(
    token,
    { name: filename, parents: [folderId], mimeType: blob.type || 'image/webp' },
    blob
  );
}

export async function downloadDriveImage(
  token: string,
  fileId: string,
  options?: { bypassHttpCache?: boolean }
): Promise<string | null> {
  const res = await driveFetch(
    `${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`,
    token,
    options?.bypassHttpCache ? { cache: 'no-store' } : undefined
  );
  if (res.status === 404) return null;
  if (!res.ok) {
    throw await parseDriveError(res, 'Could not load image from Google Drive');
  }
  const blob = await res.blob();
  return blobToDataUrl(blob);
}

export async function deleteDriveFile(token: string, fileId: string): Promise<void> {
  const res = await driveFetch(
    `${DRIVE_API}/files/${encodeURIComponent(fileId)}`,
    token,
    { method: 'DELETE' }
  );
  if (!res.ok && res.status !== 404) {
    throw await parseDriveError(res, 'Could not delete file from Google Drive');
  }
}

export async function clearAllClosetInDrive(
  token: string,
  folders: ClosetFolders,
  knownImageIds: string[],
  profileFileId: string | null,
  wardrobeFileId: string | null
): Promise<{
  profileFileId: string;
  wardrobeFileId: string;
  profile: ProfileData;
  wardrobe: WardrobeData;
}> {
  const [profileImgs, wardrobeImgs] = await Promise.all([
    listFilesInFolder(token, folders.profileImagesId).catch(() => []),
    listFilesInFolder(token, folders.wardrobeImagesId).catch(() => []),
  ]);

  const idsToDelete = new Set<string>(knownImageIds);
  for (const f of profileImgs) idsToDelete.add(f.id);
  for (const f of wardrobeImgs) idsToDelete.add(f.id);

  for (const id of idsToDelete) {
    await deleteDriveFile(token, id);
  }

  const emptyProfile = createEmptyProfile();
  const emptyWardrobe = createEmptyWardrobe();
  const [nextProfileFileId, nextWardrobeFileId] = await Promise.all([
    upsertJsonFile(token, folders.rootId, PROFILE_JSON_FILE, emptyProfile, profileFileId),
    upsertJsonFile(token, folders.rootId, WARDROBE_JSON_FILE, emptyWardrobe, wardrobeFileId),
  ]);

  return {
    profileFileId: nextProfileFileId,
    wardrobeFileId: nextWardrobeFileId,
    profile: emptyProfile,
    wardrobe: emptyWardrobe,
  };
}

function normalizeLoadedProfile(raw: Partial<ProfileData> | null | undefined): ProfileData {
  const empty = createEmptyProfile();
  if (!raw || raw.schema_version !== '1.0') return empty;
  const rawObj = raw && typeof raw === 'object' ? (raw as unknown as Record<string, unknown>) : {};
  const styleRaw = raw.style_profile ?? rawObj.styleProfile;
  const savedOutfitsRaw = raw.savedOutfits ?? rawObj.saved_outfits;
  return {
    ...empty,
    ...raw,
    units: { length: 'in', weight: 'lbs' },
    body: { ...empty.body, ...(raw.body ?? {}) },
    sizing_targets: { ...empty.sizing_targets, ...(raw.sizing_targets ?? {}) },
    style_profile: normalizeStyleProfile(styleRaw),
    savedOutfits: normalizeSavedOutfits(savedOutfitsRaw),
    trips: normalizeTrips(raw.trips),
    reference_images: {
      front_file_id: raw.reference_images?.front_file_id ?? null,
      side_file_id: raw.reference_images?.side_file_id ?? null,
    },
    wishlist: Array.isArray(raw.wishlist)
      ? raw.wishlist.map((w) => ({ ...w, sub_type: normalizeSubType(w.sub_type ?? '') }))
      : [],
    dismissed_recommendations: Array.isArray(raw.dismissed_recommendations)
      ? raw.dismissed_recommendations
      : [],
  };
}

export interface HydratedDriveCloset {
  folders: ClosetFolders;
  profileFileId: string;
  wardrobeFileId: string;
  profile: ProfileData;
  wardrobe: WardrobeData;
  imageFileIds: string[];
}

/**
 * Ensures the VirtualCloset/ folder tree and reads profile.json & wardrobe.json.
 * Creates clean empty JSON files (no dummy seed items) for brand-new accounts.
 * Automatically migrates legacy wardrobe.json fields (item_0001 -> 1, sub_type -> subcategory,
 * removes fit_status/fit_note, guarantees notes string).
 */
export async function syncClosetFromDrive(
  token: string,
  cached?: {
    folders?: ClosetFolders | null;
    profileFileId?: string | null;
    wardrobeFileId?: string | null;
  }
): Promise<HydratedDriveCloset> {
  const folders = cached?.folders ?? (await ensureClosetFolders(token));
  const [profileRes, wardrobeRes] = await Promise.all([
    readJsonFile<ProfileData>(token, folders.rootId, PROFILE_JSON_FILE, cached?.profileFileId),
    readJsonFile<unknown>(token, folders.rootId, WARDROBE_JSON_FILE, cached?.wardrobeFileId),
  ]);

  let profileFileId: string;
  let profile: ProfileData;
  if (profileRes) {
    profileFileId = profileRes.fileId;
    profile = normalizeLoadedProfile(profileRes.data);
  } else {
    profile = createEmptyProfile();
    profileFileId = await upsertJsonFile(token, folders.rootId, PROFILE_JSON_FILE, profile);
  }

  let wardrobeFileId: string;
  let wardrobe: WardrobeData;
  if (wardrobeRes) {
    wardrobeFileId = wardrobeRes.fileId;
    const normalized = normalizeWardrobeData(wardrobeRes.data);
    wardrobe = normalized.wardrobe;
    if (normalized.migrated) {
      wardrobeFileId = await upsertJsonFile(
        token,
        folders.rootId,
        WARDROBE_JSON_FILE,
        wardrobe,
        wardrobeFileId
      );
    }
  } else {
    wardrobe = createEmptyWardrobe();
    wardrobeFileId = await upsertJsonFile(token, folders.rootId, WARDROBE_JSON_FILE, wardrobe);
  }

  const imageIds = new Set<string>();
  if (profile.reference_images.front_file_id) imageIds.add(profile.reference_images.front_file_id);
  if (profile.reference_images.side_file_id) imageIds.add(profile.reference_images.side_file_id);
  for (const item of wardrobe.items) {
    if (item.image_file_id) imageIds.add(item.image_file_id);
  }

  return {
    folders,
    profileFileId,
    wardrobeFileId,
    profile,
    wardrobe,
    imageFileIds: [...imageIds],
  };
}
