import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  CloudRain,
  CloudSun,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { buildDemoTripOutfits, buildDemoTripPlan } from '../data/demoWardrobe';
import { readApiJson } from '../lib/api';
import {
  buildDemoTripWeather,
  fetchTripStopWeather,
  type TripStopWeather,
} from '../lib/weather';
import {
  CATEGORY_LABELS,
  CATEGORIES,
  computeOutfitSignature,
  formatItemLabel,
  formatMaterials,
  normalizeTripItemIds,
  type Category,
  type ProfileData,
  type SavedOutfit,
  type Trip,
  type TripStop,
  type TripSuggestedOutfit,
  type WardrobeItem,
} from '../types/closet';
import { GarmentThumbnail } from './GarmentThumbnail';
import { PinButton } from './PinButton';
import { TripPackingModal } from './TripPackingModal';

export interface TripPlannerTabProps {
  profile: ProfileData;
  wardrobeItems: WardrobeItem[];
  savedOutfits: SavedOutfit[];
  trips: Trip[];
  selectedTripId: string | null;
  onSelectTripId: (id: string | null) => void;
  images: Record<string, string>;
  imageVersions?: Record<string, number>;
  imageCacheBustVersion?: number;
  generating: boolean;
  onGeneratingChange: (value: boolean) => void;
  onSaveTrip: (trip: Trip) => void;
  onDeleteTrip: (tripId: string) => void;
  onSaveOutfitToSavedOutfits: (name: string, itemIds: number[]) => void;
  onToast: (message: string) => void;
  demoMode: boolean;
}

