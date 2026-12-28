import { useCallback, useEffect, useRef, useState } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import { AlertCircle, Compass, ExternalLink, Layers, Loader2, Luggage, RefreshCw, Shirt, User, X } from 'lucide-react';
import { ClosetTab } from './components/ClosetTab';
import { DiscoverTab } from './components/DiscoverTab';
import { GoogleSignInScreen } from './components/GoogleSignInScreen';
import type { ManualOutfitDraft } from './components/ManualOutfitModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OutfitBuilderTab, type SituationOption } from './components/OutfitBuilderTab';
import { ProfileTab, type SyncStatus } from './components/ProfileTab';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ThemeDropdown } from './components/ThemeDropdown';
import { TripPlannerTab } from './components/TripPlannerTab';
import { applyTheme, getStoredTheme, type ThemeId } from './lib/theme';
import {
  buildDemoOutfit,
  buildDemoOutfitFeedback,
  buildDemoStylePreview,
  createDemoProfile,
  createDemoWardrobe,
  DEMO_IMAGES,
  DEMO_SAMPLE_BUY_CHECK,
  DEMO_WARDROBE_RECS,
  DEMO_WARDROBE_SUMMARY,
} from './data/demoWardrobe';
import { readApiJson } from './lib/api';
import {
  checkOwnerStatus,
  clearAccessToken,
  getValidAccessToken,
  googleSignIn,
  initAuth,
  loginOwner,
  logout,
  onTokenChange,
  onUnauthorized,
  reconnectDrive,
} from './lib/googleAuth';
import {
  clearAllClosetInDrive,
  deleteDriveFile,
  downloadDriveImage,
  DriveApiError,
  DriveAuthError,
  ensureClosetFolders,
  fetchDriveImagesMetadata,
  PROFILE_JSON_FILE,
  syncClosetFromDrive,
  upsertImageInFolder,
  upsertJsonFile,
  WARDROBE_JSON_FILE,
  type ClosetFolders,
  type DriveFileMeta,
} from './lib/googleDrive';
import {
  clearUserLocalCache,
  createEmptyProfile,
  createEmptyWardrobe,
  deleteImageBlob,
  generateNextItemId,
  getAllImageMeta,
  getImageVersions,
  loadCachedImagesByIds,
  loadCachedProfile,
  loadCachedWardrobe,
  saveCachedProfile,
  saveCachedWardrobe,
  saveImageBlob,
  saveImageBlobsBatch,
} from './lib/storage';
import {
  buildDemoLocalWeather,
  fetchLocalWeather,
  getCachedLocalWeather,
  normalizeLocationKey,
  type LocalWeatherData,
} from './lib/weather';
import { pickRandomOutfit } from './lib/randomOutfit';
import {
  ALL_OPTIONAL_CONSTRAINTS,
  computeOutfitSignature,
  formatItemLabel,
  normalizeOutfitItemIds,
  type AppTab,
  type BuyCheckVerdict,
  type Category,
  type ConstraintState,
  type DiscoveryMessage,
  type DiscoveryRecommendation,
  type GeneratedOutfit,
  type ProfileData,
  type SavedOutfit,
  type StylingPreview,
  type Trip,
  type WardrobeData,
  type WardrobeItem,
  type WardrobeSummary,
  type WeatherOption,
} from './types/closet';

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: typeof User }> = [
  { id: 'profile', label: 'Profile', icon: User },
  { id: 'closet', label: 'Closet', icon: Shirt },
  { id: 'outfit', label: 'Outfit Builder', icon: Layers },
  { id: 'trip', label: 'Trip Planner', icon: Luggage },
  { id: 'discover', label: 'Discover', icon: Compass },
];

const SITUATION_PROMPTS: Record<SituationOption, string> = {
  casual: 'Put together a relaxed, clean everyday casual outfit.',
  office: 'Build a sharp smart-casual office outfit.',
  formal: 'Build a refined, formal dressed-up outfit.',
  gym: 'Build a breathable, practical workout outfit.',
};

function collectImageIds(profile: ProfileData, wardrobe: WardrobeData): string[] {
  const ids = new Set<string>();
  if (profile.reference_images.front_file_id) ids.add(profile.reference_images.front_file_id);
  if (profile.reference_images.side_file_id) ids.add(profile.reference_images.side_file_id);
  for (const item of wardrobe.items) {
    if (item.image_file_id) ids.add(item.image_file_id);
  }
  return [...ids];
}

function compactItemForOutfit(it: WardrobeItem) {
  const out: Record<string, unknown> = {
    item_id: it.item_id,
    category: it.category,
    subcategory: it.subcategory,
    color_family: it.color_family,
  };
  if (it.title?.trim()) out.title = it.title.trim();
  if (it.brand.trim()) out.brand = it.brand.trim();
  if (it.color_note.trim()) out.color_note = it.color_note.trim();
  if (it.materials.length > 0) out.materials = it.materials;
  if (it.use_tags.length > 0) out.use_tags = it.use_tags;
  return out;
}

function compactItemForFeedback(it: WardrobeItem) {
  const out: Record<string, unknown> = {
    category: it.category,
    subcategory: it.subcategory,
    color_family: it.color_family,
  };
  if (it.title?.trim()) out.title = it.title.trim();
  if (it.brand.trim()) out.brand = it.brand.trim();
  if (it.color_note.trim()) out.color_note = it.color_note.trim();
  if (it.tag_size.trim()) out.tag_size = it.tag_size.trim();
  if (it.materials.length > 0) out.materials = it.materials;
  if (it.measurements) out.measurements = it.measurements;
  if (it.use_tags.length > 0) out.use_tags = it.use_tags;
  if (it.notes.trim()) out.notes = it.notes.trim();
  return out;
}

function compactItemForDiscover(it: WardrobeItem) {
  const out: Record<string, unknown> = {
    category: it.category,
    subcategory: it.subcategory,
    color_family: it.color_family,
  };
  if (it.brand.trim()) out.brand = it.brand.trim();
  if (it.color_note.trim()) out.color_note = it.color_note.trim();
  if (it.materials.length > 0) out.materials = it.materials;
  if (it.use_tags.length > 0) out.use_tags = it.use_tags;
  return out;
}

function compactProfileForDiscover(profile: ProfileData) {
  return {
    sizing_targets: profile.sizing_targets,
    style_profile: profile.style_profile,
    wishlist: profile.wishlist.map((w) => ({ label: w.label })),
    dismissed_recommendations: profile.dismissed_recommendations.map((d) => ({
      label: d.label,
      reason: d.reason,
    })),
  };
}

function hasDemoQueryParam(): boolean {
  if (typeof window === 'undefined') return false;
  const val = new URLSearchParams(window.location.search).get('demo');
  return val === '1' || val === 'true';
}