function createBlankTrip(): Trip {
  return {
    id: `trip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: '',
    stops: [{ location: '', startDate: '', endDate: '', notes: '' }],
    vibe: '',
    carryOnBags: 1,
    checkedBags: 0,
    packedItemIds: [],
    checkedItemIds: [],
    pinnedItemIds: [],
    packedQuantities: {},
    suggestedOutfits: [],
  };
}

function cloneTrip(trip: Trip): Trip {
  return {
    id: trip.id,
    name: trip.name,
    stops: trip.stops.length > 0
      ? trip.stops.map((s) => ({ ...s }))
      : [{ location: '', startDate: '', endDate: '', notes: '' }],
    ...(trip.vibe ? { vibe: trip.vibe } : {}),
    carryOnBags: trip.carryOnBags ?? 1,
    checkedBags: trip.checkedBags ?? 0,
    packedItemIds: [...trip.packedItemIds],
    checkedItemIds: [...trip.checkedItemIds],
    pinnedItemIds: [...(trip.pinnedItemIds ?? [])].filter((id) =>
      trip.packedItemIds.includes(id)
    ),
    packedQuantities: { ...(trip.packedQuantities ?? {}) },
    suggestedOutfits: trip.suggestedOutfits.map((o) => ({
      ...o,
      itemIds: [...o.itemIds],
    })),
  };
}

function serializeTripForDiff(t: Trip): string {
  return JSON.stringify({
    name: t.name.trim(),
    stops: t.stops.map((s) => ({
      location: s.location.trim(),
      startDate: s.startDate.trim(),
      endDate: s.endDate.trim(),
      notes: (s.notes ?? '').trim(),
    })),
    vibe: (t.vibe ?? '').trim(),
    carryOnBags: t.carryOnBags ?? 1,
    checkedBags: t.checkedBags ?? 0,
    packedItemIds: normalizeTripItemIds(t.packedItemIds),
    checkedItemIds: normalizeTripItemIds(t.checkedItemIds),
    pinnedItemIds: normalizeTripItemIds(t.pinnedItemIds ?? []),
    packedQuantities: t.packedQuantities ?? {},
    suggestedOutfits: t.suggestedOutfits.map((o) => ({
      dayLabel: o.dayLabel.trim(),
      note: (o.note ?? '').trim(),
      itemIds: normalizeTripItemIds(o.itemIds),
    })),
  });
}

function stopWeatherKey(stop: TripStop): string {
  return `${stop.location.trim().toLowerCase()}|${stop.startDate.trim()}|${stop.endDate.trim()}`;
}

interface PackingChecklistItemProps {
  idStr: string;
  item: WardrobeItem;
  isChecked: boolean;
  isPinned: boolean;
  packQty: number;
  ownedQty: number;
  images: Record<string, string>;
  imageVersions?: Record<string, number>;
  imageCacheBustVersion?: number;
  onToggleCheck: (idStr: string) => void;
  onTogglePin: (idStr: string) => void;
  onUpdateQuantity: (idStr: string, nextQty: number) => void;
}

function PackingChecklistItem({
  idStr,
  item,
  isChecked,
  isPinned,
  packQty,
  ownedQty,
  images,
  imageVersions = {},
  imageCacheBustVersion = 0,
  onToggleCheck,
  onTogglePin,
  onUpdateQuantity,
}: PackingChecklistItemProps) {
  const [expanded, setExpanded] = useState(false);
  const matSummary = formatMaterials(item.materials);

  return (
    <div
      className={`rounded-lg border transition-colors ${
        isPinned
          ? isChecked
            ? 'border-accent bg-accent-soft/75 ring-1 ring-accent/35'
            : 'border-accent bg-accent-soft/30 ring-1 ring-accent/35'
          : isChecked
            ? 'border-accent/40 bg-accent-soft/60'
            : 'border-subtle bg-recessed hover:border-strong hover:bg-surface-hover'
      }`}
    >
      <div className="flex min-h-[48px] items-center gap-2 px-2.5 py-2">
        {/* Checkbox target: only toggles when actually tapping the checkbox area */}
        <label
          htmlFor={`pack-chk-${idStr}`}
          className="flex h-8 w-8 shrink-0 items-center justify-center cursor-pointer"
        >
          <input
            id={`pack-chk-${idStr}`}
            type="checkbox"
            checked={isChecked}
            onChange={() => onToggleCheck(idStr)}
            className="h-4 w-4 rounded border-strong text-accent focus:ring-accent cursor-pointer"
          />
        </label>

        {/* Thumbnail: tap to toggle details */}
        <div
          onClick={() => setExpanded((prev) => !prev)}
          className="h-10 w-8 shrink-0 overflow-hidden rounded border border-subtle bg-surface cursor-pointer"
          title="Tap to see garment details"
        >
          <GarmentThumbnail
            src={item.image_file_id ? images[item.image_file_id] ?? null : null}
            version={
              item.image_file_id
                ? imageVersions[item.image_file_id] ?? imageCacheBustVersion
                : imageCacheBustVersion
            }
            alt={formatItemLabel(item)}
            category={item.category}
            subType={item.subcategory}
            colorFamily={item.color_family}
            className="h-full w-full"
            compact
          />
        </div>

        {/* Title & subtitle: tap to toggle details */}
        <div
          onClick={() => setExpanded((prev) => !prev)}
          className="min-w-0 flex-1 cursor-pointer select-none"
        >
          <p
            className={`truncate text-xs font-medium ${
              isChecked ? 'text-secondary line-through' : 'text-primary'
            }`}
          >
            {formatItemLabel(item)}
          </p>
          <p className="truncate text-[11px] text-muted">
            {[
              item.brand ? item.brand : null,
              item.tag_size ? `Size ${item.tag_size}` : null,
              item.unavailable ? 'Unavailable' : null,
            ]
              .filter(Boolean)
              .join(' · ') || item.subcategory}
          </p>
        </div>

        {/* Stepper, Pin button & Chevron arrow */}
        <div className="flex shrink-0 items-center gap-1 text-xs sm:gap-1.5">
          <div className="inline-flex items-center gap-0.5 rounded-lg border border-subtle bg-surface px-1 py-0.5 text-xs">
            <button
              type="button"
              disabled={packQty <= 1 || ownedQty <= 1}
              onClick={() => onUpdateQuantity(idStr, Math.max(1, packQty - 1))}
              className="flex h-5 w-5 items-center justify-center rounded text-secondary transition-colors hover:bg-surface-hover hover:text-primary disabled:cursor-not-allowed disabled:opacity-25 disabled:hover:bg-transparent disabled:hover:text-secondary cursor-pointer"
              aria-label={`Decrease pack quantity for ${formatItemLabel(item)}`}
              title={
                ownedQty <= 1
                  ? 'Only 1 owned in closet'
                  : packQty <= 1
                    ? 'Minimum 1'
                    : 'Decrease quantity'
              }
            >
              -
            </button>
            <span
              className="min-w-[18px] text-center font-mono-tabular font-semibold text-primary select-none"
              title={`Pack ${packQty} of ${ownedQty} owned`}
            >
              {packQty}
            </span>
            <button
              type="button"
              disabled={packQty >= ownedQty || ownedQty <= 1}
              onClick={() => onUpdateQuantity(idStr, Math.min(ownedQty, packQty + 1))}
              className="flex h-5 w-5 items-center justify-center rounded text-secondary transition-colors hover:bg-surface-hover hover:text-primary disabled:cursor-not-allowed disabled:opacity-25 disabled:hover:bg-transparent disabled:hover:text-secondary cursor-pointer"
              aria-label={`Increase pack quantity for ${formatItemLabel(item)}`}
              title={
                ownedQty <= 1
                  ? 'Only 1 owned in closet'
                  : packQty >= ownedQty
                    ? `Maximum owned (${ownedQty}) reached`
                    : 'Increase quantity'
              }
            >
              +
            </button>
          </div>

          <PinButton
            pinned={isPinned}
            onToggle={() => onTogglePin(idStr)}
            label={formatItemLabel(item)}
            size="sm"
          />

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            aria-label={
              expanded
                ? `Collapse details for ${formatItemLabel(item)}`
                : `Expand details for ${formatItemLabel(item)}`
            }
            title={expanded ? 'Collapse details' : 'Expand details'}
            className="flex h-7 w-7 items-center justify-center rounded-md text-secondary transition-colors hover:bg-surface hover:text-primary cursor-pointer"
          >
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Collapsible Details Drawer (like Discover tab) */}
      {expanded && (
        <div className="border-t border-subtle bg-surface/40 px-3 py-2.5 text-xs">
          {/* Full title displayed without truncation for mobile view */}
          <div className="mb-2 pb-1.5 border-b border-subtle/50">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
              Title
            </span>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
              <p className="text-xs font-semibold text-primary break-words">
                {formatItemLabel(item)}
              </p>
              {item.unavailable && (
                <span className="inline-flex items-center rounded bg-amber-500/10 px-1.5 py-0.2 text-[10px] font-medium text-amber-600 dark:text-amber-400">
                  Unavailable
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 sm:grid-cols-4">
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                Category
              </span>
              <p className="mt-0.5 text-primary">
                {CATEGORY_LABELS[item.category]} · {item.subcategory}
              </p>
            </div>
            {item.brand && (
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                  Brand
                </span>
                <p className="mt-0.5 text-primary">{item.brand}</p>
              </div>
            )}
            {item.tag_size && (
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                  Size
                </span>
                <p className="mt-0.5 font-mono-tabular text-primary">{item.tag_size}</p>
              </div>
            )}
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                Color
              </span>
              <p className="mt-0.5 capitalize text-primary">
                {item.color_family}
                {item.color_note ? ` (${item.color_note})` : ''}
              </p>
            </div>
          </div>

          {(matSummary || item.notes || (item.use_tags && item.use_tags.length > 0)) && (
            <div className="mt-2 flex flex-col gap-1 border-t border-subtle/60 pt-1.5 text-[11px] text-secondary">
              {matSummary && (
                <p>
                  <span className="font-medium text-muted">Materials: </span>
                  {matSummary}
                </p>
              )}
              {item.use_tags && item.use_tags.length > 0 && (
                <p>
                  <span className="font-medium text-muted">Tags: </span>
                  {item.use_tags.join(', ')}
                </p>
              )}
              {item.notes && (
                <p>
                  <span className="font-medium text-muted">Notes: </span>
                  {item.notes}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function TripPlannerTab({
  profile,
  wardrobeItems,
  savedOutfits,
  trips,
  selectedTripId,
  onSelectTripId,
  images,
  imageVersions = {},
  imageCacheBustVersion = 0,
  generating,
  onGeneratingChange,
  onSaveTrip,
  onDeleteTrip,
  onSaveOutfitToSavedOutfits,
  onToast,
  demoMode,
}: TripPlannerTabProps) {
  const resolveInitialTrip = (): Trip | null => {
    if (selectedTripId === '') return null; // User explicitly chose "New Trip" before switching tabs
    if (selectedTripId) {
      const found = trips.find((t) => t.id === selectedTripId);
      if (found) return found;
    }
    return trips[0] ?? null;
  };

  const initialTrip = resolveInitialTrip();
  const [draft, setDraft] = useState<Trip>(() =>
    initialTrip ? cloneTrip(initialTrip) : createBlankTrip()
  );
  const [savedSnapshot, setSavedSnapshot] = useState<string>(() =>
    serializeTripForDiff(initialTrip ? cloneTrip(initialTrip) : createBlankTrip())
  );
  const [includeUnavailable, setIncludeUnavailable] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [packingModalOpen, setPackingModalOpen] = useState(false);
  const [weatherByKey, setWeatherByKey] = useState<Record<string, TripStopWeather>>({});
  const [weatherLoadingKeys, setWeatherLoadingKeys] = useState<Record<string, boolean>>({});
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [refreshingOutfits, setRefreshingOutfits] = useState(false);
  const [outfitRefreshError, setOutfitRefreshError] = useState<string | null>(null);
  const [demoRefreshCount, setDemoRefreshCount] = useState(0);

  const weatherAbortRef = useRef<AbortController | null>(null);
  const tripNameInputRef = useRef<HTMLInputElement | null>(null);
  const knownTripIdsRef = useRef<Set<string>>(new Set(trips.map((t) => t.id)));

  // Persist initial auto-selection into App state once trips hydrate, and recover only if the selected trip disappears externally.
  useEffect(() => {
    const prevKnown = knownTripIdsRef.current;
    const currentIds = new Set(trips.map((t) => t.id));
    knownTripIdsRef.current = currentIds;

    if (selectedTripId === null && trips.length > 0) {
      const next = trips[0];
      onSelectTripId(next.id);
      const cloned = cloneTrip(next);
      setDraft(cloned);
      setSavedSnapshot(serializeTripForDiff(cloned));
      setConfirmDelete(false);
      return;
    }

    if (selectedTripId && prevKnown.has(selectedTripId) && !currentIds.has(selectedTripId)) {
      const next = trips[0];
      if (next) {
        onSelectTripId(next.id);
        const cloned = cloneTrip(next);
        setDraft(cloned);
        setSavedSnapshot(serializeTripForDiff(cloned));
      } else {
        onSelectTripId('');
        const blank = createBlankTrip();
        setDraft(blank);
        setSavedSnapshot(serializeTripForDiff(blank));
      }
      setConfirmDelete(false);
    }
  }, [trips, selectedTripId, onSelectTripId]);

  const effectiveSelectedId =
    selectedTripId === ''
      ? ''
      : selectedTripId && trips.some((t) => t.id === selectedTripId)
        ? selectedTripId
        : trips[0]?.id ?? '';

  const itemById = useMemo(() => {
    const map = new Map<string, WardrobeItem>();
    for (const item of wardrobeItems) {
      map.set(String(item.item_id), item);
    }
    return map;
  }, [wardrobeItems]);

  const savedSignatureSet = useMemo(() => {
    const set = new Set<string>();
    for (const outfit of savedOutfits) {
      const sig = outfit.signature || computeOutfitSignature(outfit.itemIds);
      if (sig) set.add(sig);
    }
    return set;
  }, [savedOutfits]);

  const isSavedTrip = useMemo(
    () => Boolean(effectiveSelectedId && trips.some((t) => t.id === effectiveSelectedId)),
    [effectiveSelectedId, trips]
  );

  const isDirty = useMemo(
    () => serializeTripForDiff(draft) !== savedSnapshot,
    [draft, savedSnapshot]
  );

  // Fetch per-stop weather summaries whenever stops change (debounced; mocked in Demo Mode)
  const stopsDependencyKey = useMemo(
    () =>
      draft.stops
        .map((s) => stopWeatherKey(s))
        .join(';;'),
    [draft.stops]
  );

  const loadWeatherForStops = useCallback(
    async (stops: TripStop[], force = false): Promise<TripStopWeather[]> => {
      const validStops = stops.filter((s) => s.location.trim() && s.startDate.trim());
      if (validStops.length === 0) return [];

      if (demoMode) {
        const demoResults = validStops.map((s) => buildDemoTripWeather(s));
        setWeatherByKey((prev) => {
          const next = { ...prev };
          for (let i = 0; i < validStops.length; i += 1) {
            next[stopWeatherKey(validStops[i])] = demoResults[i];
          }
          return next;
        });
        return demoResults;
      }

      if (weatherAbortRef.current) {
        weatherAbortRef.current.abort();
      }
      const controller = new AbortController();
      weatherAbortRef.current = controller;

      const results: TripStopWeather[] = [];
      const toFetch: Array<{ stop: TripStop; key: string; idx: number }> = [];

      validStops.forEach((stop, idx) => {
        const key = stopWeatherKey(stop);
        const existing = weatherByKey[key];
        if (!force && existing && existing.source !== 'demo') {
          results[idx] = existing;
        } else {
          toFetch.push({ stop, key, idx });
        }
      });

      if (toFetch.length > 0) {
        setWeatherLoadingKeys((prev) => {
          const next = { ...prev };
          for (const f of toFetch) next[f.key] = true;
          return next;
        });

        await Promise.all(
          toFetch.map(async ({ stop, key, idx }) => {
            const res = await fetchTripStopWeather(stop, controller.signal);
            results[idx] = res;
            if (!controller.signal.aborted) {
              setWeatherByKey((prev) => ({ ...prev, [key]: res }));
              setWeatherLoadingKeys((prev) => {
                const next = { ...prev };
                delete next[key];
                return next;
              });
            }
          })
        );
      }

      return results.filter(Boolean);
    },
    [demoMode, weatherByKey]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadWeatherForStops(draft.stops, false);
    }, 450);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopsDependencyKey, demoMode]);

  useEffect(() => {
    return () => {
      weatherAbortRef.current?.abort();
    };
  }, []);

  const handleSelectTrip = (id: string) => {
    const found = trips.find((t) => t.id === id);
    if (!found) return;
    onSelectTripId(found.id);
    const cloned = cloneTrip(found);
    setDraft(cloned);
    setSavedSnapshot(serializeTripForDiff(cloned));
    setConfirmDelete(false);
    setGenerateError(null);
    setOutfitRefreshError(null);
  };

  const handleNewTrip = () => {
    const blank = createBlankTrip();
    onSelectTripId('');
    setDraft(blank);
    setSavedSnapshot(serializeTripForDiff(blank));
    setConfirmDelete(false);
    setGenerateError(null);
    setOutfitRefreshError(null);
    setDemoRefreshCount(0);
    window.setTimeout(() => tripNameInputRef.current?.focus(), 0);
  };

  const handleSaveCurrentTrip = () => {
    const cleanStops: TripStop[] = draft.stops
      .map((s) => {
        const stopNotes = (s.notes ?? '').trim();
        return {
          location: s.location.trim(),
          startDate: s.startDate.trim(),
          endDate: s.endDate.trim() || s.startDate.trim(),
          ...(stopNotes ? { notes: stopNotes } : {}),
        };
      })
      .filter((s) => s.location || s.startDate || s.endDate || s.notes);

    const packedIds = normalizeTripItemIds(draft.packedItemIds);
    const checkedIds = normalizeTripItemIds(draft.checkedItemIds).filter((id) =>
      packedIds.includes(id)
    );
    const pinnedIds = normalizeTripItemIds(draft.pinnedItemIds ?? []).filter((id) =>
      packedIds.includes(id)
    );

    const cleanTrip: Trip = {
      id: draft.id || `trip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: draft.name.trim() || 'Untitled Trip',
      stops: cleanStops,
      ...(draft.vibe?.trim() ? { vibe: draft.vibe.trim() } : {}),
      carryOnBags: draft.carryOnBags ?? 1,
      checkedBags: draft.checkedBags ?? 0,
      packedItemIds: packedIds,
      checkedItemIds: checkedIds,
      ...(pinnedIds.length > 0 ? { pinnedItemIds: pinnedIds } : {}),
      packedQuantities: draft.packedQuantities ?? {},
      suggestedOutfits: draft.suggestedOutfits
        .map((o) => ({
          dayLabel: o.dayLabel.trim() || 'Trip Look',
          ...(o.note?.trim() ? { note: o.note.trim() } : {}),
          itemIds: normalizeTripItemIds(o.itemIds).filter((id) => packedIds.includes(id)),
        }))
        .filter((o) => o.itemIds.length > 0),
    };

    onSaveTrip(cleanTrip);
    onSelectTripId(cleanTrip.id);
    const cloned = cloneTrip(cleanTrip);
    setDraft(cloned);
    setSavedSnapshot(serializeTripForDiff(cloned));
    setConfirmDelete(false);
  };

  const handleDeleteCurrentTrip = () => {
    if (!isSavedTrip) {
      handleNewTrip();
      return;
    }
    const idToDelete = effectiveSelectedId;
    onDeleteTrip(idToDelete);
    const remaining = trips.filter((t) => t.id !== idToDelete);
    if (remaining[0]) {
      onSelectTripId(remaining[0].id);
      const cloned = cloneTrip(remaining[0]);
      setDraft(cloned);
      setSavedSnapshot(serializeTripForDiff(cloned));
    } else {
      handleNewTrip();
    }
    setConfirmDelete(false);
  };

  const updateStop = (index: number, patch: Partial<TripStop>) => {
    setDraft((prev) => ({
      ...prev,
      stops: prev.stops.map((s, i) => (i === index ? { ...s, ...patch } : s)),
    }));
  };

  const addStop = () => {
    setDraft((prev) => {
      const lastEnd = prev.stops[prev.stops.length - 1]?.endDate ?? '';
      return {
        ...prev,
        stops: [...prev.stops, { location: '', startDate: lastEnd, endDate: '', notes: '' }],
      };
    });
  };

  const removeStop = (index: number) => {
    setDraft((prev) => {
      if (prev.stops.length <= 1) return prev;
      return {
        ...prev,
        stops: prev.stops.filter((_, i) => i !== index),
      };
    });
  };

  const togglePackedCheck = (idStr: string) => {
    setDraft((prev) => {
      const alreadyChecked = prev.checkedItemIds.includes(idStr);
      return {
        ...prev,
        checkedItemIds: alreadyChecked
          ? prev.checkedItemIds.filter((x) => x !== idStr)
          : [...prev.checkedItemIds, idStr],
      };
    });
  };

  const togglePinnedItem = (idStr: string) => {
    setDraft((prev) => {
      const current = prev.pinnedItemIds ?? [];
      const alreadyPinned = current.includes(idStr);
      return {
        ...prev,
        pinnedItemIds: alreadyPinned
          ? current.filter((x) => x !== idStr)
          : [...current, idStr],
      };
    });
  };

  const handleClearTripPins = () => {
    setDraft((prev) => ({
      ...prev,
      pinnedItemIds: [],
    }));
  };

  const handleUpdateItemQuantity = useCallback((idStr: string, nextQty: number) => {
    setDraft((prev) => ({
      ...prev,
      packedQuantities: {
        ...(prev.packedQuantities ?? {}),
        [idStr]: nextQty,
      },
    }));
  }, []);

  const handleApplyManualItems = (selectedIds: string[]) => {
    const cleanPacked = normalizeTripItemIds(selectedIds);
    setDraft((prev) => ({
      ...prev,
      packedItemIds: cleanPacked,
      checkedItemIds: prev.checkedItemIds.filter((id) => cleanPacked.includes(id)),
      pinnedItemIds: (prev.pinnedItemIds ?? []).filter((id) => cleanPacked.includes(id)),
      suggestedOutfits: prev.suggestedOutfits
        .map((o) => ({
          ...o,
          itemIds: o.itemIds.filter((id) => cleanPacked.includes(id)),
        }))
        .filter((o) => o.itemIds.length > 0),
    }));
    setPackingModalOpen(false);
  };

  const handleGeneratePlan = async () => {
    setGenerateError(null);
    const validStops: TripStop[] = draft.stops
      .map((s) => {
        const stopNotes = (s.notes ?? '').trim();
        return {
          location: s.location.trim(),
          startDate: s.startDate.trim(),
          endDate: s.endDate.trim() || s.startDate.trim(),
          ...(stopNotes ? { notes: stopNotes } : {}),
        };
      })
      .filter((s) => s.location.length > 0);

    if (validStops.length === 0) {
      setGenerateError('Add at least one stop with a location before generating a plan.');
      return;
    }

    const activePinnedIds = normalizeTripItemIds(draft.pinnedItemIds ?? []).filter((id) =>
      draft.packedItemIds.includes(id) && itemById.has(id)
    );
    const activePinnedSet = new Set(activePinnedIds);

    const eligibleItems = includeUnavailable
      ? wardrobeItems
      : wardrobeItems.filter((i) => !i.unavailable || activePinnedSet.has(String(i.item_id)));

    if (eligibleItems.length === 0) {
      setGenerateError(
        includeUnavailable
          ? 'Your closet is empty. Add items in the Closet tab first.'
          : 'No available items in your closet. Check "Include unavailable items" or mark items available.'
      );
      return;
    }

    onGeneratingChange(true);
    try {
      const weatherSummaries = await loadWeatherForStops(validStops, false);

      if (demoMode) {
        const plan = buildDemoTripPlan(
          eligibleItems,
          validStops,
          draft.vibe,
          draft.carryOnBags ?? 1,
          draft.checkedBags ?? 0,
          activePinnedIds
        );
        setDraft((prev) => ({
          ...prev,
          packedItemIds: plan.packedItemIds,
          checkedItemIds: prev.checkedItemIds.filter((id) => plan.packedItemIds.includes(id)),
          pinnedItemIds: (prev.pinnedItemIds ?? []).filter((id) => plan.packedItemIds.includes(id)),
          packedQuantities: plan.packedQuantities,
          suggestedOutfits: plan.suggestedOutfits,
        }));
        onToast('Generated sample packing plan (demo)');
        return;
      }

      const compactItems = eligibleItems.map((it) => {
        const out: Record<string, unknown> = {
          item_id: it.item_id,
          category: it.category,
          subcategory: it.subcategory,
          color_family: it.color_family,
        };
        if (it.title?.trim()) out.title = it.title.trim();
        if (it.brand?.trim()) out.brand = it.brand.trim();
        if (it.color_note?.trim()) out.color_note = it.color_note.trim();
        if (it.tag_size?.trim()) out.tag_size = it.tag_size.trim();
        if (it.quantity > 1) out.quantity = it.quantity;
        if (it.materials.length > 0) out.materials = it.materials;
        if (it.use_tags.length > 0) out.use_tags = it.use_tags;
        return out;
      });

      const res = await fetch('/api/trip/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tripName: draft.name.trim() || 'Upcoming Trip',
          stops: validStops,
          weatherSummaries: validStops.map((s) => {
            const w = weatherSummaries.find((ws) => ws.location === s.location && ws.startDate === s.startDate);
            return (
              w ?? {
                location: s.location,
                startDate: s.startDate,
                endDate: s.endDate,
                source: 'fallback',
                summary: `${s.location}: seasonal estimate`,
              }
            );
          }),
          vibe: draft.vibe?.trim() || '',
          carryOnBags: draft.carryOnBags ?? 1,
          checkedBags: draft.checkedBags ?? 0,
          pinnedItemIds: activePinnedIds,
          profile: {
            style_profile: profile.style_profile,
          },
          items: compactItems,
        }),
      });

      const data = await readApiJson<{
        packedItemIds: string[];
        packedQuantities?: Record<string, number>;
        suggestedOutfits: TripSuggestedOutfit[];
      }>(res, 'Could not generate a trip plan.');

      const validIdSet = new Set(eligibleItems.map((it) => String(it.item_id)));
      const cleanPacked = Array.from(
        new Set([
          ...activePinnedIds.filter((id) => validIdSet.has(id)),
          ...normalizeTripItemIds(data.packedItemIds).filter((id) => validIdSet.has(id)),
        ])
      );
      const cleanOutfits = Array.isArray(data.suggestedOutfits)
        ? data.suggestedOutfits
            .map((o, idx) => ({
              dayLabel: (o.dayLabel ?? '').trim() || `Day ${idx + 1}`,
              ...(o.note?.trim() ? { note: o.note.trim() } : {}),
              itemIds: normalizeTripItemIds(o.itemIds).filter((id) => cleanPacked.includes(id)),
            }))
            .filter((o) => o.itemIds.length > 0)
        : [];

      setDraft((prev) => ({
        ...prev,
        packedItemIds: cleanPacked,
        checkedItemIds: prev.checkedItemIds.filter((id) => cleanPacked.includes(id)),
        pinnedItemIds: (prev.pinnedItemIds ?? []).filter((id) => cleanPacked.includes(id)),
        packedQuantities: data.packedQuantities ?? {},
        suggestedOutfits: cleanOutfits,
      }));
      onToast('Generated packing plan — click Save Trip to keep changes');
    } catch (err) {
      setGenerateError(err instanceof Error ? err.message : 'Failed to generate trip plan.');
    } finally {
      onGeneratingChange(false);
    }
  };

  const handleRefreshOutfits = async () => {
    setOutfitRefreshError(null);
    const packedItems = draft.packedItemIds
      .map((id) => itemById.get(id))
      .filter((it): it is WardrobeItem => Boolean(it));

    if (packedItems.length === 0) {
      setOutfitRefreshError('Add items to your packing checklist first.');
      return;
    }

    const validStops: TripStop[] = draft.stops
      .map((s) => {
        const stopNotes = (s.notes ?? '').trim();
        return {
          location: s.location.trim(),
          startDate: s.startDate.trim(),
          endDate: s.endDate.trim() || s.startDate.trim(),
          ...(stopNotes ? { notes: stopNotes } : {}),
        };
      })
      .filter((s) => s.location.length > 0);

    setRefreshingOutfits(true);
    try {
      if (demoMode) {
        const nextCount = demoRefreshCount + 1;
        setDemoRefreshCount(nextCount);
        const refreshed = buildDemoTripOutfits(packedItems, validStops, draft.vibe, nextCount);
        setDraft((prev) => ({
          ...prev,
          suggestedOutfits: refreshed,
        }));
        onToast('Refreshed outfit recommendations (demo)');
        return;
      }

      const weatherSummaries =
        validStops.length > 0 ? await loadWeatherForStops(validStops, false) : [];
      const fallbackStops =
        validStops.length > 0
          ? validStops
          : [{ location: draft.name.trim() || 'Trip Destination', startDate: '', endDate: '' }];

      const packedIds = packedItems.map((it) => String(it.item_id));
      const compactItems = packedItems.map((it) => {
        const out: Record<string, unknown> = {
          item_id: it.item_id,
          category: it.category,
          subcategory: it.subcategory,
          color_family: it.color_family,
        };
        if (it.title?.trim()) out.title = it.title.trim();
        if (it.brand?.trim()) out.brand = it.brand.trim();
        if (it.color_note?.trim()) out.color_note = it.color_note.trim();
        if (it.tag_size?.trim()) out.tag_size = it.tag_size.trim();
        if (it.quantity > 1) out.quantity = it.quantity;
        if (it.materials.length > 0) out.materials = it.materials;
        if (it.use_tags.length > 0) out.use_tags = it.use_tags;
        return out;
      });

      const excludeSignatures = draft.suggestedOutfits
        .map((o) => [...normalizeTripItemIds(o.itemIds)].sort().join('|'))
        .filter(Boolean);

      const res = await fetch('/api/trip/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'outfits_only',
          tripName: draft.name.trim() || 'Upcoming Trip',
          stops: fallbackStops,
          weatherSummaries: fallbackStops.map((s) => {
            const w = weatherSummaries.find(
              (ws) => ws.location === s.location && ws.startDate === s.startDate
            );
            return (
              w ?? {
                location: s.location,
                startDate: s.startDate,
                endDate: s.endDate,
                source: 'fallback',
                summary: `${s.location}: seasonal estimate`,
              }
            );
          }),
          vibe: draft.vibe?.trim() || '',
          profile: {
            style_profile: profile.style_profile,
          },
          items: compactItems,
          packedItemIds: packedIds,
          excludeSignatures,
        }),
      });

      const data = await readApiJson<{
        suggestedOutfits: TripSuggestedOutfit[];
      }>(res, 'Could not refresh outfit recommendations.');

      const packedSet = new Set(packedIds);
      const cleanOutfits = Array.isArray(data.suggestedOutfits)
        ? data.suggestedOutfits
            .map((o, idx) => ({
              dayLabel: (o.dayLabel ?? '').trim() || `Trip Look ${idx + 1}`,
              ...(o.note?.trim() ? { note: o.note.trim() } : {}),
              itemIds: normalizeTripItemIds(o.itemIds).filter((id) => packedSet.has(id)),
            }))
            .filter((o) => o.itemIds.length > 0)
        : [];

      if (cleanOutfits.length === 0) {
        throw new Error('Could not build outfit combinations from the current packing list.');
      }

      setDraft((prev) => ({
        ...prev,
        suggestedOutfits: cleanOutfits,
      }));
      onToast('Refreshed outfit recommendations');
    } catch (err) {
      setOutfitRefreshError(
        err instanceof Error ? err.message : 'Failed to refresh outfit recommendations.'
      );
    } finally {
      setRefreshingOutfits(false);
    }
  };

  // Group packed items by category in CATEGORIES order
  const groupedPacked = useMemo(() => {
    const groups: Array<{ category: Category; items: Array<{ idStr: string; item: WardrobeItem }> }> = [];
    for (const cat of CATEGORIES) {
      const catItems: Array<{ idStr: string; item: WardrobeItem }> = [];
      for (const idStr of draft.packedItemIds) {
        const found = itemById.get(idStr);
        if (found && found.category === cat) {
          catItems.push({ idStr, item: found });
        }
      }
      if (catItems.length > 0) {
        groups.push({ category: cat, items: catItems });
      }
    }
    return groups;
  }, [draft.packedItemIds, itemById]);

  const packedExistingCount = useMemo(
    () => groupedPacked.reduce((sum, g) => sum + g.items.length, 0),
    [groupedPacked]
  );

  return (
    <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 lg:px-8">
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 pb-8">
        {/* Saved Trips Header */}
        <section className="rounded-xl border border-subtle bg-surface p-3.5 sm:p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <label htmlFor="saved-trip-select" className="sr-only">
                Load saved trip
              </label>
              <select
                id="saved-trip-select"
                value={isSavedTrip ? effectiveSelectedId : ''}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val) handleSelectTrip(val);
                }}
                className="min-h-[40px] min-w-[200px] flex-1 rounded-lg border border-subtle bg-recessed px-3 py-1.5 text-sm font-medium text-primary outline-none transition-colors focus:border-accent focus:bg-surface sm:max-w-xs"
              >
                {!isSavedTrip && (
                  <option value="">New unsaved trip</option>
                )}
                {trips.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>

              {isDirty && (
                <span className="inline-flex shrink-0 items-center rounded-md border border-warning-border bg-warning-bg px-2 py-0.5 text-[11px] font-medium text-warning-text">
                  Unsaved changes
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleNewTrip}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-subtle bg-recessed px-3 py-1.5 text-xs font-medium text-primary transition-colors hover:border-strong hover:bg-surface-hover cursor-pointer md:min-h-[36px]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>New Trip</span>
              </button>

              <button
                type="button"
                onClick={handleSaveCurrentTrip}
                disabled={isSavedTrip && !isDirty}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-btn-primary px-3.5 py-1.5 text-xs font-medium text-btn-primary-text transition-colors hover:bg-btn-primary-hover disabled:cursor-not-allowed disabled:bg-disabled cursor-pointer md:min-h-[36px]"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Save Trip</span>
              </button>

              {isSavedTrip &&
                (confirmDelete ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleDeleteCurrentTrip}
                      className="min-h-[40px] rounded-lg bg-danger px-3 py-1.5 text-xs font-medium text-white hover:bg-danger-hover cursor-pointer md:min-h-[36px]"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="min-h-[40px] rounded-lg border border-strong bg-surface px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-surface-hover cursor-pointer md:min-h-[36px]"
                    >
                      Keep
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-danger-border bg-danger-bg px-3 py-1.5 text-xs font-medium text-danger-text transition-colors hover:border-danger cursor-pointer md:min-h-[36px]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete Trip</span>
                  </button>
                ))}
            </div>
          </div>
        </section>

        {/* Trip Details & Stops Form */}
        <section className="rounded-xl border border-subtle bg-surface p-4 sm:p-5">
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="trip-name-input" className="block text-xs font-semibold text-primary">
                Trip Name
              </label>
              <input
                ref={tripNameInputRef}
                id="trip-name-input"
                type="text"
                value={draft.name}
                onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                placeholder='e.g. "London & Amsterdam Autumn Loop"'
                maxLength={100}
                className="mt-1.5 min-h-[42px] w-full rounded-lg border border-subtle bg-recessed px-3 py-2 text-sm text-primary placeholder:text-muted outline-none transition-colors focus:border-accent focus:bg-surface"
              />
            </div>

            <div>
              <label htmlFor="trip-vibe-input" className="block text-xs font-semibold text-primary">
                Notes <span className="font-normal text-muted">(optional)</span>
              </label>
              <input
                id="trip-vibe-input"
                type="text"
                value={draft.vibe ?? ''}
                onChange={(e) => setDraft((prev) => ({ ...prev, vibe: e.target.value }))}
                placeholder='e.g. "lots of walking, 1 nice dinner, carry-on only"'
                maxLength={300}
                className="mt-1.5 min-h-[42px] w-full rounded-lg border border-subtle bg-recessed px-3 py-2 text-sm text-primary placeholder:text-muted outline-none transition-colors focus:border-accent focus:bg-surface"
              />
            </div>
          </div>

          {/* Stops */}
          <div className="mt-5 border-t border-subtle pt-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-secondary">
                Stops
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadWeatherForStops(draft.stops, true)}
                  title="Refresh weather summaries"
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-subtle bg-recessed px-2.5 py-1 text-xs font-medium text-secondary transition-colors hover:border-strong hover:text-primary cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  <span>Weather</span>
                </button>
                <button
                  type="button"
                  onClick={addStop}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-subtle bg-recessed px-2.5 py-1 text-xs font-medium text-primary transition-colors hover:border-strong hover:bg-surface-hover cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add Stop</span>
                </button>
              </div>
            </div>

            <div className="mt-3 flex flex-col gap-2.5">
              {draft.stops.map((stop, idx) => {
                const key = stopWeatherKey(stop);
                const weather = weatherByKey[key];
                const isWeatherLoading = Boolean(weatherLoadingKeys[key]);

                return (
                  <div
                    key={idx}
                    className="rounded-lg border border-subtle bg-recessed p-2.5 sm:p-3"
                  >
                    <div className="grid gap-2 md:grid-cols-[minmax(160px,1.2fr)_134px_134px_minmax(150px,1.1fr)_auto] md:items-end">
                      <div className="min-w-0">
                        <label
                          htmlFor={`stop-loc-${idx}`}
                          className="block text-[11px] font-medium text-secondary"
                        >
                          Location
                        </label>
                        <div className="relative mt-1">
                          <MapPin
                            className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                            aria-hidden="true"
                          />
                          <input
                            id={`stop-loc-${idx}`}
                            type="text"
                            value={stop.location}
                            onChange={(e) => updateStop(idx, { location: e.target.value })}
                            placeholder="London, UK"
                            className="min-h-[38px] w-full rounded-lg border border-subtle bg-surface py-1.5 pr-2.5 pl-8 text-sm text-primary placeholder:text-muted outline-none focus:border-accent"
                          />
                        </div>
                      </div>

                      <div className="min-w-0">
                        <label
                          htmlFor={`stop-start-${idx}`}
                          className="block text-[11px] font-medium text-secondary"
                        >
                          Start
                        </label>
                        <input
                          id={`stop-start-${idx}`}
                          type="date"
                          value={stop.startDate}
                          onChange={(e) => updateStop(idx, { startDate: e.target.value })}
                          className="mt-1 min-h-[38px] w-full rounded-lg border border-subtle bg-surface px-2 py-1.5 text-xs text-primary outline-none focus:border-accent"
                        />
                      </div>

                      <div className="min-w-0">
                        <label
                          htmlFor={`stop-end-${idx}`}
                          className="block text-[11px] font-medium text-secondary"
                        >
                          End
                        </label>
                        <input
                          id={`stop-end-${idx}`}
                          type="date"
                          value={stop.endDate}
                          min={stop.startDate || undefined}
                          onChange={(e) => updateStop(idx, { endDate: e.target.value })}
                          className="mt-1 min-h-[38px] w-full rounded-lg border border-subtle bg-surface px-2 py-1.5 text-xs text-primary outline-none focus:border-accent"
                        />
                      </div>

                      <div className="min-w-0">
                        <label
                          htmlFor={`stop-notes-${idx}`}
                          className="block text-[11px] font-medium text-secondary"
                        >
                          Notes
                        </label>
                        <input
                          id={`stop-notes-${idx}`}
                          type="text"
                          value={stop.notes ?? ''}
                          onChange={(e) => updateStop(idx, { notes: e.target.value })}
                          placeholder="e.g. museums, nice dinner"
                          maxLength={200}
                          className="mt-1 min-h-[38px] w-full rounded-lg border border-subtle bg-surface px-2.5 py-1.5 text-sm text-primary placeholder:text-muted outline-none focus:border-accent"
                        />
                      </div>

                      {draft.stops.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeStop(idx)}
                          aria-label={`Remove stop ${idx + 1}`}
                          className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg border border-subtle bg-surface text-muted transition-colors hover:border-danger-border hover:bg-danger-bg hover:text-danger-text cursor-pointer"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    {/* Compact weather summary line per stop */}
                    {(isWeatherLoading || weather) && (
                      <div className="mt-2 flex items-center gap-1.5 text-xs text-secondary">
                        {isWeatherLoading ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
                            <span>Checking weather...</span>
                          </>
                        ) : weather ? (
                          <>
                            {weather.rainLikely ? (
                              <CloudRain className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                            ) : (
                              <CloudSun className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                            )}
                            <span className="truncate">{weather.summary}</span>
                          </>
                        ) : null}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Actions Row */}
          <div className="mt-5 flex flex-col gap-3 border-t border-subtle pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex min-h-[36px] items-center gap-2 text-xs font-medium text-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeUnavailable}
                  onChange={(e) => setIncludeUnavailable(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-strong text-accent focus:ring-accent"
                />
                <span>Include unavailable items</span>
              </label>

              <div className="flex items-center gap-3 text-xs text-secondary">
                <label className="inline-flex items-center gap-1.5 font-medium text-secondary">
                  <span>Carry-on:</span>
                  <input
                    type="number"
                    min={0}
                    max={6}
                    value={draft.carryOnBags ?? 1}
                    onChange={(e) => {
                      const val = Math.max(0, Math.min(6, Number(e.target.value) || 0));
                      setDraft((prev) => ({ ...prev, carryOnBags: val }));
                    }}
                    className="h-8 w-12 rounded-lg border border-subtle bg-surface px-1 text-center text-xs font-semibold text-primary outline-none focus:border-accent"
                  />
                </label>

                <label className="inline-flex items-center gap-1.5 font-medium text-secondary">
                  <span>Checked:</span>
                  <input
                    type="number"
                    min={0}
                    max={8}
                    value={draft.checkedBags ?? 0}
                    onChange={(e) => {
                      const val = Math.max(0, Math.min(8, Number(e.target.value) || 0));
                      setDraft((prev) => ({ ...prev, checkedBags: val }));
                    }}
                    className="h-8 w-12 rounded-lg border border-subtle bg-surface px-1 text-center text-xs font-semibold text-primary outline-none focus:border-accent"
                  />
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleGeneratePlan()}
                disabled={generating || refreshingOutfits}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-btn-primary px-4 py-2 text-xs font-medium text-btn-primary-text transition-colors hover:bg-btn-primary-hover disabled:opacity-60 cursor-pointer sm:flex-none md:min-h-[38px]"
              >
                {generating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{generating ? 'Planning...' : 'Generate Plan'}</span>
              </button>
            </div>
          </div>

          {generateError && (
            <div
              role="alert"
              className="mt-3 rounded-lg border border-danger-border bg-danger-bg px-3 py-2 text-xs text-danger-text"
            >
              {generateError}
            </div>
          )}
        </section>

        {/* Output Sections: Packing Checklist + Day-by-Day Outfits */}
        <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-start">
          {/* Packing Checklist */}
          <section className="min-w-0 rounded-xl border border-subtle bg-surface p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-subtle pb-3">
              <h2 className="font-display text-base font-semibold text-primary">
                Packing Checklist
              </h2>
              <div className="flex shrink-0 items-center gap-2">
                {(draft.pinnedItemIds ?? []).length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearTripPins}
                    className="inline-flex min-h-[36px] items-center px-1.5 text-xs font-medium text-accent hover:underline whitespace-nowrap cursor-pointer"
                  >
                    <span>Clear pins</span>
                    <span className="hidden sm:inline">&nbsp;({(draft.pinnedItemIds ?? []).length})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPackingModalOpen(true)}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-strong bg-surface px-3 py-1.5 text-xs font-medium text-primary whitespace-nowrap transition-colors hover:border-accent hover:bg-surface-hover cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add/Remove Items</span>
                </button>
              </div>
            </div>

            {groupedPacked.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-strong bg-recessed px-4 py-10 text-center text-xs text-muted">
                No items in this packing list yet. Click &ldquo;Generate Plan&rdquo; or &ldquo;Add/Remove Items&rdquo;.
              </div>
            ) : (
              <div className="mt-4 flex flex-col gap-4">
                {groupedPacked.map((group) => (
                  <div key={group.category}>
                    <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                      {CATEGORY_LABELS[group.category]}
                    </h3>
                    <ul className="flex flex-col gap-1.5">
                      {group.items.map(({ idStr, item }) => {
                        const isChecked = draft.checkedItemIds.includes(idStr);
                        const isPinned = (draft.pinnedItemIds ?? []).includes(idStr);
                        const ownedQty = Math.max(1, item.quantity ?? 1);
                        const packQty = Math.min(
                          ownedQty,
                          Math.max(1, draft.packedQuantities?.[idStr] ?? (ownedQty > 1 ? Math.min(ownedQty, 2) : 1))
                        );
                        return (
                          <li key={idStr}>
                            <PackingChecklistItem
                              idStr={idStr}
                              item={item}
                              isChecked={isChecked}
                              isPinned={isPinned}
                              packQty={packQty}
                              ownedQty={ownedQty}
                              images={images}
                              imageVersions={imageVersions}
                              imageCacheBustVersion={imageCacheBustVersion}
                              onToggleCheck={togglePackedCheck}
                              onTogglePin={togglePinnedItem}
                              onUpdateQuantity={handleUpdateItemQuantity}
                            />
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Outfit Recommendations */}
          <section className="min-w-0 rounded-xl border border-subtle bg-surface p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 border-b border-subtle pb-3">
              <h2 className="font-display text-base font-semibold text-primary truncate">
                Outfit Recommendations
              </h2>
              <button
                type="button"
                onClick={() => void handleRefreshOutfits()}
                disabled={packedExistingCount === 0 || refreshingOutfits || generating}
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-subtle bg-recessed px-3 py-1.5 text-xs font-medium text-primary transition-colors hover:border-strong hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshingOutfits ? 'animate-spin text-accent' : ''}`}
                  aria-hidden="true"
                />
                <span>{refreshingOutfits ? 'Refreshing...' : 'Refresh'}</span>
              </button>
            </div>

            {outfitRefreshError && (
              <div
                role="alert"
                className="mt-3 rounded-lg border border-danger-border bg-danger-bg px-3 py-2 text-xs text-danger-text"
              >
                {outfitRefreshError}
              </div>
            )}

            {draft.suggestedOutfits.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-strong bg-recessed px-4 py-10 text-center text-xs text-muted">
                Outfit recommendations appear here after you click &ldquo;Generate Plan&rdquo; or &ldquo;Refresh&rdquo;.
              </div>
            ) : (
              <div className="mt-4 flex flex-col gap-3">
                {draft.suggestedOutfits.map((outfit, idx) => {
                  const validItems = outfit.itemIds
                    .map((idStr) => ({ idStr, item: itemById.get(idStr) }))
                    .filter((entry): entry is { idStr: string; item: WardrobeItem } =>
                      Boolean(entry.item)
                    );
                  const numericIds = validItems.map((e) => e.item.item_id);
                  const signature = computeOutfitSignature(numericIds);
                  const alreadySaved = Boolean(signature && savedSignatureSet.has(signature));

                  return (
                    <article
                      key={`${outfit.dayLabel}-${idx}`}
                      className="min-w-0 rounded-xl border border-subtle bg-recessed p-3.5 sm:p-4"
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="min-w-0 flex-1">
                          <h3 className="text-sm font-semibold text-primary">
                            {outfit.dayLabel}
                          </h3>
                          {outfit.note && (
                            <p className="mt-0.5 text-xs leading-relaxed text-secondary">
                              {outfit.note}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={alreadySaved || numericIds.length === 0}
                          onClick={() =>
                            onSaveOutfitToSavedOutfits(
                              `${draft.name.trim() || 'Trip'}: ${outfit.dayLabel}`.slice(0, 80),
                              numericIds
                            )
                          }
                          title={alreadySaved ? 'Saved to Outfits' : 'Save outfit'}
                          className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                            alreadySaved
                              ? 'cursor-default border-subtle bg-surface text-muted'
                              : 'cursor-pointer border-strong bg-surface text-primary hover:border-accent hover:text-accent'
                          }`}
                        >
                          <Bookmark
                            className={`h-3.5 w-3.5 ${alreadySaved ? 'fill-current text-accent' : ''}`}
                            aria-hidden="true"
                          />
                          <span className="hidden sm:inline">
                            {alreadySaved ? 'Saved' : 'Save Outfit'}
                          </span>
                          <span className="sm:hidden">{alreadySaved ? 'Saved' : 'Save'}</span>
                        </button>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-2 sm:gap-2.5">
                        {validItems.map(({ idStr, item }) => (
                          <div
                            key={idStr}
                            title={formatItemLabel(item)}
                            className="flex w-[calc(33.333%-6px)] min-[460px]:w-[calc(25%-6px)] sm:w-20 md:w-22 flex-col overflow-hidden rounded-lg border border-subtle bg-surface transition-shadow hover:shadow-xs"
                          >
                            <GarmentThumbnail
                              src={item.image_file_id ? images[item.image_file_id] ?? null : null}
                              version={
                                item.image_file_id
                                  ? imageVersions[item.image_file_id] ?? imageCacheBustVersion
                                  : imageCacheBustVersion
                              }
                              alt={formatItemLabel(item)}
                              category={item.category}
                              subType={item.subcategory}
                              colorFamily={item.color_family}
                              className="aspect-[3/4] w-full"
                              compact
                            />
                            <div className="flex min-h-[26px] items-center justify-center px-1.5 py-1 text-center">
                              <span className="line-clamp-2 text-[10px] font-medium leading-tight text-primary">
                                {formatItemLabel(item)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      <TripPackingModal
        open={packingModalOpen}
        initialSelectedIds={draft.packedItemIds}
        initialIncludeUnavailable={includeUnavailable}
        wardrobeItems={wardrobeItems}
        images={images}
        imageVersions={imageVersions}
        imageCacheBustVersion={imageCacheBustVersion}
        onClose={() => setPackingModalOpen(false)}
        onApply={handleApplyManualItems}
      />
    </div>
  );
}