export default function App() {
  // Theme state (initialized from localStorage to match pre-paint head script)
  const [theme, setTheme] = useState<ThemeId>(() => getStoredTheme());

  // Demo sandbox state
  const [isDemoMode, setIsDemoMode] = useState<boolean>(() => hasDemoQueryParam());
  const skipAutoAuthRef = useRef<boolean>(hasDemoQueryParam());

  // Google Auth & Drive sync state
  const [ownerAuthenticated, setOwnerAuthenticated] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState<boolean>(() => !hasDemoQueryParam());
  const [needsAuth, setNeedsAuth] = useState(false);
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [driveNeedsReconnect, setDriveNeedsReconnect] = useState(false);
  const [reconnectingDrive, setReconnectingDrive] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [syncError, setSyncError] = useState<{ message: string; actionUrl?: string } | null>(null);

  const tokenRef = useRef<string | null>(null);
  const driveFoldersRef = useRef<ClosetFolders | null>(null);
  const profileFileIdRef = useRef<string | null>(null);
  const wardrobeFileIdRef = useRef<string | null>(null);
  const hydratedCacheUidRef = useRef<string | null>(null);
  const driveSyncedUidRef = useRef<string | null>(null);
  const profileSyncRef = useRef<{ inFlight: boolean; pending: ProfileData | null }>({
    inFlight: false,
    pending: null,
  });
  const wardrobeSyncRef = useRef<{ inFlight: boolean; pending: WardrobeData | null }>({
    inFlight: false,
    pending: null,
  });
  const activeDriveWritesRef = useRef(0);
  const drivePullInFlightRef = useRef(false);
  const lastDriveSyncAtRef = useRef(0);
  const [manualSyncing, setManualSyncing] = useState(false);

  const [activeTab, setActiveTab] = useState<AppTab>('closet');
  const activeTabRef = useRef<AppTab>('closet');
  const [profile, setProfile] = useState<ProfileData>(() => createEmptyProfile());
  const [wardrobe, setWardrobe] = useState<WardrobeData>(() => createEmptyWardrobe());
  const profileRef = useRef<ProfileData>(profile);
  const wardrobeRef = useRef<WardrobeData>(wardrobe);
  const [images, setImages] = useState<Record<string, string>>({});
  const [imageVersions, setImageVersions] = useState<Record<string, number>>({});
  const [imageCacheBustVersion, setImageCacheBustVersion] = useState<number>(() => Date.now());
  const [toast, setToast] = useState<string | null>(null);

  const [completedDots, setCompletedDots] = useState<Partial<Record<AppTab, boolean>>>({});

  // Lifted Outfit Builder state
  const [outfitPrompt, setOutfitPrompt] = useState('');
  const [outfitSituation, setOutfitSituation] = useState<SituationOption>('casual');
  const [outfitWeather, setOutfitWeather] = useState<WeatherOption>('mild');
  const [useLocalWeather, setUseLocalWeather] = useState(false);
  const [localWeather, setLocalWeather] = useState<LocalWeatherData | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherNotice, setWeatherNotice] = useState<string | null>(null);
  const lastLocationKeyRef = useRef<string>('');
  const [outfitConstraints, setOutfitConstraints] = useState<Record<Category, ConstraintState>>({
    ...ALL_OPTIONAL_CONSTRAINTS,
  });
  const [outfitSelectedIds, setOutfitSelectedIds] = useState<number[]>([]);
  const [outfitPinnedItemIds, setOutfitPinnedItemIds] = useState<string[]>([]);
  const [outfitMeta, setOutfitMeta] = useState<GeneratedOutfit | null>(null);
  const [stylePreview, setStylePreview] = useState<StylingPreview | null>(null);
  const [generatingOutfit, setGeneratingOutfit] = useState(false);
  const [generatingTryOn, setGeneratingTryOn] = useState(false);
  const [generatingTrip, setGeneratingTrip] = useState(false);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [outfitError, setOutfitError] = useState<string | null>(null);
  const [builtFeedback, setBuiltFeedback] = useState<string | null>(null);
  const [builtFeedbackLoading, setBuiltFeedbackLoading] = useState(false);
  const [builtFeedbackError, setBuiltFeedbackError] = useState<string | null>(null);
  const outfitAbortRef = useRef<AbortController | null>(null);

  const savedCity = (profile.style_profile?.city ?? '').trim();
  const savedState = (profile.style_profile?.state ?? '').trim();
  const hasSavedLocation = Boolean(savedCity && savedState);
  const savedLocationKey = hasSavedLocation ? normalizeLocationKey(savedCity, savedState) : '';

  // Default "Use local weather" ON when both city and state are present, OFF otherwise.
  useEffect(() => {
    const prevKey = lastLocationKeyRef.current;
    if (savedLocationKey === prevKey) return;
    lastLocationKeyRef.current = savedLocationKey;
    if (!savedLocationKey) {
      setUseLocalWeather(false);
      setLocalWeather(null);
      setWeatherNotice(null);
      setWeatherLoading(false);
    } else if (!prevKey) {
      setUseLocalWeather(true);
      setWeatherNotice(null);
    } else {
      // Location changed — clear previous readout so the new city refreshes
      setLocalWeather(null);
      setWeatherNotice(null);
    }
  }, [savedLocationKey]);

  // Fetch Open-Meteo weather (or use mocked Demo Mode readout) when toggled ON.
  useEffect(() => {
    if (!useLocalWeather || !hasSavedLocation) {
      setWeatherLoading(false);
      return;
    }

    if (isDemoMode) {
      setLocalWeather(buildDemoLocalWeather(savedCity, savedState));
      setWeatherLoading(false);
      setWeatherNotice(null);
      return;
    }

    const cached = getCachedLocalWeather(savedCity, savedState);
    if (cached) {
      setLocalWeather(cached);
      setWeatherLoading(false);
      setWeatherNotice(null);
      return;
    }

    const controller = new AbortController();
    setWeatherLoading(true);
    setWeatherNotice(null);

    fetchLocalWeather(savedCity, savedState, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setLocalWeather(data);
        setWeatherNotice(null);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setLocalWeather(null);
        setWeatherNotice('Weather unavailable — using manual preset');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setWeatherLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [useLocalWeather, hasSavedLocation, isDemoMode, savedCity, savedState]);

  // Lifted Discover state
  const [discoverQuery, setDiscoverQuery] = useState('');
  const [discoverMessages, setDiscoverMessages] = useState<DiscoveryMessage[]>([]);
  const [wardrobeRecs, setWardrobeRecs] = useState<DiscoveryRecommendation[]>([]);
  const [wardrobeSummary, setWardrobeSummary] = useState<WardrobeSummary | null>(null);
  const [promptRecs, setPromptRecs] = useState<DiscoveryRecommendation[]>([]);
  const [recCount, setRecCount] = useState(4);
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [discoverCategory, setDiscoverCategory] = useState<'all' | Category>('all');
  const [hideInWishlist, setHideInWishlist] = useState(false);
  const [refreshingWardrobe, setRefreshingWardrobe] = useState(false);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const autoLoadedDiscoverRef = useRef(false);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  useEffect(() => {
    wardrobeRef.current = wardrobe;
  }, [wardrobe]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((curr) => (curr === message ? null : curr));
    }, 2400);
  }, []);

  const handleDriveAuthError = useCallback(
    (options?: { silent?: boolean }) => {
      clearAccessToken();
      tokenRef.current = null;
      setToken(null);
      setDriveNeedsReconnect(true);
      setSyncStatus('idle');
      setSyncError(null);
      if (!options?.silent) {
        showToast('Google Drive session expired — tap Reconnect Drive to sync');
      }
    },
    [showToast]
  );

  const resolveActiveDriveToken = useCallback(
    async (options?: { forceRefresh?: boolean }): Promise<string | null> => {
      if (!options?.forceRefresh && tokenRef.current) {
        const refreshed = await getValidAccessToken();
        if (refreshed) {
          tokenRef.current = refreshed;
          setToken(refreshed);
          setDriveNeedsReconnect(false);
          return refreshed;
        }
      }
      const nextToken = await getValidAccessToken(options);
      if (nextToken) {
        tokenRef.current = nextToken;
        setToken(nextToken);
        setDriveNeedsReconnect(false);
        return nextToken;
      }
      tokenRef.current = null;
      setToken(null);
      setDriveNeedsReconnect(true);
      return null;
    },
    []
  );

  const reportDriveError = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof DriveAuthError) {
        handleDriveAuthError();
        return;
      }
      setSyncStatus('error');
      const message = err instanceof Error ? err.message : fallback;
      const actionUrl = err instanceof DriveApiError ? err.actionUrl : undefined;
      setSyncError({ message, actionUrl });
      showToast(message);
    },
    [handleDriveAuthError, showToast]
  );

  const syncDriveImages = useCallback(
    async (
      accessToken: string,
      imageFileIds: string[],
      options?: {
        bypassCache?: boolean;
        folders?: ClosetFolders | null;
      }
    ) => {
      // 1. Instantly surface already-cached images from IndexedDB / memory for the active IDs
      const existingLocal = await loadCachedImagesByIds(imageFileIds);
      setImages(existingLocal);
      setImageVersions(getImageVersions());

      if (imageFileIds.length === 0) return;

      // 2. Fetch authoritative Drive metadata (modifiedTime, md5Checksum) for all referenced images
      const folders =
        options?.folders ?? driveFoldersRef.current ?? (await ensureClosetFolders(accessToken));
      const driveMetaMap = await fetchDriveImagesMetadata(
        accessToken,
        folders,
        imageFileIds
      ).catch(() => new Map<string, DriveFileMeta>());
      const localMetaMap = getAllImageMeta();

      // 3. Determine which images to download:
      // - Missing locally
      // - Missing baseline modifiedTime/md5Checksum metadata (legacy cache entries)
      // - Drive modifiedTime or md5Checksum differs from local cache
      // - Explicit bypassCache (manual Sync button always refreshes & overwrites)
      const idsToDownload: string[] = [];
      for (const id of imageFileIds) {
        if (options?.bypassCache) {
          idsToDownload.push(id);
          continue;
        }
        const hasLocal = Boolean(existingLocal[id]);
        if (!hasLocal) {
          idsToDownload.push(id);
          continue;
        }

        const driveMeta = driveMetaMap.get(id);
        const localMeta = localMetaMap[id];

        if (driveMeta) {
          const checksumDiffers = Boolean(
            driveMeta.md5Checksum &&
              driveMeta.md5Checksum !== localMeta?.md5Checksum
          );
          const modifiedDiffers = Boolean(
            driveMeta.modifiedTime &&
              driveMeta.modifiedTime !== localMeta?.modifiedTime
          );
          if (checksumDiffers || modifiedDiffers) {
            idsToDownload.push(id);
            continue;
          }
        } else if (!localMeta?.modifiedTime && !localMeta?.md5Checksum) {
          idsToDownload.push(id);
        }
      }

      if (idsToDownload.length === 0) return;

      // 4. Re-download changed/requested images bypassing the browser/PWA HTTP cache
      const downloadedEntries: Array<[string, string]> = [];
      const concurrency = Math.min(4, idsToDownload.length);
      let nextIdx = 0;
      let authFailure: DriveAuthError | null = null;

      const runWorker = async () => {
        while (nextIdx < idsToDownload.length && !authFailure) {
          const fileId = idsToDownload[nextIdx++];
          try {
            const dataUrl = await downloadDriveImage(accessToken, fileId, {
              bypassHttpCache: true,
            });
            if (dataUrl) {
              downloadedEntries.push([fileId, dataUrl]);
            }
          } catch (err) {
            if (err instanceof DriveAuthError) {
              authFailure = err;
              return;
            }
            // Ignore a single missing/corrupt image so the rest of the closet loads
          }
        }
      };

      await Promise.all(Array.from({ length: concurrency }, () => runWorker()));
      if (authFailure) throw authFailure;

      if (downloadedEntries.length > 0) {
        const updatedVersions = await saveImageBlobsBatch(downloadedEntries, driveMetaMap);
        setImages((prev) => {
          const next = { ...prev };
          for (const [id, dataUrl] of downloadedEntries) {
            next[id] = dataUrl;
          }
          return next;
        });
        setImageVersions((prev) => ({ ...prev, ...updatedVersions }));
        setImageCacheBustVersion(Date.now());
      }
    },
    []
  );

  const loadLocalCacheForUser = useCallback(async (firebaseUser: FirebaseUser) => {
    if (hydratedCacheUidRef.current === firebaseUser.uid) return;
    hydratedCacheUidRef.current = firebaseUser.uid;

    setUser(firebaseUser);
    setNeedsAuth(false);
    setAuthNotice(null);

    const cachedProfile = loadCachedProfile(firebaseUser.uid);
    const cachedWardrobe = loadCachedWardrobe(firebaseUser.uid);
    if (cachedProfile) {
      profileRef.current = cachedProfile;
      setProfile(cachedProfile);
    } else {
      const empty = createEmptyProfile();
      profileRef.current = empty;
      setProfile(empty);
    }
    if (cachedWardrobe) {
      wardrobeRef.current = cachedWardrobe;
      setWardrobe(cachedWardrobe);
    } else {
      const empty = createEmptyWardrobe();
      wardrobeRef.current = empty;
      setWardrobe(empty);
    }

    const cachedIds = collectImageIds(
      cachedProfile ?? createEmptyProfile(),
      cachedWardrobe ?? createEmptyWardrobe()
    );
    setImageVersions(getImageVersions());
    if (cachedIds.length > 0) {
      const localImgs = await loadCachedImagesByIds(cachedIds);
      setImages(localImgs);
    } else {
      setImages({});
    }
  }, []);

  const hydrateFromDrive = useCallback(
    async (firebaseUser: FirebaseUser, initialAccessToken: string | null) => {
      // 1. Always render cached profile, wardrobe, and photos immediately without waiting on Drive OAuth
      await loadLocalCacheForUser(firebaseUser);

      if (driveSyncedUidRef.current === firebaseUser.uid && initialAccessToken) {
        tokenRef.current = initialAccessToken;
        setToken(initialAccessToken);
        setDriveNeedsReconnect(false);
        return;
      }

      // 2. Use existing in-memory Drive token if present; otherwise show Reconnect Drive without opening a background popup
      let activeToken = initialAccessToken ?? (await getValidAccessToken());
      if (!activeToken) {
        tokenRef.current = null;
        setToken(null);
        setDriveNeedsReconnect(true);
        setSyncStatus('idle');
        return;
      }

      tokenRef.current = activeToken;
      setToken(activeToken);
      setDriveNeedsReconnect(false);

      // 3. Sync authoritative state from VirtualCloset/ in Google Drive
      setSyncStatus('syncing');
      try {
        let hydrated;
        try {
          hydrated = await syncClosetFromDrive(activeToken);
        } catch (firstErr) {
          if (firstErr instanceof DriveAuthError) {
            const renewed = await resolveActiveDriveToken({ forceRefresh: true });
            if (!renewed) {
              handleDriveAuthError({ silent: true });
              return;
            }
            activeToken = renewed;
            hydrated = await syncClosetFromDrive(activeToken);
          } else {
            throw firstErr;
          }
        }

        driveSyncedUidRef.current = firebaseUser.uid;
        lastDriveSyncAtRef.current = Date.now();
        driveFoldersRef.current = hydrated.folders;
        profileFileIdRef.current = hydrated.profileFileId;
        wardrobeFileIdRef.current = hydrated.wardrobeFileId;

        const savedProfile = saveCachedProfile(firebaseUser.uid, hydrated.profile);
        const savedWardrobe = saveCachedWardrobe(firebaseUser.uid, hydrated.wardrobe);
        profileRef.current = savedProfile;
        wardrobeRef.current = savedWardrobe;
        setProfile(savedProfile);
        setWardrobe(savedWardrobe);

        await syncDriveImages(activeToken, hydrated.imageFileIds, {
          bypassCache: false,
          folders: hydrated.folders,
        });

        setSyncStatus('synced');
        setSyncError(null);
      } catch (err) {
        if (err instanceof DriveAuthError) {
          handleDriveAuthError({ silent: true });
          return;
        }
        setSyncStatus('error');
        const message =
          err instanceof Error ? err.message : 'Could not sync with Google Drive.';
        const actionUrl = err instanceof DriveApiError ? err.actionUrl : undefined;
        setSyncError({ message, actionUrl });
        showToast(message);
      }
    },
    [
      syncDriveImages,
      handleDriveAuthError,
      loadLocalCacheForUser,
      resolveActiveDriveToken,
      showToast,
    ]
  );

  const loadDemoData = useCallback(() => {
    const demoProfile = createDemoProfile();
    const demoWardrobe = createDemoWardrobe();
    profileRef.current = demoProfile;
    wardrobeRef.current = demoWardrobe;
    setProfile(demoProfile);
    setWardrobe(demoWardrobe);
    setImages({ ...DEMO_IMAGES });
    setImageVersions({});
    setImageCacheBustVersion(Date.now());
    setWardrobeSummary(DEMO_WARDROBE_SUMMARY);
    setWardrobeRecs(DEMO_WARDROBE_RECS);
    setPromptRecs([]);
    setDiscoverMessages([]);
    setDiscoverError(null);
    setOutfitSelectedIds([]);
    setOutfitPinnedItemIds([]);
    setOutfitMeta(null);
    setStylePreview(null);
    setOutfitError(null);
    setBuiltFeedback(null);
    setBuiltFeedbackError(null);
    setSyncStatus('idle');
    setSyncError(null);
    setDriveNeedsReconnect(false);
    setCompletedDots({});
    autoLoadedDiscoverRef.current = true;
    setActiveTab('closet');
  }, []);

  const handleEnterDemo = useCallback(() => {
    skipAutoAuthRef.current = true;
    setAuthNotice(null);
    setIsCheckingAuth(false);
    setNeedsAuth(false);
    setUser(null);
    setToken(null);
    tokenRef.current = null;
    hydratedCacheUidRef.current = null;
    driveSyncedUidRef.current = null;
    setIsDemoMode(true);
    loadDemoData();
  }, [loadDemoData]);

  const handleExitDemo = useCallback(() => {
    skipAutoAuthRef.current = true;
    if (typeof window !== 'undefined' && hasDemoQueryParam()) {
      const url = new URL(window.location.href);
      url.searchParams.delete('demo');
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
    setIsDemoMode(false);
    setIsCheckingAuth(false);
    setNeedsAuth(true);
    setUser(null);
    setToken(null);
    tokenRef.current = null;
    setDriveNeedsReconnect(false);
    setSyncStatus('idle');
    setSyncError(null);
    setAuthNotice(null);
    const emptyProfile = createEmptyProfile();
    const emptyWardrobe = createEmptyWardrobe();
    profileRef.current = emptyProfile;
    wardrobeRef.current = emptyWardrobe;
    setProfile(emptyProfile);
    setWardrobe(emptyWardrobe);
    setImages({});
    setImageVersions({});
    autoLoadedDiscoverRef.current = false;
    setWardrobeRecs([]);
    setWardrobeSummary(null);
    setPromptRecs([]);
    setDiscoverMessages([]);
    setDiscoverError(null);
    setOutfitSelectedIds([]);
    setOutfitPinnedItemIds([]);
    setOutfitMeta(null);
    setStylePreview(null);
    setOutfitError(null);
    setBuiltFeedback(null);
    setBuiltFeedbackError(null);
    setCompletedDots({});
  }, []);

  const resetToLockedScreen = useCallback((noticeMsg?: string) => {
    hydratedCacheUidRef.current = null;
    driveSyncedUidRef.current = null;
    driveFoldersRef.current = null;
    profileFileIdRef.current = null;
    wardrobeFileIdRef.current = null;
    tokenRef.current = null;
    setOwnerAuthenticated(false);
    setIsCheckingAuth(false);
    setUser(null);
    setToken(null);
    setDriveNeedsReconnect(false);
    setSyncStatus('idle');
    setSyncError(null);
    setNeedsAuth(true);
    if (noticeMsg) setAuthNotice(noticeMsg);
    const emptyProfile = createEmptyProfile();
    const emptyWardrobe = createEmptyWardrobe();
    profileRef.current = emptyProfile;
    wardrobeRef.current = emptyWardrobe;
    setProfile(emptyProfile);
    setWardrobe(emptyWardrobe);
    setImages({});
    setImageVersions({});
    autoLoadedDiscoverRef.current = false;
    setWardrobeRecs([]);
    setWardrobeSummary(null);
    setPromptRecs([]);
    setDiscoverMessages([]);
    setOutfitSelectedIds([]);
    setOutfitPinnedItemIds([]);
    setOutfitMeta(null);
    setStylePreview(null);
    setBuiltFeedback(null);
    setBuiltFeedbackError(null);
  }, []);

  useEffect(() => {
    if (isDemoMode || !ownerAuthenticated) return;
    const unsubscribeToken = onTokenChange((nextToken) => {
      tokenRef.current = nextToken;
      setToken(nextToken);
      if (nextToken) {
        setDriveNeedsReconnect(false);
      } else if (hydratedCacheUidRef.current) {
        setDriveNeedsReconnect(true);
      }
    });
    const unsubscribeUnauthorized = onUnauthorized(() => {
      resetToLockedScreen('Your session expired. Enter your passcode to unlock your closet.');
    });
    return () => {
      unsubscribeToken();
      unsubscribeUnauthorized();
    };
  }, [isDemoMode, ownerAuthenticated, resetToLockedScreen]);

  useEffect(() => {
    if (isDemoMode) {
      setIsCheckingAuth(false);
      setNeedsAuth(false);
      loadDemoData();
      return;
    }
    if (skipAutoAuthRef.current) {
      return;
    }

    let cancelled = false;
    let unsubscribeAuth: (() => void) | null = null;

    void checkOwnerStatus().then((isOwner) => {
      if (cancelled) return;
      if (!isOwner) {
        resetToLockedScreen();
        return;
      }

      setOwnerAuthenticated(true);
      setNeedsAuth(false);

      unsubscribeAuth = initAuth(
        (authenticatedUser, accessToken) => {
          if (cancelled) return;
          setIsCheckingAuth(false);
          setNeedsAuth(false);
          setUser(authenticatedUser);
          void hydrateFromDrive(authenticatedUser, accessToken);
        },
        () => {
          if (cancelled) return;
          resetToLockedScreen();
        }
      );
    });

    return () => {
      cancelled = true;
      unsubscribeAuth?.();
    };
  }, [isDemoMode, hydrateFromDrive, loadDemoData, resetToLockedScreen]);

  const handleUnlockOwner = useCallback(
    async (passcode: string) => {
      skipAutoAuthRef.current = false;
      setIsSigningIn(true);
      setAuthNotice(null);
      try {
        await loginOwner(passcode);
        setIsDemoMode(false);
        setOwnerAuthenticated(true);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
        const { user: signedInUser, accessToken } = await googleSignIn();
        setUser(signedInUser);
        await hydrateFromDrive(signedInUser, accessToken);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Incorrect passcode.';
        setOwnerAuthenticated(false);
        setAuthNotice(msg);
        setNeedsAuth(true);
      } finally {
        setIsSigningIn(false);
      }
    },
    [hydrateFromDrive]
  );

  const handleSignOut = useCallback(async () => {
    if (isDemoMode) {
      handleExitDemo();
      return;
    }
    skipAutoAuthRef.current = true;
    await logout();
    profileSyncRef.current.pending = null;
    wardrobeSyncRef.current.pending = null;
    drivePullInFlightRef.current = false;
    lastDriveSyncAtRef.current = 0;
    setManualSyncing(false);
    tokenRef.current = null;
    hydratedCacheUidRef.current = null;
    driveSyncedUidRef.current = null;
    driveFoldersRef.current = null;
    profileFileIdRef.current = null;
    wardrobeFileIdRef.current = null;
    setOwnerAuthenticated(false);
    setUser(null);
    setToken(null);
    setDriveNeedsReconnect(false);
    setNeedsAuth(true);
    setSyncStatus('idle');
    setSyncError(null);
    setAuthNotice(null);
    const emptyProfile = createEmptyProfile();
    const emptyWardrobe = createEmptyWardrobe();
    profileRef.current = emptyProfile;
    wardrobeRef.current = emptyWardrobe;
    setProfile(emptyProfile);
    setWardrobe(emptyWardrobe);
    setImages({});
    setImageVersions({});
    autoLoadedDiscoverRef.current = false;
    setWardrobeRecs([]);
    setWardrobeSummary(null);
    setPromptRecs([]);
    setDiscoverMessages([]);
    setOutfitSelectedIds([]);
    setOutfitPinnedItemIds([]);
    setOutfitMeta(null);
    setStylePreview(null);
    setBuiltFeedback(null);
    setBuiltFeedbackError(null);
  }, [isDemoMode, handleExitDemo]);

  const ensureFoldersReady = useCallback(async (accessToken: string): Promise<ClosetFolders> => {
    if (driveFoldersRef.current) return driveFoldersRef.current;
    const folders = await ensureClosetFolders(accessToken);
    driveFoldersRef.current = folders;
    return folders;
  }, []);

  const flushCoalescedJson = useCallback(
    async <T,>(
      slotRef: React.MutableRefObject<{ inFlight: boolean; pending: T | null }>,
      fileIdRef: React.MutableRefObject<string | null>,
      filename: string,
      fallbackError: string
    ): Promise<boolean> => {
      if (slotRef.current.inFlight) return true;
      if (slotRef.current.pending === null) return true;

      let activeToken = tokenRef.current ?? (await resolveActiveDriveToken());
      if (!activeToken) return false;

      slotRef.current.inFlight = true;
      activeDriveWritesRef.current += 1;
      setSyncStatus('syncing');
      let hadError = false;
      let inFlightSnapshot: T | null = null;

      try {
        while (slotRef.current.pending !== null) {
          activeToken = tokenRef.current ?? (await resolveActiveDriveToken());
          if (!activeToken) {
            break;
          }
          const snapshot = slotRef.current.pending;
          inFlightSnapshot = snapshot;
          slotRef.current.pending = null;
          const folders = await ensureFoldersReady(activeToken);
          const fileId = await upsertJsonFile(
            activeToken,
            folders.rootId,
            filename,
            snapshot,
            fileIdRef.current
          );
          fileIdRef.current = fileId;
          inFlightSnapshot = null;
        }
      } catch (err) {
        hadError = true;
        if (inFlightSnapshot !== null && slotRef.current.pending === null) {
          // Restore failed snapshot so local edits remain queued for Sync or Reconnect Drive
          slotRef.current.pending = inFlightSnapshot;
        }
        reportDriveError(err, fallbackError);
      } finally {
        slotRef.current.inFlight = false;
        activeDriveWritesRef.current = Math.max(0, activeDriveWritesRef.current - 1);
        if (!hadError && activeDriveWritesRef.current === 0 && tokenRef.current) {
          setSyncStatus('synced');
          setSyncError(null);
        }
      }

      return !hadError;
    },
    [ensureFoldersReady, reportDriveError, resolveActiveDriveToken]
  );

  const persistProfileToDrive = useCallback(
    (next: ProfileData) => {
      profileSyncRef.current.pending = next;
      if (!tokenRef.current) return;
      void flushCoalescedJson(
        profileSyncRef,
        profileFileIdRef,
        PROFILE_JSON_FILE,
        'Failed to save profile.json to Google Drive.'
      );
    },
    [flushCoalescedJson]
  );

  const persistWardrobeToDrive = useCallback(
    (next: WardrobeData) => {
      wardrobeSyncRef.current.pending = next;
      if (!tokenRef.current) return;
      void flushCoalescedJson(
        wardrobeSyncRef,
        wardrobeFileIdRef,
        WARDROBE_JSON_FILE,
        'Failed to save wardrobe.json to Google Drive.'
      );
    },
    [flushCoalescedJson]
  );

  const flushPendingDriveWrites = useCallback(async (): Promise<boolean> => {
    const activeToken = tokenRef.current ?? (await resolveActiveDriveToken());
    if (!activeToken) return false;
    const tasks: Array<Promise<boolean>> = [];
    if (profileSyncRef.current.pending !== null) {
      tasks.push(
        flushCoalescedJson(
          profileSyncRef,
          profileFileIdRef,
          PROFILE_JSON_FILE,
          'Failed to save profile.json to Google Drive.'
        )
      );
    }
    if (wardrobeSyncRef.current.pending !== null) {
      tasks.push(
        flushCoalescedJson(
          wardrobeSyncRef,
          wardrobeFileIdRef,
          WARDROBE_JSON_FILE,
          'Failed to save wardrobe.json to Google Drive.'
        )
      );
    }
    if (tasks.length === 0) return true;
    const results = await Promise.all(tasks);
    return results.every(Boolean);
  }, [flushCoalescedJson]);

  const switchTab = useCallback((tab: AppTab) => {
    setActiveTab(tab);
    setCompletedDots((prev) => (prev[tab] ? { ...prev, [tab]: false } : prev));
  }, []);

  const handleSaveProfile = useCallback(
    (next: ProfileData) => {
      if (isDemoMode) {
        const saved = { ...next, updated_at: new Date().toISOString() };
        profileRef.current = saved;
        setProfile(saved);
        return;
      }
      const saved = user ? saveCachedProfile(user.uid, next) : { ...next, updated_at: new Date().toISOString() };
      profileRef.current = saved;
      setProfile(saved);
      persistProfileToDrive(saved);
    },
    [isDemoMode, user, persistProfileToDrive]
  );

  const handleUploadReferencePhoto = useCallback(
    async (slot: 'front' | 'side', dataUrl: string): Promise<string> => {
      if (isDemoMode) {
        const key = slot === 'front' ? 'front_file_id' : 'side_file_id';
        const existingId = profileRef.current.reference_images[key];
        const localId = `demo_ref_${slot}_${Date.now()}`;
        setImages((prev) => {
          const next = { ...prev, [localId]: dataUrl };
          if (existingId && existingId !== localId) delete next[existingId];
          return next;
        });
        setImageCacheBustVersion(Date.now());
        handleSaveProfile({
          ...profileRef.current,
          reference_images: {
            ...profileRef.current.reference_images,
            [key]: localId,
          },
        });
        return localId;
      }
      const activeToken = await resolveActiveDriveToken();
      if (!activeToken) {
        throw new Error('Google Drive disconnected — tap "Reconnect Drive" to save photos.');
      }
      const key = slot === 'front' ? 'front_file_id' : 'side_file_id';
      const existingId = profileRef.current.reference_images[key];
      const filename = slot === 'front' ? 'body_front.webp' : 'body_side.webp';

      try {
        setSyncStatus('syncing');
        const folders = await ensureFoldersReady(activeToken);
        const uploadedMeta = await upsertImageInFolder(
          activeToken,
          folders.profileImagesId,
          filename,
          dataUrl,
          existingId
        );
        const driveFileId = uploadedMeta.id;

        if (existingId && existingId !== driveFileId) {
          await deleteImageBlob(existingId);
        }
        const nextVersion = await saveImageBlob(driveFileId, dataUrl, uploadedMeta);
        setImages((prev) => {
          const next = { ...prev, [driveFileId]: dataUrl };
          if (existingId && existingId !== driveFileId) {
            delete next[existingId];
          }
          return next;
        });
        setImageVersions((prev) => {
          const next = { ...prev, [driveFileId]: nextVersion };
          if (existingId && existingId !== driveFileId) {
            delete next[existingId];
          }
          return next;
        });
        setImageCacheBustVersion(Date.now());

        const nextProfile: ProfileData = {
          ...profileRef.current,
          reference_images: {
            ...profileRef.current.reference_images,
            [key]: driveFileId,
          },
        };
        handleSaveProfile(nextProfile);
        return driveFileId;
      } catch (err) {
        if (err instanceof DriveAuthError) {
          handleDriveAuthError();
        } else {
          setSyncStatus('error');
        }
        throw err;
      }
    },
    [isDemoMode, resolveActiveDriveToken, ensureFoldersReady, handleSaveProfile, handleDriveAuthError]
  );

  const handleRemoveReferencePhoto = useCallback(
    async (slot: 'front' | 'side'): Promise<void> => {
      const key = slot === 'front' ? 'front_file_id' : 'side_file_id';
      const existingId = profileRef.current.reference_images[key];

      if (isDemoMode) {
        if (existingId) {
          setImages((prev) => {
            const copy = { ...prev };
            delete copy[existingId];
            return copy;
          });
        }
        handleSaveProfile({
          ...profileRef.current,
          reference_images: {
            ...profileRef.current.reference_images,
            [key]: null,
          },
        });
        return;
      }

      if (existingId) {
        const activeToken = await resolveActiveDriveToken();
        if (activeToken) {
          try {
            setSyncStatus('syncing');
            await deleteDriveFile(activeToken, existingId);
          } catch (err) {
            if (err instanceof DriveAuthError) {
              handleDriveAuthError();
              return;
            }
            setSyncStatus('error');
            throw err;
          }
        }
      }

      if (existingId) {
        await deleteImageBlob(existingId);
        setImages((prev) => {
          const copy = { ...prev };
          delete copy[existingId];
          return copy;
        });
        setImageVersions((prev) => {
          const copy = { ...prev };
          delete copy[existingId];
          return copy;
        });
      }

      const nextProfile: ProfileData = {
        ...profileRef.current,
        reference_images: {
          ...profileRef.current.reference_images,
          [key]: null,
        },
      };
      handleSaveProfile(nextProfile);
    },
    [isDemoMode, resolveActiveDriveToken, handleSaveProfile, handleDriveAuthError]
  );

  const handleAddItem = useCallback(
    async (item: WardrobeItem, compressedImageDataUrl: string | null) => {
      if (isDemoMode) {
        let storedItem: WardrobeItem = { ...item };
        if (compressedImageDataUrl) {
          const localId = `demo_img_${Date.now()}`;
          setImages((prev) => ({ ...prev, [localId]: compressedImageDataUrl }));
          setImageCacheBustVersion(Date.now());
          storedItem = { ...item, image_file_id: localId };
        }
        const saved: WardrobeData = {
          ...wardrobeRef.current,
          updated_at: new Date().toISOString(),
          items: [storedItem, ...wardrobeRef.current.items],
        };
        wardrobeRef.current = saved;
        setWardrobe(saved);
        showToast(`Added ${formatItemLabel(storedItem)} (demo only)`);
        return;
      }
      let storedItem: WardrobeItem = { ...item };

      if (compressedImageDataUrl) {
        const activeToken = await resolveActiveDriveToken();
        if (!activeToken) {
          throw new Error('Google Drive disconnected — tap "Reconnect Drive" to upload photos.');
        }
        try {
          setSyncStatus('syncing');
          const folders = await ensureFoldersReady(activeToken);
          const uploadedMeta = await upsertImageInFolder(
            activeToken,
            folders.wardrobeImagesId,
            `${item.item_id}.webp`,
            compressedImageDataUrl
          );
          const driveFileId = uploadedMeta.id;
          const nextVersion = await saveImageBlob(driveFileId, compressedImageDataUrl, uploadedMeta);
          setImages((prev) => ({
            ...prev,
            [driveFileId]: compressedImageDataUrl,
          }));
          setImageVersions((prev) => ({
            ...prev,
            [driveFileId]: nextVersion,
          }));
          setImageCacheBustVersion(Date.now());
          storedItem = { ...item, image_file_id: driveFileId };
          setSyncError(null);
        } catch (err) {
          reportDriveError(err, 'Failed to upload garment image to Google Drive.');
          throw err instanceof Error
            ? err
            : new Error('Failed to upload garment image to Google Drive.');
        }
      }

      const nextRaw: WardrobeData = {
        ...wardrobeRef.current,
        items: [storedItem, ...wardrobeRef.current.items],
      };
      const saved = user ? saveCachedWardrobe(user.uid, nextRaw) : { ...nextRaw, updated_at: new Date().toISOString() };
      wardrobeRef.current = saved;
      setWardrobe(saved);
      persistWardrobeToDrive(saved);
      showToast(`Added ${formatItemLabel(storedItem)}`);
    },
    [isDemoMode, user, resolveActiveDriveToken, ensureFoldersReady, persistWardrobeToDrive, reportDriveError, showToast]
  );

  const handleAddMultipleItems = useCallback(
    async (items: WardrobeItem[], compressedImageDataUrl?: string | null) => {
      if (items.length === 0) return;
      if (isDemoMode) {
        let nextItems = items;
        if (compressedImageDataUrl) {
          const newImgs: Record<string, string> = {};
          nextItems = items.map((item, idx) => {
            const localId = `demo_img_${Date.now()}_${idx}`;
            newImgs[localId] = compressedImageDataUrl;
            return { ...item, image_file_id: localId };
          });
          setImages((prev) => ({ ...prev, ...newImgs }));
          setImageCacheBustVersion(Date.now());
        }
        const saved: WardrobeData = {
          ...wardrobeRef.current,
          updated_at: new Date().toISOString(),
          items: [...nextItems, ...wardrobeRef.current.items],
        };
        wardrobeRef.current = saved;
        setWardrobe(saved);
        showToast(`Added ${nextItems.length} ${nextItems.length === 1 ? 'item' : 'items'} (demo only)`);
        return;
      }

      let storedItems = items;
      if (compressedImageDataUrl) {
        const activeToken = await resolveActiveDriveToken();
        if (!activeToken) {
          throw new Error('Google Drive disconnected — tap "Reconnect Drive" to upload photos.');
        }
        try {
          setSyncStatus('syncing');
          const folders = await ensureFoldersReady(activeToken);
          const uploadedEntries: Array<{ fileId: string; version: number }> = [];
          const nextItems: WardrobeItem[] = [];
          for (const item of items) {
            const uploadedMeta = await upsertImageInFolder(
              activeToken,
              folders.wardrobeImagesId,
              `${item.item_id}.webp`,
              compressedImageDataUrl
            );
            const driveFileId = uploadedMeta.id;
            const nextVersion = await saveImageBlob(
              driveFileId,
              compressedImageDataUrl,
              uploadedMeta
            );
            uploadedEntries.push({ fileId: driveFileId, version: nextVersion });
            nextItems.push({ ...item, image_file_id: driveFileId });
          }
          setImages((prev) => {
            const next = { ...prev };
            for (const entry of uploadedEntries) {
              next[entry.fileId] = compressedImageDataUrl;
            }
            return next;
          });
          setImageVersions((prev) => {
            const next = { ...prev };
            for (const entry of uploadedEntries) {
              next[entry.fileId] = entry.version;
            }
            return next;
          });
          setImageCacheBustVersion(Date.now());
          storedItems = nextItems;
          setSyncError(null);
        } catch (err) {
          reportDriveError(err, 'Failed to upload garment image to Google Drive.');
          throw err instanceof Error
            ? err
            : new Error('Failed to upload garment image to Google Drive.');
        }
      }

      const nextRaw: WardrobeData = {
        ...wardrobeRef.current,
        items: [...storedItems, ...wardrobeRef.current.items],
      };
      const saved = user ? saveCachedWardrobe(user.uid, nextRaw) : { ...nextRaw, updated_at: new Date().toISOString() };
      wardrobeRef.current = saved;
      setWardrobe(saved);
      persistWardrobeToDrive(saved);
      showToast(`Added ${storedItems.length} ${storedItems.length === 1 ? 'item' : 'items'}`);
    },
    [isDemoMode, user, resolveActiveDriveToken, ensureFoldersReady, persistWardrobeToDrive, reportDriveError, showToast]
  );

  const handleDuplicateItem = useCallback(
    async (sourceDraft: WardrobeItem): Promise<number | null> => {
      const newItemId = generateNextItemId(wardrobeRef.current.items);
      if (isDemoMode) {
        let newImageFileId: string | null = null;
        if (sourceDraft.image_file_id && images[sourceDraft.image_file_id]) {
          newImageFileId = `demo_img_${Date.now()}`;
          setImages((prev) => ({
            ...prev,
            [newImageFileId as string]: prev[sourceDraft.image_file_id as string],
          }));
          setImageCacheBustVersion(Date.now());
        }
        const duplicate: WardrobeItem = {
          ...sourceDraft,
          item_id: newItemId,
          image_file_id: newImageFileId,
          created_at: new Date().toISOString(),
        };
        const saved: WardrobeData = {
          ...wardrobeRef.current,
          updated_at: new Date().toISOString(),
          items: [duplicate, ...wardrobeRef.current.items],
        };
        wardrobeRef.current = saved;
        setWardrobe(saved);
        showToast(`Duplicated ${formatItemLabel(duplicate)} (demo only)`);
        return newItemId;
      }
      let newImageFileId: string | null = null;

      if (sourceDraft.image_file_id) {
        const sourceDataUrl = images[sourceDraft.image_file_id] ?? null;
        if (sourceDataUrl) {
          const activeToken = await resolveActiveDriveToken();
          if (!activeToken) {
            showToast('Google Drive disconnected — tap Reconnect Drive to duplicate photos');
            return null;
          }
          try {
            setSyncStatus('syncing');
            const folders = await ensureFoldersReady(activeToken);
            const uploadedMeta = await upsertImageInFolder(
              activeToken,
              folders.wardrobeImagesId,
              `${newItemId}.webp`,
              sourceDataUrl
            );
            newImageFileId = uploadedMeta.id;
            const nextVersion = await saveImageBlob(newImageFileId, sourceDataUrl, uploadedMeta);
            setImages((prev) => ({
              ...prev,
              [newImageFileId as string]: sourceDataUrl,
            }));
            setImageVersions((prev) => ({
              ...prev,
              [newImageFileId as string]: nextVersion,
            }));
            setImageCacheBustVersion(Date.now());
            setSyncError(null);
          } catch (err) {
            reportDriveError(err, 'Failed to duplicate garment photo in Google Drive.');
            return null;
          }
        }
      }

      const duplicate: WardrobeItem = {
        ...sourceDraft,
        item_id: newItemId,
        image_file_id: newImageFileId,
        created_at: new Date().toISOString(),
      };
      const nextRaw: WardrobeData = {
        ...wardrobeRef.current,
        items: [duplicate, ...wardrobeRef.current.items],
      };
      const saved = user ? saveCachedWardrobe(user.uid, nextRaw) : { ...nextRaw, updated_at: new Date().toISOString() };
      wardrobeRef.current = saved;
      setWardrobe(saved);
      persistWardrobeToDrive(saved);
      showToast(`Duplicated ${formatItemLabel(duplicate)} — adjust color & save`);
      return newItemId;
    },
    [isDemoMode, user, images, resolveActiveDriveToken, ensureFoldersReady, persistWardrobeToDrive, reportDriveError, showToast]
  );

  const handleReplaceItemPhoto = useCallback(
    async (item: WardrobeItem, compressedImageDataUrl: string): Promise<string> => {
      if (isDemoMode) {
        const localId = `demo_img_${Date.now()}`;
        setImages((prev) => {
          const next = { ...prev, [localId]: compressedImageDataUrl };
          if (item.image_file_id && item.image_file_id !== localId) {
            delete next[item.image_file_id];
          }
          return next;
        });
        setImageCacheBustVersion(Date.now());
        const saved: WardrobeData = {
          ...wardrobeRef.current,
          updated_at: new Date().toISOString(),
          items: wardrobeRef.current.items.map((it) =>
            it.item_id === item.item_id ? { ...it, image_file_id: localId } : it
          ),
        };
        wardrobeRef.current = saved;
        setWardrobe(saved);
        showToast('Photo updated (demo only)');
        return localId;
      }
      const activeToken = await resolveActiveDriveToken();
      if (!activeToken) {
        throw new Error('Google Drive disconnected — tap "Reconnect Drive" to save photos.');
      }
      try {
        setSyncStatus('syncing');
        const folders = await ensureFoldersReady(activeToken);
        const uploadedMeta = await upsertImageInFolder(
          activeToken,
          folders.wardrobeImagesId,
          `${item.item_id}.webp`,
          compressedImageDataUrl,
          item.image_file_id
        );
        const driveFileId = uploadedMeta.id;
        if (item.image_file_id && item.image_file_id !== driveFileId) {
          await deleteImageBlob(item.image_file_id);
        }
        const nextVersion = await saveImageBlob(driveFileId, compressedImageDataUrl, uploadedMeta);
        setImages((prev) => {
          const next = { ...prev, [driveFileId]: compressedImageDataUrl };
          if (item.image_file_id && item.image_file_id !== driveFileId) {
            delete next[item.image_file_id];
          }
          return next;
        });
        setImageVersions((prev) => {
          const next = { ...prev, [driveFileId]: nextVersion };
          if (item.image_file_id && item.image_file_id !== driveFileId) {
            delete next[item.image_file_id];
          }
          return next;
        });
        setImageCacheBustVersion(Date.now());

        const nextRaw: WardrobeData = {
          ...wardrobeRef.current,
          items: wardrobeRef.current.items.map((it) =>
            it.item_id === item.item_id ? { ...it, image_file_id: driveFileId } : it
          ),
        };
        const saved = user ? saveCachedWardrobe(user.uid, nextRaw) : { ...nextRaw, updated_at: new Date().toISOString() };
        wardrobeRef.current = saved;
        setWardrobe(saved);
        persistWardrobeToDrive(saved);
        setSyncError(null);
        showToast('Photo updated');
        return driveFileId;
      } catch (err) {
        reportDriveError(err, 'Failed to update garment photo in Google Drive.');
        throw err;
      }
    },
    [isDemoMode, user, resolveActiveDriveToken, ensureFoldersReady, persistWardrobeToDrive, reportDriveError, showToast]
  );

  const handleClearItemPhoto = useCallback(
    async (item: WardrobeItem) => {
      if (isDemoMode) {
        if (item.image_file_id) {
          setImages((prev) => {
            const copy = { ...prev };
            delete copy[item.image_file_id as string];
            return copy;
          });
        }
        const saved: WardrobeData = {
          ...wardrobeRef.current,
          updated_at: new Date().toISOString(),
          items: wardrobeRef.current.items.map((it) =>
            it.item_id === item.item_id ? { ...it, image_file_id: null } : it
          ),
        };
        wardrobeRef.current = saved;
        setWardrobe(saved);
        showToast('Switched to clean icon (demo only)');
        return;
      }
      if (item.image_file_id) {
        const activeToken = await resolveActiveDriveToken();
        if (activeToken) {
          try {
            setSyncStatus('syncing');
            await deleteDriveFile(activeToken, item.image_file_id);
          } catch (err) {
            reportDriveError(err, 'Failed to remove photo from Google Drive.');
            throw err;
          }
        }
        await deleteImageBlob(item.image_file_id);
        setImages((prev) => {
          const copy = { ...prev };
          delete copy[item.image_file_id as string];
          return copy;
        });
        setImageVersions((prev) => {
          const copy = { ...prev };
          delete copy[item.image_file_id as string];
          return copy;
        });
      }

      const nextRaw: WardrobeData = {
        ...wardrobeRef.current,
        items: wardrobeRef.current.items.map((it) =>
          it.item_id === item.item_id ? { ...it, image_file_id: null } : it
        ),
      };
      const saved = user ? saveCachedWardrobe(user.uid, nextRaw) : { ...nextRaw, updated_at: new Date().toISOString() };
      wardrobeRef.current = saved;
      setWardrobe(saved);
      persistWardrobeToDrive(saved);
      showToast('Switched to clean icon');
    },
    [isDemoMode, user, resolveActiveDriveToken, persistWardrobeToDrive, reportDriveError, showToast]
  );

  const handleClearAllData = useCallback(async () => {
    if (isDemoMode) {
      throw new Error('Clear All Data is disabled in Demo Mode.');
    }
    const activeToken = await resolveActiveDriveToken();
    if (!activeToken) {
      throw new Error('Google Drive disconnected — tap "Reconnect Drive" before clearing Drive data.');
    }
    const knownImageIds = collectImageIds(profileRef.current, wardrobeRef.current);
    try {
      setSyncStatus('syncing');
      const folders = await ensureFoldersReady(activeToken);
      const reset = await clearAllClosetInDrive(
        activeToken,
        folders,
        knownImageIds,
        profileFileIdRef.current,
        wardrobeFileIdRef.current
      );
      profileSyncRef.current.pending = null;
      wardrobeSyncRef.current.pending = null;
      profileFileIdRef.current = reset.profileFileId;
      wardrobeFileIdRef.current = reset.wardrobeFileId;

      await clearUserLocalCache(user?.uid ?? null, knownImageIds);

      profileRef.current = reset.profile;
      wardrobeRef.current = reset.wardrobe;
      setProfile(reset.profile);
      setWardrobe(reset.wardrobe);
      setImages({});
      setImageVersions({});
      setImageCacheBustVersion(Date.now());
      autoLoadedDiscoverRef.current = false;
      setWardrobeRecs([]);
      setWardrobeSummary(null);
      setPromptRecs([]);
      setDiscoverMessages([]);
      setOutfitSelectedIds([]);
      setOutfitPinnedItemIds([]);
      setOutfitMeta(null);
      setStylePreview(null);
      setBuiltFeedback(null);
      setBuiltFeedbackError(null);
      setSyncStatus('synced');
      setSyncError(null);
      showToast('All Virtual Closet data cleared');
    } catch (err) {
      reportDriveError(err, 'Failed to clear all data in Google Drive.');
      throw err;
    }
  }, [isDemoMode, user, resolveActiveDriveToken, ensureFoldersReady, reportDriveError, showToast]);

  const handleUpdateItem = useCallback(
    (updated: WardrobeItem) => {
      if (isDemoMode) {
        const saved: WardrobeData = {
          ...wardrobeRef.current,
          updated_at: new Date().toISOString(),
          items: wardrobeRef.current.items.map((it) =>
            it.item_id === updated.item_id ? updated : it
          ),
        };
        wardrobeRef.current = saved;
        setWardrobe(saved);
        showToast('Changes saved (demo only)');
        return;
      }
      const nextRaw: WardrobeData = {
        ...wardrobeRef.current,
        items: wardrobeRef.current.items.map((it) =>
          it.item_id === updated.item_id ? updated : it
        ),
      };
      const saved = user ? saveCachedWardrobe(user.uid, nextRaw) : { ...nextRaw, updated_at: new Date().toISOString() };
      wardrobeRef.current = saved;
      setWardrobe(saved);
      persistWardrobeToDrive(saved);
      showToast('Changes saved');
    },
    [isDemoMode, user, persistWardrobeToDrive, showToast]
  );

  const handleUpdateItems = useCallback(
    (itemIds: number[], patch: Partial<WardrobeItem>) => {
      const idSet = new Set(itemIds);
      const nextItems = wardrobeRef.current.items.map((it) =>
        idSet.has(it.item_id) ? { ...it, ...patch } : it
      );
      if (isDemoMode) {
        const saved: WardrobeData = {
          ...wardrobeRef.current,
          updated_at: new Date().toISOString(),
          items: nextItems,
        };
        wardrobeRef.current = saved;
        setWardrobe(saved);
        showToast('Changes saved (demo only)');
        return;
      }
      const nextRaw: WardrobeData = {
        ...wardrobeRef.current,
        items: nextItems,
      };
      const saved = user ? saveCachedWardrobe(user.uid, nextRaw) : { ...nextRaw, updated_at: new Date().toISOString() };
      wardrobeRef.current = saved;
      setWardrobe(saved);
      persistWardrobeToDrive(saved);
      showToast('Changes saved');
    },
    [isDemoMode, user, persistWardrobeToDrive, showToast]
  );


  const pruneDeletedItemFromOutfits = useCallback(
    (deletedItemId: number) => {
      setOutfitSelectedIds((prev) =>
        prev.includes(deletedItemId) ? prev.filter((id) => id !== deletedItemId) : prev
      );
      const currentSaved = profileRef.current.savedOutfits ?? [];
      let changed = false;
      const nowIso = new Date().toISOString();
      const nextSaved = currentSaved.map((outfit) => {
        if (!outfit.itemIds.includes(deletedItemId)) return outfit;
        changed = true;
        const filteredIds = outfit.itemIds.filter((id) => id !== deletedItemId);
        return {
          ...outfit,
          itemIds: filteredIds,
          signature: computeOutfitSignature(filteredIds),
          updatedAt: nowIso,
        };
      });
      const deletedIdStr = String(deletedItemId);
      setOutfitPinnedItemIds((prev) =>
        prev.includes(deletedIdStr) ? prev.filter((id) => id !== deletedIdStr) : prev
      );
      const currentTrips = profileRef.current.trips ?? [];
      let tripsChanged = false;
      const nextTrips = currentTrips.map((trip) => {
        const hasPacked = trip.packedItemIds.includes(deletedIdStr);
        const hasChecked = trip.checkedItemIds.includes(deletedIdStr);
        const hasPinned = (trip.pinnedItemIds ?? []).includes(deletedIdStr);
        const hasInOutfit = trip.suggestedOutfits.some((o) => o.itemIds.includes(deletedIdStr));
        if (!hasPacked && !hasChecked && !hasPinned && !hasInOutfit) return trip;
        tripsChanged = true;
        const nextPinned = (trip.pinnedItemIds ?? []).filter((id) => id !== deletedIdStr);
        return {
          ...trip,
          packedItemIds: trip.packedItemIds.filter((id) => id !== deletedIdStr),
          checkedItemIds: trip.checkedItemIds.filter((id) => id !== deletedIdStr),
          ...(nextPinned.length > 0 ? { pinnedItemIds: nextPinned } : { pinnedItemIds: [] }),
          suggestedOutfits: trip.suggestedOutfits
            .map((o) => ({
              ...o,
              itemIds: o.itemIds.filter((id) => id !== deletedIdStr),
            }))
            .filter((o) => o.itemIds.length > 0),
        };
      });
      if (changed || tripsChanged) {
        handleSaveProfile({
          ...profileRef.current,
          ...(changed ? { savedOutfits: nextSaved } : {}),
          ...(tripsChanged ? { trips: nextTrips } : {}),
        });
      }
    },
    [handleSaveProfile]
  );

  const handleDeleteItem = useCallback(
    async (item: WardrobeItem) => {
      if (isDemoMode) {
        if (item.image_file_id) {
          setImages((prev) => {
            const copy = { ...prev };
            delete copy[item.image_file_id as string];
            return copy;
          });
        }
        const saved: WardrobeData = {
          ...wardrobeRef.current,
          updated_at: new Date().toISOString(),
          items: wardrobeRef.current.items.filter((it) => it.item_id !== item.item_id),
        };
        wardrobeRef.current = saved;
        setWardrobe(saved);
        pruneDeletedItemFromOutfits(item.item_id);
        showToast(`Deleted ${formatItemLabel(item)} (demo only)`);
        return;
      }
      if (item.image_file_id) {
        const activeToken = await resolveActiveDriveToken();
        if (activeToken) {
          try {
            setSyncStatus('syncing');
            await deleteDriveFile(activeToken, item.image_file_id);
          } catch (err) {
            reportDriveError(err, 'Failed to delete image from Google Drive.');
            return;
          }
        }
        await deleteImageBlob(item.image_file_id);
        setImages((prev) => {
          const copy = { ...prev };
          delete copy[item.image_file_id as string];
          return copy;
        });
        setImageVersions((prev) => {
          const copy = { ...prev };
          delete copy[item.image_file_id as string];
          return copy;
        });
      }

      const nextRaw: WardrobeData = {
        ...wardrobeRef.current,
        items: wardrobeRef.current.items.filter((it) => it.item_id !== item.item_id),
      };
      const saved = user ? saveCachedWardrobe(user.uid, nextRaw) : { ...nextRaw, updated_at: new Date().toISOString() };
      wardrobeRef.current = saved;
      setWardrobe(saved);
      persistWardrobeToDrive(saved);
      pruneDeletedItemFromOutfits(item.item_id);
      showToast(`Deleted ${formatItemLabel(item)}`);
    },
    [
      isDemoMode,
      user,
      resolveActiveDriveToken,
      persistWardrobeToDrive,
      pruneDeletedItemFromOutfits,
      reportDriveError,
      showToast,
    ]
  );

  const handleCancelOutfit = useCallback(() => {
    if (outfitAbortRef.current) {
      outfitAbortRef.current.abort();
      outfitAbortRef.current = null;
    }
    setGeneratingOutfit(false);
  }, []);

  const runOutfitGeneration = useCallback(
    async (
      requestPrompt: string,
      activeConstraints: Record<Category, ConstraintState>,
      activeWeather: WeatherOption,
      activeSituation: SituationOption,
      mode: 'preset' | 'prompt' = 'preset',
      includeUnavailable: boolean = false
    ) => {
      if (wardrobe.items.length === 0) {
        setOutfitError('Add at least one item in your Closet before building an outfit.');
        return;
      }

      const isPromptOnly = mode === 'prompt';
      const trimmedPrompt = requestPrompt.trim();
      if (isPromptOnly && !trimmedPrompt) {
        setOutfitError('Enter a description of the outfit or occasion first.');
        return;
      }

      if (outfitAbortRef.current) outfitAbortRef.current.abort();
      const controller = new AbortController();
      outfitAbortRef.current = controller;

      setGeneratingOutfit(true);
      setOutfitError(null);
      setStylePreview(null);
      setBuiltFeedback(null);
      setBuiltFeedbackError(null);

      const excludedSignatures = (profileRef.current.savedOutfits ?? [])
        .map((o) => o.signature || computeOutfitSignature(o.itemIds))
        .filter(Boolean);

      const combinedPrompt = isPromptOnly
        ? trimmedPrompt
        : SITUATION_PROMPTS[activeSituation];

      const activePinnedNumericIds = Array.from(
        new Set(
          outfitPinnedItemIds
            .map((raw) => Number(raw))
            .filter((id) => Number.isInteger(id) && wardrobe.items.some((it) => it.item_id === id))
        )
      );
      const activePinnedSet = new Set(activePinnedNumericIds);

      const eligibleItems = wardrobe.items
        .filter(
          (it) =>
            activePinnedSet.has(it.item_id) ||
            ((includeUnavailable || !it.unavailable) && activeConstraints[it.category] !== 'disabled')
        )
        .map(compactItemForOutfit);

      if (eligibleItems.length === 0) {
        setOutfitError('All matching categories are disabled. Enable at least one category with items.');
        setGeneratingOutfit(false);
        return;
      }

      let resolvedWeather: LocalWeatherData | null = null;
      if (!isPromptOnly && useLocalWeather && hasSavedLocation) {
        if (isDemoMode) {
          resolvedWeather = localWeather ?? buildDemoLocalWeather(savedCity, savedState);
        } else if (
          localWeather &&
          normalizeLocationKey(localWeather.city, localWeather.state) === savedLocationKey
        ) {
          resolvedWeather = localWeather;
        } else {
          try {
            resolvedWeather = await fetchLocalWeather(savedCity, savedState, controller.signal);
            setLocalWeather(resolvedWeather);
            setWeatherNotice(null);
          } catch (err) {
            if (err instanceof DOMException && err.name === 'AbortError') {
              setGeneratingOutfit(false);
              return;
            }
            resolvedWeather = null;
            setWeatherNotice('Weather unavailable — using manual preset');
          }
        }
      }

      if (isDemoMode) {
        const eligibleDemoItems = wardrobe.items.filter(
          (it) =>
            activePinnedSet.has(it.item_id) ||
            ((includeUnavailable || !it.unavailable) && activeConstraints[it.category] !== 'disabled')
        );
        if (eligibleDemoItems.length === 0) {
          setOutfitError('All matching categories are disabled. Enable at least one category with items.');
          setGeneratingOutfit(false);
          return;
        }
        let demoSituation: SituationOption = activeSituation;
        let demoWeather: WeatherOption = resolvedWeather ? resolvedWeather.bucket : activeWeather;
        let weatherSummary: string | null = resolvedWeather
          ? `${resolvedWeather.restOfDaySummary} in ${resolvedWeather.resolvedName}`
          : null;

        if (isPromptOnly) {
          const lower = trimmedPrompt.toLowerCase();
          demoSituation =
            /\b(formal|wedding|black tie|gala|cocktail|suit|tux)\b/.test(lower)
              ? 'formal'
              : /\b(office|work|business|meeting|interview|smart[\s-]?casual)\b/.test(lower)
                ? 'office'
                : /\b(gym|workout|run|running|lift|training|athletic)\b/.test(lower)
                  ? 'gym'
                  : 'casual';
          demoWeather =
            /\b(rain|rainy|wet|storm|drizzle)\b/.test(lower)
              ? 'rainy'
              : /\b(cold|winter|snow|chilly|freezing|coat)\b/.test(lower)
                ? 'cold'
                : /\b(hot|summer|warm|heat|beach|humid)\b/.test(lower)
                  ? 'hot'
                  : 'mild';
          weatherSummary = null;
        }

        const demoOutfit = buildDemoOutfit(
          eligibleDemoItems,
          activeConstraints,
          demoSituation,
          demoWeather,
          weatherSummary,
          excludedSignatures,
          activePinnedNumericIds
        );
        setOutfitMeta(demoOutfit);
        setOutfitSelectedIds(demoOutfit.selected_item_ids);
        setGeneratingOutfit(false);
        showToast('Sample preview (Demo Mode)');
        return;
      }

      try {
        const res = await fetch('/api/outfit/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            mode,
            prompt: combinedPrompt,
            constraints: activeConstraints,
            weather: isPromptOnly ? null : resolvedWeather ? resolvedWeather.bucket : activeWeather,
            local_weather:
              !isPromptOnly && resolvedWeather
                ? {
                    temperature_f: resolvedWeather.temperatureF,
                    high_f: resolvedWeather.highF,
                    low_f: resolvedWeather.lowF,
                    condition: resolvedWeather.condition,
                    precipitation_in: resolvedWeather.precipitationIn,
                    rain_in: resolvedWeather.rainIn,
                    peak_precip_probability: resolvedWeather.peakPrecipProbability,
                    peak_precip_time: resolvedWeather.peakPrecipTimeLabel,
                    forecast_later_wet: resolvedWeather.forecastLaterWet,
                    later_wet_condition: resolvedWeather.laterWetCondition,
                    rest_of_day_summary: resolvedWeather.restOfDaySummary,
                    weather_code: resolvedWeather.weatherCode,
                    location: resolvedWeather.resolvedName,
                  }
                : null,
            excluded_signatures: excludedSignatures,
            pinned_item_ids: activePinnedNumericIds.map(String),
            items: eligibleItems,
            profile: {
              sizing_targets: profile.sizing_targets,
              style_profile: profile.style_profile,
            },
          }),
        });
        const payload = await readApiJson(res, 'Could not generate an outfit right now.');
        const outfit = payload.outfit as GeneratedOutfit;
        setOutfitMeta(outfit);
        setOutfitSelectedIds(outfit.selected_item_ids ?? []);
        if (activeTabRef.current !== 'outfit') {
          setCompletedDots((prev) => ({ ...prev, outfit: true }));
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setOutfitError(err instanceof Error ? err.message : 'Network error generating outfit.');
      } finally {
        if (outfitAbortRef.current === controller) outfitAbortRef.current = null;
        setGeneratingOutfit(false);
      }
    },
    [
      isDemoMode,
      wardrobe.items,
      outfitPinnedItemIds,
      profile,
      useLocalWeather,
      hasSavedLocation,
      savedCity,
      savedState,
      savedLocationKey,
      localWeather,
      showToast,
    ]
  );

  const handleRandomOutfit = useCallback((includeUnavailable: boolean = false) => {
    setOutfitError(null);
    setStylePreview(null);
    setBuiltFeedback(null);
    setBuiltFeedbackError(null);
    const pinnedSet = new Set(outfitPinnedItemIds);
    const pinnedItems = wardrobe.items.filter((it) => pinnedSet.has(String(it.item_id)));
    const pool = includeUnavailable
      ? wardrobe.items
      : wardrobe.items.filter((it) => !it.unavailable);
    const ids = pickRandomOutfit(pool, outfitConstraints, outfitSelectedIds, pinnedItems);
    setOutfitSelectedIds(ids);
    setOutfitMeta({
      title: 'Random Combination',
      setting_mood: 'casual_day',
      selected_item_ids: ids,
      rationale:
        pinnedItems.length > 0
          ? 'Locked your pinned pieces and rolled the remaining slots at random honoring active category rules.'
          : 'Pulled at random from your closet honoring the active category rules.',
    });
  }, [wardrobe.items, outfitConstraints, outfitSelectedIds, outfitPinnedItemIds]);

  const handleToggleOutfitPin = useCallback((itemId: number) => {
    const idStr = String(itemId);
    setOutfitPinnedItemIds((prev) =>
      prev.includes(idStr) ? prev.filter((x) => x !== idStr) : [...prev, idStr]
    );
  }, []);

  const handleClearOutfitPins = useCallback(() => {
    setOutfitPinnedItemIds([]);
  }, []);

  const handleClearOutfit = useCallback(() => {
    setOutfitSelectedIds([]);
    setOutfitPinnedItemIds([]);
    setOutfitMeta(null);
    setStylePreview(null);
    setBuiltFeedback(null);
    setBuiltFeedbackError(null);
  }, []);

  const handleCreateSavedOutfit = useCallback(
    (draft: ManualOutfitDraft) => {
      const cleanIds = normalizeOutfitItemIds(draft.itemIds);
      const nowIso = new Date().toISOString();
      const nextOutfit: SavedOutfit = {
        id: `outfit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: draft.name.trim() || 'Untitled Outfit',
        itemIds: cleanIds,
        signature: computeOutfitSignature(cleanIds),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const existing = profileRef.current.savedOutfits ?? [];
      handleSaveProfile({
        ...profileRef.current,
        savedOutfits: [nextOutfit, ...existing],
      });
      showToast(isDemoMode ? 'Saved outfit (demo only)' : 'Saved outfit');
    },
    [handleSaveProfile, isDemoMode, showToast]
  );

  const handleUpdateSavedOutfit = useCallback(
    (outfitId: string, draft: ManualOutfitDraft) => {
      const cleanIds = normalizeOutfitItemIds(draft.itemIds);
      const nowIso = new Date().toISOString();
      const existing = profileRef.current.savedOutfits ?? [];
      const nextSaved = existing.map((o) =>
        o.id === outfitId
          ? {
              ...o,
              name: draft.name.trim() || 'Untitled Outfit',
              itemIds: cleanIds,
              signature: computeOutfitSignature(cleanIds),
              updatedAt: nowIso,
            }
          : o
      );
      handleSaveProfile({
        ...profileRef.current,
        savedOutfits: nextSaved,
      });
      showToast(isDemoMode ? 'Updated saved outfit (demo only)' : 'Updated saved outfit');
    },
    [handleSaveProfile, isDemoMode, showToast]
  );

  const handleDeleteSavedOutfit = useCallback(
    (outfitId: string) => {
      const existing = profileRef.current.savedOutfits ?? [];
      handleSaveProfile({
        ...profileRef.current,
        savedOutfits: existing.filter((o) => o.id !== outfitId),
      });
      showToast(isDemoMode ? 'Deleted saved outfit (demo only)' : 'Deleted saved outfit');
    },
    [handleSaveProfile, isDemoMode, showToast]
  );

  const handleSaveTrip = useCallback(
    (trip: Trip) => {
      const existing = profileRef.current.trips ?? [];
      const idx = existing.findIndex((t) => t.id === trip.id);
      const nextTrips =
        idx >= 0
          ? existing.map((t, i) => (i === idx ? trip : t))
          : [trip, ...existing];
      handleSaveProfile({
        ...profileRef.current,
        trips: nextTrips,
      });
      showToast(isDemoMode ? 'Saved trip (demo only)' : 'Saved trip');
    },
    [handleSaveProfile, isDemoMode, showToast]
  );

  const handleDeleteTrip = useCallback(
    (tripId: string) => {
      const existing = profileRef.current.trips ?? [];
      handleSaveProfile({
        ...profileRef.current,
        trips: existing.filter((t) => t.id !== tripId),
      });
      showToast(isDemoMode ? 'Deleted trip (demo only)' : 'Deleted trip');
    },
    [handleSaveProfile, isDemoMode, showToast]
  );

  const handleSaveTripOutfitToSavedOutfits = useCallback(
    (name: string, itemIds: number[]) => {
      const cleanIds = normalizeOutfitItemIds(itemIds);
      if (cleanIds.length === 0) return;
      const sig = computeOutfitSignature(cleanIds);
      const existing = profileRef.current.savedOutfits ?? [];
      if (existing.some((o) => (o.signature || computeOutfitSignature(o.itemIds)) === sig)) {
        showToast('Already in Saved Outfits');
        return;
      }
      const nowIso = new Date().toISOString();
      const nextOutfit: SavedOutfit = {
        id: `outfit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: name.trim() || 'Trip Outfit',
        itemIds: cleanIds,
        signature: sig,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      handleSaveProfile({
        ...profileRef.current,
        savedOutfits: [nextOutfit, ...existing],
      });
      showToast(isDemoMode ? 'Saved to Saved Outfits (demo only)' : 'Saved to Saved Outfits');
    },
    [handleSaveProfile, isDemoMode, showToast]
  );

  const handleReorderSavedOutfits = useCallback(
    (orderedIds: string[]) => {
      const existing = profileRef.current.savedOutfits ?? [];
      const byId = new Map(existing.map((o) => [o.id, o]));
      const reordered: SavedOutfit[] = [];
      for (const id of orderedIds) {
        const match = byId.get(id);
        if (match) {
          reordered.push(match);
          byId.delete(id);
        }
      }
      for (const leftover of byId.values()) {
        reordered.push(leftover);
      }
      handleSaveProfile({
        ...profileRef.current,
        savedOutfits: reordered,
      });
    },
    [handleSaveProfile]
  );

  const handleLoadSavedOutfit = useCallback((outfit: SavedOutfit) => {
    setOutfitError(null);
    setStylePreview(null);
    setBuiltFeedback(null);
    setBuiltFeedbackError(null);
    setOutfitSelectedIds(outfit.itemIds);
    setOutfitPinnedItemIds((prev) => {
      const nextSet = new Set(outfit.itemIds.map(String));
      return prev.filter((id) => nextSet.has(id));
    });
    setOutfitMeta({
      title: outfit.name,
      setting_mood: 'casual_day',
      selected_item_ids: outfit.itemIds,
      rationale: 'Loaded from Saved Outfits.',
    });
  }, []);

  const requestOutfitFeedback = useCallback(
    async (
      items: WardrobeItem[],
      meta?: { outfitName?: string; occasion?: string; note?: string }
    ): Promise<string> => {
      if (isDemoMode) {
        const demoText = buildDemoOutfitFeedback(
          items,
          meta?.occasion,
          meta?.note,
          profileRef.current.style_profile
        );
        showToast('Sample preview (Demo Mode)');
        return demoText;
      }

      const res = await fetch('/api/outfit/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          outfitName: meta?.outfitName,
          occasion: meta?.occasion,
          note: meta?.note,
          items: items.map(compactItemForFeedback),
          styleProfile: profileRef.current.style_profile,
        }),
      });
      const payload = await readApiJson(res, 'Could not get AI feedback right now.');
      const text = typeof payload.feedback === 'string' ? payload.feedback.trim() : '';
      if (!text) {
        throw new Error('No feedback returned from AI.');
      }
      return text;
    },
    [isDemoMode, showToast]
  );

  const handleAskBuiltFeedback = useCallback(async () => {
    const byId = new Map(wardrobe.items.map((it) => [it.item_id, it]));
    const selectedItems = outfitSelectedIds
      .map((id) => byId.get(id))
      .filter((it): it is WardrobeItem => Boolean(it));
    if (selectedItems.length === 0) return;

    setBuiltFeedbackLoading(true);
    setBuiltFeedbackError(null);
    try {
      const feedback = await requestOutfitFeedback(selectedItems, {
        outfitName: outfitMeta?.title,
        occasion: outfitSituation,
        note: outfitPrompt,
      });
      setBuiltFeedback(feedback);
    } catch (err) {
      setBuiltFeedbackError(
        err instanceof Error ? err.message : 'Could not get AI feedback right now.'
      );
    } finally {
      setBuiltFeedbackLoading(false);
    }
  }, [
    wardrobe.items,
    outfitSelectedIds,
    requestOutfitFeedback,
    outfitMeta?.title,
    outfitSituation,
    outfitPrompt,
  ]);

  const handleAskSavedOutfitFeedback = useCallback(
    async (outfitId: string) => {
      const existing = profileRef.current.savedOutfits ?? [];
      const target = existing.find((o) => o.id === outfitId);
      if (!target) return;
      const byId = new Map(wardrobe.items.map((it) => [it.item_id, it]));
      const items = target.itemIds
        .map((id) => byId.get(id))
        .filter((it): it is WardrobeItem => Boolean(it));
      if (items.length === 0) {
        throw new Error('Add at least one existing closet item to this outfit first.');
      }

      const feedback = await requestOutfitFeedback(items, {
        outfitName: target.name,
      });

      const latestSaved = profileRef.current.savedOutfits ?? [];
      const nowIso = new Date().toISOString();
      handleSaveProfile({
        ...profileRef.current,
        savedOutfits: latestSaved.map((o) =>
          o.id === outfitId ? { ...o, aiFeedback: feedback, updatedAt: nowIso } : o
        ),
      });
    },
    [wardrobe.items, requestOutfitFeedback, handleSaveProfile]
  );

  const handleClearSavedOutfitFeedback = useCallback(
    (outfitId: string) => {
      const latestSaved = profileRef.current.savedOutfits ?? [];
      const nowIso = new Date().toISOString();
      handleSaveProfile({
        ...profileRef.current,
        savedOutfits: latestSaved.map((o) => {
          if (o.id !== outfitId) return o;
          const copy = { ...o, updatedAt: nowIso };
          delete copy.aiFeedback;
          return copy;
        }),
      });
    },
    [handleSaveProfile]
  );

  const handleGenerateTryOn = useCallback(async () => {
    const byId = new Map(wardrobe.items.map((it) => [it.item_id, it]));
    const selectedItems = outfitSelectedIds
      .map((id) => byId.get(id))
      .filter((it): it is WardrobeItem => Boolean(it));

    if (selectedItems.length === 0) {
      setOutfitError('Select at least one garment on Make an Outfit before generating a preview.');
      return;
    }

    if (isDemoMode) {
      setOutfitError(null);
      setStylePreview(buildDemoStylePreview(selectedItems, outfitSituation, outfitWeather));
      showToast('Sample preview (Demo Mode)');
      return;
    }

    setGeneratingTryOn(true);
    setOutfitError(null);
    try {
      const res = await fetch('/api/outfit/style-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          selectedItems: selectedItems.map((it) => {
            const out: Record<string, unknown> = {
              label: formatItemLabel(it),
              category: it.category,
              subcategory: it.subcategory,
              color_family: it.color_family,
            };
            if (it.color_note.trim()) out.color_note = it.color_note.trim();
            if (it.tag_size.trim()) out.tag_size = it.tag_size.trim();
            if (it.materials.length > 0) out.materials = it.materials;
            return out;
          }),
          profile: {
            body: profile.body,
            sizing_targets: profile.sizing_targets,
          },
          prompt: outfitPrompt,
        }),
      });
      const payload = await readApiJson(res, 'Could not generate styling preview.');
      if (payload.preview) {
        setStylePreview(payload.preview as StylingPreview);
        if (activeTabRef.current !== 'outfit') {
          setCompletedDots((prev) => ({ ...prev, outfit: true }));
        }
      }
    } catch (err) {
      setOutfitError(err instanceof Error ? err.message : 'Network error generating styling preview.');
    } finally {
      setGeneratingTryOn(false);
    }
  }, [isDemoMode, wardrobe.items, outfitSelectedIds, outfitSituation, outfitWeather, profile, outfitPrompt, showToast]);

  const handleRefreshWardrobeRecs = useCallback(
    async (overrideItems?: WardrobeItem[], overrideProfile?: ProfileData) => {
      if (isDemoMode) {
        setDiscoverError(null);
        setWardrobeSummary(DEMO_WARDROBE_SUMMARY);
        setWardrobeRecs(DEMO_WARDROBE_RECS);
        showToast('Sample preview (Demo Mode)');
        return;
      }
      const targetItems = overrideItems ?? wardrobe.items;
      const targetProfile = overrideProfile ?? profile;
      setRefreshingWardrobe(true);
      setDiscoverError(null);
      try {
        const res = await fetch('/api/discover/recommend', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'wardrobe',
            count: recCount,
            minPrice,
            maxPrice,
            category: discoverCategory,
            hideInWishlist,
            query: 'Identify the highest-impact gaps or upgrades based on my current closet.',
            items: targetItems.map(compactItemForDiscover),
            profile: compactProfileForDiscover(targetProfile),
            conversation: [],
            existingRecommendations: [],
          }),
        });
        const payload = await readApiJson(res, 'Could not refresh wardrobe recommendations.');
        if (
          payload.wardrobe_summary &&
          typeof payload.wardrobe_summary.have === 'string' &&
          typeof payload.wardrobe_summary.missing === 'string'
        ) {
          setWardrobeSummary({
            have: payload.wardrobe_summary.have.trim(),
            missing: payload.wardrobe_summary.missing.trim(),
          });
        }
        if (Array.isArray(payload.recommendations) && payload.recommendations.length > 0) {
          const incoming = payload.recommendations as DiscoveryRecommendation[];
          setWardrobeRecs(
            incoming.map((r, i) => ({
              ...r,
              id: r.id ? `${r.id}_${Date.now()}_${i}` : `w_${Date.now()}_${i}`,
            }))
          );
        }
        if (activeTabRef.current !== 'discover') {
          setCompletedDots((prev) => ({ ...prev, discover: true }));
        }
      } catch (err) {
        setDiscoverError(err instanceof Error ? err.message : 'Network error refreshing recommendations.');
      } finally {
        setRefreshingWardrobe(false);
      }
    },
    [isDemoMode, recCount, minPrice, maxPrice, discoverCategory, hideInWishlist, wardrobe.items, profile, showToast]
  );

  useEffect(() => {
    if (isDemoMode) return;
    if (
      syncStatus === 'synced' &&
      wardrobe.items.length > 0 &&
      !autoLoadedDiscoverRef.current &&
      !refreshingWardrobe &&
      !wardrobeSummary &&
      wardrobeRecs.length === 0
    ) {
      autoLoadedDiscoverRef.current = true;
      void handleRefreshWardrobeRecs();
    }
  }, [
    isDemoMode,
    syncStatus,
    wardrobe.items.length,
    refreshingWardrobe,
    wardrobeSummary,
    wardrobeRecs.length,
    handleRefreshWardrobeRecs,
  ]);

  const refreshFromDrive = useCallback(
    async ({
      silent = false,
      refreshRecs = false,
      bypassImageCache = !silent,
    }: {
      silent?: boolean;
      refreshRecs?: boolean;
      bypassImageCache?: boolean;
    } = {}) => {
      if (isDemoMode) {
        if (!silent) showToast('Google Drive sync is disabled in Demo Mode');
        return;
      }
      const activeUser = user;
      if (!activeUser) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (!silent) showToast('Offline — reconnect to sync with Google Drive');
        return;
      }
      if (drivePullInFlightRef.current) return;
      if (activeDriveWritesRef.current > 0) {
        if (!silent) showToast('Saving local changes — try syncing again in a moment');
        return;
      }

      let activeToken = await resolveActiveDriveToken();
      if (!activeToken) {
        if (!silent) {
          showToast('Google Drive session expired — tap Reconnect Drive to sync');
        }
        return;
      }

      const hasPendingWrites =
        profileSyncRef.current.pending !== null || wardrobeSyncRef.current.pending !== null;

      if (hasPendingWrites) {
        if (!silent) setManualSyncing(true);
        const flushed = await flushPendingDriveWrites();
        if (!flushed) {
          if (!silent) setManualSyncing(false);
          return;
        }
      } else if (silent && Date.now() - lastDriveSyncAtRef.current < 30_000) {
        return;
      }

      drivePullInFlightRef.current = true;
      if (!silent) {
        setManualSyncing(true);
        setSyncStatus('syncing');
      }

      let nextProfileForRecs = profileRef.current;
      let nextWardrobeForRecs = wardrobeRef.current;
      let syncedOk = false;

      try {
        let hydrated;
        try {
          hydrated = await syncClosetFromDrive(activeToken, {
            folders: driveFoldersRef.current,
            profileFileId: profileFileIdRef.current,
            wardrobeFileId: wardrobeFileIdRef.current,
          });
        } catch (firstErr) {
          if (firstErr instanceof DriveAuthError) {
            const renewed = await resolveActiveDriveToken({ forceRefresh: true });
            if (!renewed) {
              handleDriveAuthError({ silent });
              return;
            }
            activeToken = renewed;
            hydrated = await syncClosetFromDrive(activeToken, {
              folders: driveFoldersRef.current,
              profileFileId: profileFileIdRef.current,
              wardrobeFileId: wardrobeFileIdRef.current,
            });
          } else {
            throw firstErr;
          }
        }

        driveSyncedUidRef.current = activeUser.uid;
        lastDriveSyncAtRef.current = Date.now();
        driveFoldersRef.current = hydrated.folders;
        profileFileIdRef.current = hydrated.profileFileId;
        wardrobeFileIdRef.current = hydrated.wardrobeFileId;

        const profileChanged =
          JSON.stringify({ ...hydrated.profile, updated_at: '' }) !==
          JSON.stringify({ ...profileRef.current, updated_at: '' });
        const wardrobeChanged =
          JSON.stringify({ ...hydrated.wardrobe, updated_at: '' }) !==
          JSON.stringify({ ...wardrobeRef.current, updated_at: '' });

        if (profileChanged || !silent) {
          const savedProfile = saveCachedProfile(activeUser.uid, hydrated.profile);
          profileRef.current = savedProfile;
          setProfile(savedProfile);
          nextProfileForRecs = savedProfile;
        }
        if (wardrobeChanged || !silent) {
          const savedWardrobe = saveCachedWardrobe(activeUser.uid, hydrated.wardrobe);
          wardrobeRef.current = savedWardrobe;
          setWardrobe(savedWardrobe);
          nextWardrobeForRecs = savedWardrobe;
        }

        await syncDriveImages(activeToken, hydrated.imageFileIds, {
          bypassCache: bypassImageCache,
          folders: hydrated.folders,
        });
        setSyncStatus('synced');
        setSyncError(null);
        syncedOk = true;

        if (!silent) {
          showToast('Synced with Google Drive');
        } else if (profileChanged || wardrobeChanged) {
          showToast('Updated from Google Drive');
        }
      } catch (err) {
        if (err instanceof DriveAuthError) {
          handleDriveAuthError({ silent });
          return;
        }
        if (!silent) {
          reportDriveError(err, 'Could not sync with Google Drive.');
        }
      } finally {
        drivePullInFlightRef.current = false;
        if (!silent) {
          setManualSyncing(false);
        }
      }

      if (syncedOk && refreshRecs) {
        if (nextWardrobeForRecs.items.length > 0) {
          autoLoadedDiscoverRef.current = true;
          await handleRefreshWardrobeRecs(nextWardrobeForRecs.items, nextProfileForRecs);
        } else {
          autoLoadedDiscoverRef.current = false;
          setWardrobeRecs([]);
          setWardrobeSummary(null);
        }
      }
    },
    [
      user,
      syncDriveImages,
      flushPendingDriveWrites,
      handleDriveAuthError,
      handleRefreshWardrobeRecs,
      reportDriveError,
      resolveActiveDriveToken,
      showToast,
    ]
  );

  const handleReconnectDrive = useCallback(async () => {
    setReconnectingDrive(true);
    try {
      const { user: reconnectedUser, accessToken } = await reconnectDrive();
      setUser(reconnectedUser);
      tokenRef.current = accessToken;
      setToken(accessToken);
      setDriveNeedsReconnect(false);
      setSyncError(null);
      await refreshFromDrive({ silent: false, refreshRecs: false });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not reconnect Google Drive. Please try again.';
      showToast(msg);
    } finally {
      setReconnectingDrive(false);
    }
  }, [user, refreshFromDrive, showToast]);

  useEffect(() => {
    if (!user || isDemoMode) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshFromDrive({ silent: true, refreshRecs: false });
      }
    };
    const onFocus = () => {
      void refreshFromDrive({ silent: true, refreshRecs: false });
    };
    const onOnline = () => {
      if (
        profileSyncRef.current.pending !== null ||
        wardrobeSyncRef.current.pending !== null
      ) {
        void flushPendingDriveWrites().then((ok) => {
          if (ok) showToast('Synced queued changes to Google Drive');
        });
      } else {
        void refreshFromDrive({ silent: true, refreshRecs: false });
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
    };
  }, [user, refreshFromDrive, flushPendingDriveWrites, showToast]);

  const handleDiscoverSendQuery = useCallback(
    async (
      trimmed: string,
      attachment?: { base64: string; mimeType: 'image/webp' | 'image/jpeg'; dataUrl: string } | null
    ) => {
      if (!trimmed && !attachment) return;
      setDiscoverLoading(true);
      setDiscoverError(null);

      const userText = trimmed || 'Should I buy this?';
      const userMsg: DiscoveryMessage = {
        id: `msg_${Date.now()}_u`,
        role: 'user',
        text: userText,
        created_at: new Date().toISOString(),
        ...(attachment ? { image_data_url: attachment.dataUrl } : {}),
      };
      const nextHistory = [...discoverMessages, userMsg];
      setDiscoverMessages(nextHistory);
      setDiscoverQuery('');

      if (isDemoMode) {
        setDiscoverMessages((prev) => [
          ...prev,
          {
            id: `msg_${Date.now()}_a`,
            role: 'assistant',
            text: DEMO_SAMPLE_BUY_CHECK.summary,
            created_at: new Date().toISOString(),
            buy_check: DEMO_SAMPLE_BUY_CHECK,
          },
        ]);
        setDiscoverLoading(false);
        showToast('Sample preview (Demo Mode)');
        return;
      }

      try {
        const res = await fetch('/api/discover/recommend', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'prompt',
            count: recCount,
            minPrice,
            maxPrice,
            category: discoverCategory,
            hideInWishlist,
            query: trimmed,
            items: wardrobe.items.map(compactItemForDiscover),
            profile: compactProfileForDiscover(profile),
            conversation: nextHistory.map((m) => ({
              role: m.role,
              text: m.buy_check
                ? `[${m.buy_check.verdict}: ${m.buy_check.item_guess}] ${m.buy_check.summary} Overlap: ${m.buy_check.overlap} Gap fit: ${m.buy_check.gap_fit}${m.buy_check.pairings.length ? ` Pairs with: ${m.buy_check.pairings.join(', ')}` : ''}`
                : m.image_data_url
                  ? `[Photo attached] ${m.text}`
                  : m.text,
            })),
            existingRecommendations: [...wardrobeRecs, ...promptRecs].map((r) => r.label),
            ...(attachment
              ? { imageBase64: attachment.base64, imageMimeType: attachment.mimeType }
              : {}),
          }),
        });
        const payload = await readApiJson(res, 'Could not fetch recommendations.');

        const buyCheck =
          payload.buy_check &&
          (payload.buy_check.verdict === 'Buy' ||
            payload.buy_check.verdict === 'Maybe' ||
            payload.buy_check.verdict === 'Skip')
            ? ({
                verdict: payload.buy_check.verdict,
                item_guess: String(payload.buy_check.item_guess ?? '').trim(),
                summary: String(payload.buy_check.summary ?? '').trim(),
                overlap: String(payload.buy_check.overlap ?? '').trim(),
                gap_fit: String(payload.buy_check.gap_fit ?? '').trim(),
                pairings: Array.isArray(payload.buy_check.pairings)
                  ? payload.buy_check.pairings.map((p: unknown) => String(p).trim()).filter(Boolean)
                  : [],
              } satisfies BuyCheckVerdict)
            : undefined;
        const replyText =
          typeof payload.assistant_reply === 'string' ? payload.assistant_reply.trim() : '';

        if (replyText || buyCheck) {
          setDiscoverMessages((prev) => [
            ...prev,
            {
              id: `msg_${Date.now()}_a`,
              role: 'assistant',
              text: replyText || buyCheck?.summary || '',
              created_at: new Date().toISOString(),
              ...(buyCheck ? { buy_check: buyCheck } : {}),
            },
          ]);
        }

        if (Array.isArray(payload.recommendations) && payload.recommendations.length > 0) {
          const incoming = payload.recommendations as DiscoveryRecommendation[];
          setPromptRecs(
            incoming.map((r, i) => ({
              ...r,
              id: r.id ? `${r.id}_${Date.now()}_${i}` : `p_${Date.now()}_${i}`,
            }))
          );
        }

        if (activeTabRef.current !== 'discover') {
          setCompletedDots((prev) => ({ ...prev, discover: true }));
        }
      } catch (err) {
        setDiscoverError(err instanceof Error ? err.message : 'Network error loading recommendations.');
      } finally {
        setDiscoverLoading(false);
      }
    },
    [
      isDemoMode,
      discoverMessages,
      recCount,
      minPrice,
      maxPrice,
      discoverCategory,
      hideInWishlist,
      wardrobe.items,
      profile,
      wardrobeRecs,
      promptRecs,
      showToast,
    ]
  );

  const handleClearChat = useCallback(() => {
    setDiscoverMessages([]);
    setDiscoverError(null);
    showToast('Started a fresh chat');
  }, [showToast]);

  const isTabBusy = (id: AppTab) => {
    if (id === 'outfit') return generatingOutfit || generatingTryOn;
    if (id === 'trip') return generatingTrip;
    if (id === 'discover') return discoverLoading || refreshingWardrobe;
    return false;
  };

  if (isCheckingAuth) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-app text-secondary">
        <Loader2 className="h-6 w-6 animate-spin text-accent" aria-hidden="true" />
        <p className="text-sm font-medium">Loading Virtual Closet...</p>
      </div>
    );
  }

  if (!isDemoMode && (!ownerAuthenticated || needsAuth || !user)) {
    return (
      <GoogleSignInScreen
        onUnlock={(passcode) => void handleUnlockOwner(passcode)}
        onTryDemo={handleEnterDemo}
        isSigningIn={isSigningIn}
        notice={authNotice}
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-app text-primary lg:h-screen lg:overflow-hidden">
      {/* Fixed Header pinned strictly to top */}
      <header className="fixed inset-x-0 top-0 z-30 border-b border-subtle bg-app/95 pt-safe backdrop-blur-md">
        {isDemoMode && (
          <div className="flex h-9 items-center justify-between gap-2 border-b border-strong bg-surface-hover px-4 text-xs text-primary sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-2">
              <span className="inline-flex shrink-0 items-center rounded bg-accent px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent-text">
                Demo Mode
              </span>
              <span className="truncate text-[11px] text-secondary sm:text-xs">
                Temporary in-memory closet · Drive &amp; live AI disabled
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  loadDemoData();
                  showToast('Demo wardrobe reset');
                }}
                className="inline-flex h-6 shrink-0 items-center rounded-md border border-strong bg-surface px-2.5 text-[11px] font-medium text-primary transition-colors hover:border-accent hover:text-accent cursor-pointer whitespace-nowrap"
              >
                Reset Demo
              </button>
              <button
                type="button"
                onClick={handleExitDemo}
                className="inline-flex h-6 shrink-0 items-center rounded-md border border-strong bg-surface px-2.5 text-[11px] font-medium text-primary transition-colors hover:border-accent hover:text-accent cursor-pointer whitespace-nowrap"
              >
                Exit Demo
              </button>
            </div>
          </div>
        )}
        <div className="mx-auto flex h-[52px] max-w-[1440px] items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6 lg:h-[64px] lg:gap-8 lg:px-8">
          <button
            type="button"
            onClick={() => switchTab('closet')}
            className="font-display inline-flex min-h-[44px] items-center gap-2.5 text-lg font-semibold tracking-tight text-primary whitespace-nowrap shrink-0 cursor-pointer md:min-h-0 lg:text-xl"
          >
            <img
              src="/pwa-192x192.png"
              alt=""
              aria-hidden="true"
              className="h-7 w-7 shrink-0 rounded-lg shadow-[0_1px_3px_rgba(30,32,34,0.18)] lg:h-8 lg:w-8"
            />
            <span>Virtual Closet</span>
          </button>

          <nav aria-label="Primary navigation" className="hidden items-center gap-2 md:flex">
            {NAV_ITEMS.map(({ id, label }) => {
              const active = activeTab === id;
              const busy = isTabBusy(id);
              const doneDot = Boolean(completedDots[id]) && !active;

              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => switchTab(id)}
                  className={`relative inline-flex items-center justify-center rounded-lg px-5 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-active text-primary'
                      : 'text-secondary hover:bg-surface-hover hover:text-primary'
                  }`}
                >
                  <span>{label}</span>
                  {busy && (
                    <Loader2
                      className="absolute top-1/2 right-1.5 h-3 w-3 -translate-y-1/2 animate-spin text-accent"
                      aria-label="Prompt running"
                    />
                  )}
                  {!busy && doneDot && (
                    <span
                      aria-label="Prompt completed"
                      className="absolute top-1/2 right-2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-accent"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center justify-end gap-2 md:min-w-[80px]">
            {isDemoMode ? (
              <button
                type="button"
                disabled
                title="Google Drive Sync — Not available in Demo Mode"
                aria-label="Google Drive Sync — Not available in Demo Mode"
                className="inline-flex min-h-[40px] cursor-not-allowed items-center gap-1.5 rounded-lg border border-subtle bg-recessed px-2.5 py-1.5 text-xs font-medium text-muted whitespace-nowrap shrink-0 md:min-h-[34px] md:px-3"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sync off</span>
              </button>
            ) : driveNeedsReconnect || !token ? (
              <button
                type="button"
                onClick={() => void handleReconnectDrive()}
                disabled={reconnectingDrive}
                title="Google Drive token expired — reconnect to sync with Google Drive"
                aria-label="Reconnect Google Drive"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-warning-border bg-warning-bg px-2.5 py-1.5 text-xs font-medium text-warning-text transition-colors hover:bg-warning-bg disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer md:min-h-[34px] md:px-3"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${reconnectingDrive ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{reconnectingDrive ? 'Reconnecting...' : 'Reconnect Drive'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  void refreshFromDrive({
                    silent: false,
                    refreshRecs: true,
                    bypassImageCache: true,
                  })
                }
                disabled={manualSyncing}
                title="Sync Profile, Closet, and Recommendations with Google Drive"
                aria-label="Sync with Google Drive"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-strong bg-surface px-2.5 py-1.5 text-xs font-medium text-primary transition-colors hover:border-primary disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer md:min-h-[34px] md:px-3"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${
                    manualSyncing || syncStatus === 'syncing' ? 'animate-spin text-accent' : ''
                  }`}
                  aria-hidden="true"
                />
                <span>{manualSyncing ? 'Syncing...' : 'Sync'}</span>
              </button>
            )}
            <ThemeDropdown theme={theme} onSelectTheme={setTheme} />
            <PWAInstallButton variant="header" />
          </div>
        </div>
      </header>

      {/* Main Content locked below fixed header */}
      <main
        className={`${
          isDemoMode ? 'pt-demo-mobile-header' : 'pt-mobile-header'
        } pb-mobile-nav flex min-h-0 flex-1 flex-col lg:overflow-hidden`}
      >
        {syncError && (
          <div
            role="alert"
            className="border-b border-danger-border bg-danger-bg px-4 py-2.5 text-xs text-danger-text sm:px-6 lg:px-8"
          >
            <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="break-words">{syncError.message}</span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {syncError.actionUrl && (
                  <a
                    href={syncError.actionUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-md bg-danger px-3 py-1 text-xs font-medium text-white hover:bg-danger-hover md:min-h-0 md:px-2.5 md:text-[11px]"
                  >
                    Enable Drive API
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (!user) return;
                    if (driveNeedsReconnect || !token) {
                      void handleReconnectDrive();
                    } else if (
                      profileSyncRef.current.pending !== null ||
                      wardrobeSyncRef.current.pending !== null
                    ) {
                      void refreshFromDrive({ silent: false, refreshRecs: false });
                    } else if (driveSyncedUidRef.current !== user.uid) {
                      void hydrateFromDrive(user, token);
                    } else {
                      void refreshFromDrive({ silent: false, refreshRecs: true });
                    }
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-md border border-danger/40 bg-surface px-3 py-1 text-xs font-medium text-danger-text hover:bg-danger-bg cursor-pointer md:min-h-0 md:px-2.5 md:text-[11px]"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  {driveNeedsReconnect || !token ? 'Reconnect Drive' : 'Retry'}
                </button>
                <button
                  type="button"
                  onClick={() => setSyncError(null)}
                  aria-label="Dismiss error"
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded p-1 hover:bg-danger-bg cursor-pointer md:min-h-0 md:min-w-0"
                >
                  <X className="h-4 w-4 md:h-3.5 md:w-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}
        {activeTab === 'profile' && (
          <ProfileTab
            profile={profile}
            wardrobe={wardrobe}
            images={images}
            imageVersions={imageVersions}
            imageCacheBustVersion={imageCacheBustVersion}
            userEmail={user?.email ?? null}
            syncStatus={syncStatus}
            onSaveProfile={handleSaveProfile}
            onUploadReferencePhoto={handleUploadReferencePhoto}
            onRemoveReferencePhoto={handleRemoveReferencePhoto}
            onSignOut={() => void handleSignOut()}
            onClearAllData={handleClearAllData}
            demoMode={isDemoMode}
          />
        )}
        {activeTab === 'closet' && (
          <ClosetTab
            wardrobe={wardrobe}
            images={images}
            imageVersions={imageVersions}
            imageCacheBustVersion={imageCacheBustVersion}
            onAddItem={handleAddItem}
            onAddMultipleItems={handleAddMultipleItems}
            onUpdateItem={handleUpdateItem}
            onUpdateItems={handleUpdateItems}
            onDuplicateItem={handleDuplicateItem}
            onReplaceItemPhoto={handleReplaceItemPhoto}
            onClearItemPhoto={handleClearItemPhoto}
            onDeleteItem={handleDeleteItem}
            demoMode={isDemoMode}
          />
        )}
        {activeTab === 'outfit' && (
          <OutfitBuilderTab
            profile={profile}
            wardrobe={wardrobe}
            images={images}
            imageVersions={imageVersions}
            imageCacheBustVersion={imageCacheBustVersion}
            prompt={outfitPrompt}
            onPromptChange={setOutfitPrompt}
            situation={outfitSituation}
            onSituationChange={setOutfitSituation}
            weather={outfitWeather}
            onWeatherChange={setOutfitWeather}
            useLocalWeather={useLocalWeather}
            onUseLocalWeatherChange={(next) => {
              setUseLocalWeather(next);
              if (!next) setWeatherNotice(null);
            }}
            localWeather={localWeather}
            weatherLoading={weatherLoading}
            weatherNotice={weatherNotice}
            hasSavedLocation={hasSavedLocation}
            constraints={outfitConstraints}
            onConstraintsChange={setOutfitConstraints}
            selectedIds={outfitSelectedIds}
            pinnedItemIds={outfitPinnedItemIds}
            onTogglePinItem={handleToggleOutfitPin}
            onClearPins={handleClearOutfitPins}
            onSelectedIdsChange={(nextIds) => {
              const nextSet = new Set(nextIds.map(String));
              setOutfitSelectedIds(nextIds);
              setOutfitPinnedItemIds((prev) => prev.filter((id) => nextSet.has(id)));
              setBuiltFeedback(null);
              setBuiltFeedbackError(null);
            }}
            generatedMeta={outfitMeta}
            stylePreview={stylePreview}
            generatingOutfit={generatingOutfit}
            generatingTryOn={generatingTryOn}
            errorMsg={outfitError}
            onRunGenerate={(p, c, w, s, m, inc) => void runOutfitGeneration(p, c, w, s, m, inc)}
            onCancelGenerate={handleCancelOutfit}
            onRandomOutfit={(inc) => handleRandomOutfit(inc)}
            onClearOutfit={handleClearOutfit}
            onGenerateTryOn={() => void handleGenerateTryOn()}
            savedOutfits={profile.savedOutfits ?? []}
            onCreateSavedOutfit={handleCreateSavedOutfit}
            onUpdateSavedOutfit={handleUpdateSavedOutfit}
            onDeleteSavedOutfit={handleDeleteSavedOutfit}
            onReorderSavedOutfits={handleReorderSavedOutfits}
            onLoadSavedOutfit={handleLoadSavedOutfit}
            builtFeedback={builtFeedback}
            builtFeedbackLoading={builtFeedbackLoading}
            builtFeedbackError={builtFeedbackError}
            onAskBuiltFeedback={() => void handleAskBuiltFeedback()}
            onClearBuiltFeedback={() => {
              setBuiltFeedback(null);
              setBuiltFeedbackError(null);
            }}
            onAskSavedOutfitFeedback={handleAskSavedOutfitFeedback}
            onClearSavedOutfitFeedback={handleClearSavedOutfitFeedback}
            demoMode={isDemoMode}
          />
        )}
        {activeTab === 'trip' && (
          <TripPlannerTab
            profile={profile}
            wardrobeItems={wardrobe.items}
            savedOutfits={profile.savedOutfits ?? []}
            trips={profile.trips ?? []}
            selectedTripId={selectedTripId}
            onSelectTripId={setSelectedTripId}
            images={images}
            imageVersions={imageVersions}
            imageCacheBustVersion={imageCacheBustVersion}
            generating={generatingTrip}
            onGeneratingChange={setGeneratingTrip}
            onSaveTrip={handleSaveTrip}
            onDeleteTrip={handleDeleteTrip}
            onSaveOutfitToSavedOutfits={handleSaveTripOutfitToSavedOutfits}
            onToast={showToast}
            demoMode={isDemoMode}
          />
        )}
        {activeTab === 'discover' && (
          <DiscoverTab
            profile={profile}
            wardrobeRecs={wardrobeRecs}
            wardrobeSummary={wardrobeSummary}
            promptRecs={promptRecs}
            recCount={recCount}
            onRecCountChange={setRecCount}
            minPrice={minPrice}
            maxPrice={maxPrice}
            onMinPriceChange={setMinPrice}
            onMaxPriceChange={setMaxPrice}
            categoryFilter={discoverCategory}
            onCategoryFilterChange={setDiscoverCategory}
            hideInWishlist={hideInWishlist}
            onHideInWishlistChange={setHideInWishlist}
            refreshingWardrobe={refreshingWardrobe}
            onRefreshWardrobe={() => void handleRefreshWardrobeRecs()}
            onClearWardrobeRecs={() => setWardrobeRecs([])}
            onClearPromptRecs={() => setPromptRecs([])}
            onDismissPromptRec={(id) => setPromptRecs((prev) => prev.filter((r) => r.id !== id))}
            messages={discoverMessages}
            onClearChat={handleClearChat}
            query={discoverQuery}
            onQueryChange={setDiscoverQuery}
            loading={discoverLoading}
            errorMsg={discoverError}
            onSendQuery={(q, attachment) => void handleDiscoverSendQuery(q, attachment)}
            onSaveProfile={handleSaveProfile}
            demoMode={isDemoMode}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid min-h-16 grid-cols-5 border-t border-subtle bg-surface/95 pt-1 pb-safe backdrop-blur-md md:hidden"
      >
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          const busy = isTabBusy(id);
          const doneDot = Boolean(completedDots[id]) && !active;
          const mobileLabel =
            label === 'Outfit Builder'
              ? 'Outfits'
              : label === 'Trip Planner'
                ? 'Trips'
                : label;

          return (
            <button
              key={id}
              type="button"
              onClick={() => switchTab(id)}
              className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 px-1 transition-colors cursor-pointer ${
                active ? 'bg-surface-hover text-accent' : 'text-secondary'
              }`}
            >
              <div className="relative">
                <Icon
                  className="h-[20px] w-[20px]"
                  strokeWidth={active ? 2.2 : 1.75}
                  aria-hidden="true"
                />
                {busy && (
                  <span
                    aria-label="Prompt running"
                    className="absolute -top-0.5 -right-1.5 h-2 w-2 rounded-full border border-accent border-t-transparent animate-spin"
                  />
                )}
                {!busy && doneDot && (
                  <span
                    aria-label="Prompt completed"
                    className="absolute -top-0.5 -right-1.5 h-2 w-2 rounded-full bg-accent"
                  />
                )}
              </div>
              <span className="max-w-full truncate text-[10px] font-medium tracking-tight">
                {mobileLabel}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Quiet Toast Feedback */}
      {toast && (
        <div
          role="status"
          className="animate-fade-settle bottom-above-nav fixed left-1/2 z-50 -translate-x-1/2 rounded-lg bg-btn-primary px-4 py-2 text-xs font-medium text-btn-primary-text shadow-md"
        >
          {toast}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
