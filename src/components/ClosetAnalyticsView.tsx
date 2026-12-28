import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Layers,
  Luggage,
  Shirt,
  Sparkles,
  Bookmark,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  COLOR_SWATCHES,
  formatItemLabel,
  normalizeSubType,
  type Category,
  type SavedOutfit,
  type Trip,
  type WardrobeItem,
  type WishlistItem,
} from '../types/closet';
import { GarmentThumbnail } from './GarmentThumbnail';

const ANALYTICS_CATEGORY_ORDER: Category[] = [
  'tops',
  'bottoms',
  'outerwear',
  'mid_layers',
  'footwear',
  'essentials',
  'accessories',
  'headwear',
];

const EXTRA_COLOR_HEX: Record<string, string> = {
  grey: '#8B8B88',
  charcoal: '#424549',
  silver: '#B4B8BE',
  cream: '#EFE8D8',
  ivory: '#F5F0E1',
  ecru: '#EAE2CF',
  'off-white': '#F2EFE8',
  beige: '#D4C2A5',
  tan: '#C2A37A',
  camel: '#B88C5E',
  sand: '#D2C1A3',
  taupe: '#9C8E80',
  sage: '#7E907C',
  forest: '#2B4C3B',
  emerald: '#2A7A58',
  mint: '#88BFA5',
  teal: '#2E6E73',
  indigo: '#2B3E63',
  denim: '#3B5C85',
  cobalt: '#2D59A1',
  'light blue': '#7FA7CC',
  sky: '#7AB0DB',
  maroon: '#681F2A',
  wine: '#612130',
  oxblood: '#5C1E26',
  plum: '#5D3554',
  lavender: '#9B8AB8',
  mustard: '#C49A2D',
  gold: '#C9A23C',
  rust: '#A44726',
  terracotta: '#B55B3E',
  coral: '#D67A68',
  blush: '#DDB0B5',
  chestnut: '#7A4728',
  cognac: '#8E4B22',
  espresso: '#3C281E',
};

const FALLBACK_COLOR_HEX = '#8A867E';

function titleCase(str: string): string {
  return str
    .replace(/[-_]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function resolveColorInfo(rawColor: string | undefined): {
  key: string;
  label: string;
  hex: string;
} {
  const cleaned = (rawColor ?? '').trim().toLowerCase();
  if (!cleaned) {
    return { key: 'unspecified', label: 'Unspecified', hex: FALLBACK_COLOR_HEX };
  }
  const normalized = cleaned === 'grey' ? 'gray' : cleaned;
  const familyHex = (COLOR_SWATCHES as Record<string, string>)[normalized];
  if (familyHex) {
    return {
      key: normalized,
      label: titleCase(normalized),
      hex: familyHex,
    };
  }
  if (EXTRA_COLOR_HEX[normalized]) {
    return {
      key: normalized,
      label: titleCase(normalized),
      hex: EXTRA_COLOR_HEX[normalized],
    };
  }
  // Partial keyword match fallback
  for (const [k, hex] of Object.entries(EXTRA_COLOR_HEX)) {
    if (normalized.includes(k)) {
      return { key: normalized, label: titleCase(normalized), hex };
    }
  }
  for (const [k, hex] of Object.entries(COLOR_SWATCHES)) {
    if (normalized.includes(k)) {
      return { key: normalized, label: titleCase(normalized), hex };
    }
  }
  return {
    key: normalized,
    label: titleCase(normalized),
    hex: FALLBACK_COLOR_HEX,
  };
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

type MostUsedSort = 'outfits' | 'trips' | 'combined';

interface ColorSlice {
  key: string;
  label: string;
  hex: string;
  count: number;
  pct: number;
  items: WardrobeItem[];
}

interface ClosetAnalyticsViewProps {
  items: WardrobeItem[];
  savedOutfits: SavedOutfit[];
  trips: Trip[];
  wishlist: WishlistItem[];
  images: Record<string, string>;
  imageVersions?: Record<string, number>;
  imageCacheBustVersion?: number;
  onBack: () => void;
}

export function ClosetAnalyticsView({
  items,
  savedOutfits,
  trips,
  wishlist,
  images,
  imageVersions = {},
  imageCacheBustVersion = 0,
  onBack,
}: ClosetAnalyticsViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<'all' | Category>('all');
  const [selectedSubcategory, setSelectedSubcategory] = useState<string>('all');
  const [activeColorKey, setActiveColorKey] = useState<string | null>(null);
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});
  const [mostUsedSort, setMostUsedSort] = useState<MostUsedSort>('combined');
  const [unusedExpanded, setUnusedExpanded] = useState(false);

  const filterScrollRef = useRef<HTMLDivElement>(null);
  const filterDragRef = useRef<{
    active: boolean;
    startX: number;
    scrollLeft: number;
    moved: boolean;
  }>({
    active: false,
    startX: 0,
    scrollLeft: 0,
    moved: false,
  });

  useEffect(() => {
    const el = filterScrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const handleFilterPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    // Let native touch scrolling handle fingers smoothly; add click-drag for mouse/pen (e.g. PC mobile preview)
    if (e.pointerType === 'touch' || e.button !== 0) return;
    const el = filterScrollRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    filterDragRef.current = {
      active: true,
      startX: e.clientX,
      scrollLeft: el.scrollLeft,
      moved: false,
    };
  }, []);

  const handleFilterPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const drag = filterDragRef.current;
    if (!drag.active || !filterScrollRef.current) return;
    const delta = e.clientX - drag.startX;
    if (Math.abs(delta) > 6) {
      drag.moved = true;
    }
    if (drag.moved) {
      filterScrollRef.current.scrollLeft = drag.scrollLeft - delta;
    }
  }, []);

  const handleFilterPointerUp = useCallback(() => {
    filterDragRef.current.active = false;
  }, []);

  const unavailableCount = useMemo(
    () => items.filter((item) => item.unavailable === true).length,
    [items]
  );

  // Dynamic subcategory options based on selected category's actual items
  const availableSubcategories = useMemo(() => {
    const source =
      selectedCategory === 'all'
        ? items
        : items.filter((it) => it.category === selectedCategory);
    const map = new Map<string, { value: string; label: string; count: number }>();
    for (const item of source) {
      const normalized = normalizeSubType(item.subcategory || 'other').toLowerCase();
      const existing = map.get(normalized);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(normalized, {
          value: normalized,
          label: titleCase(normalized),
          count: 1,
        });
      }
    }
    return [...map.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }, [items, selectedCategory]);

  // Reset subcategory when category changes
  const handleSelectCategory = useCallback((nextCat: 'all' | Category) => {
    if (filterDragRef.current.moved) {
      filterDragRef.current.moved = false;
      return;
    }
    setSelectedCategory(nextCat);
    setSelectedSubcategory('all');
    setActiveColorKey(null);
  }, []);

  // Filtered items for color distribution chart
  const chartItems = useMemo(() => {
    return items.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
      if (selectedSubcategory !== 'all') {
        const norm = normalizeSubType(item.subcategory || 'other').toLowerCase();
        if (norm !== selectedSubcategory) return false;
      }
      return true;
    });
  }, [items, selectedCategory, selectedSubcategory]);

  // Compute color slices for conic-gradient pie/donut chart
  const colorSlices = useMemo<ColorSlice[]>(() => {
    const grouped = new Map<string, ColorSlice>();
    for (const item of chartItems) {
      const info = resolveColorInfo(item.color_family || item.color_note);
      const existing = grouped.get(info.key);
      if (existing) {
        existing.count += 1;
        existing.items.push(item);
      } else {
        grouped.set(info.key, {
          key: info.key,
          label: info.label,
          hex: info.hex,
          count: 1,
          pct: 0,
          items: [item],
        });
      }
    }
    const total = chartItems.length;
    return [...grouped.values()]
      .map((slice) => ({
        ...slice,
        pct: total > 0 ? Math.round((slice.count / total) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }, [chartItems]);

  // Clear active color highlight if it's no longer in the filtered slices
  useEffect(() => {
    if (activeColorKey && !colorSlices.some((s) => s.key === activeColorKey)) {
      setActiveColorKey(null);
    }
  }, [activeColorKey, colorSlices]);

  const activeColorSlice = useMemo(
    () => (activeColorKey ? colorSlices.find((s) => s.key === activeColorKey) ?? null : null),
    [activeColorKey, colorSlices]
  );

  // Build CSS conic-gradient string
  const donutGradient = useMemo(() => {
    if (colorSlices.length === 0 || chartItems.length === 0) {
      return 'var(--bg-track)';
    }
    const total = chartItems.length;
    let currentDeg = 0;
    const stops: string[] = [];

    for (const slice of colorSlices) {
      const sliceDeg = (slice.count / total) * 360;
      const start = currentDeg;
      const end = currentDeg + sliceDeg;
      const color =
        activeColorKey && activeColorKey !== slice.key
          ? hexToRgba(slice.hex, 0.22)
          : slice.hex;
      stops.push(`${color} ${start.toFixed(2)}deg ${end.toFixed(2)}deg`);
      currentDeg = end;
    }

    return `conic-gradient(${stops.join(', ')})`;
  }, [colorSlices, chartItems.length, activeColorKey]);

  // Category & Subcategory breakdown (full closet)
  const categoryBreakdown = useMemo(() => {
    const total = items.length;
    return ANALYTICS_CATEGORY_ORDER.map((category) => {
      const catItems = items.filter((it) => it.category === category);
      const subMap = new Map<string, { value: string; label: string; count: number }>();
      for (const it of catItems) {
        const norm = normalizeSubType(it.subcategory || 'other').toLowerCase();
        const existing = subMap.get(norm);
        if (existing) {
          existing.count += 1;
        } else {
          subMap.set(norm, { value: norm, label: titleCase(norm), count: 1 });
        }
      }
      const subcategories = [...subMap.values()].sort(
        (a, b) => b.count - a.count || a.label.localeCompare(b.label)
      );
      return {
        category,
        label: CATEGORY_LABELS[category],
        count: catItems.length,
        pct: total > 0 ? Math.round((catItems.length / total) * 100) : 0,
        subcategories,
      };
    }).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }, [items]);

  const maxCategoryCount = useMemo(
    () => Math.max(1, ...categoryBreakdown.map((c) => c.count)),
    [categoryBreakdown]
  );

  // Outfit & Trip usage coverage
  const { mostUsedItems, unusedItems } = useMemo(() => {
    const outfitCounts = new Map<number, number>();
    for (const outfit of savedOutfits) {
      const uniqueIds = new Set(outfit.itemIds);
      for (const id of uniqueIds) {
        outfitCounts.set(id, (outfitCounts.get(id) ?? 0) + 1);
      }
    }

    const tripCounts = new Map<string, number>();
    for (const trip of trips) {
      const uniqueIds = new Set(trip.packedItemIds.map((id) => String(id).trim()));
      for (const id of uniqueIds) {
        if (!id) continue;
        tripCounts.set(id, (tripCounts.get(id) ?? 0) + 1);
      }
    }

    const withCounts = items.map((item) => {
      const outfitsCount = outfitCounts.get(item.item_id) ?? 0;
      const tripsCount = tripCounts.get(String(item.item_id)) ?? 0;
      return {
        item,
        outfitsCount,
        tripsCount,
        combinedCount: outfitsCount + tripsCount,
      };
    });

    const used = withCounts
      .filter((entry) => entry.combinedCount > 0)
      .sort((a, b) => {
        if (mostUsedSort === 'outfits') {
          if (b.outfitsCount !== a.outfitsCount) return b.outfitsCount - a.outfitsCount;
          if (b.combinedCount !== a.combinedCount) return b.combinedCount - a.combinedCount;
        } else if (mostUsedSort === 'trips') {
          if (b.tripsCount !== a.tripsCount) return b.tripsCount - a.tripsCount;
          if (b.combinedCount !== a.combinedCount) return b.combinedCount - a.combinedCount;
        } else {
          if (b.combinedCount !== a.combinedCount) return b.combinedCount - a.combinedCount;
          if (b.outfitsCount !== a.outfitsCount) return b.outfitsCount - a.outfitsCount;
        }
        return formatItemLabel(a.item).localeCompare(formatItemLabel(b.item));
      });

    const unused = withCounts
      .filter((entry) => entry.outfitsCount === 0)
      .map((entry) => entry.item)
      .sort((a, b) => formatItemLabel(a).localeCompare(formatItemLabel(b)));

    return {
      mostUsedItems: used,
      unusedItems: unused,
    };
  }, [items, savedOutfits, trips, mostUsedSort]);

  const unusedPct =
    items.length > 0 ? Math.round((unusedItems.length / items.length) * 100) : 0;

  const toggleCategoryExpand = (cat: Category) => {
    setExpandedCategories((prev) => ({
      ...prev,
      [cat]: !prev[cat],
    }));
  };

  return (
    <div className="w-full lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
      <div className="mx-auto flex w-full max-w-6xl flex-col px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
      {/* Header with Back Button */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-strong bg-surface px-3 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-surface-hover cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Profile</span>
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-xl font-semibold tracking-tight text-primary sm:text-2xl truncate">
              Closet Analytics
            </h1>
          </div>
        </div>
        {unavailableCount > 0 && (
          <p className="text-xs text-muted">
            Full closet totals · {unavailableCount} marked unavailable
          </p>
        )}
      </div>

      {/* 1. Top KPI Summary Row */}
      <section aria-label="Wardrobe summary statistics" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-subtle bg-surface p-4">
          <div className="flex items-center justify-between gap-2 text-muted">
            <span className="text-xs font-medium">Total Closet Items</span>
            <Shirt className="h-4 w-4 shrink-0" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono-tabular text-2xl font-semibold text-primary sm:text-3xl">
            {items.length}
          </p>
          {unavailableCount > 0 && (
            <p className="mt-1 text-[11px] text-muted">
              {unavailableCount} currently unavailable
            </p>
          )}
        </div>

        <div className="rounded-xl border border-subtle bg-surface p-4">
          <div className="flex items-center justify-between gap-2 text-muted">
            <span className="text-xs font-medium">Saved Outfits</span>
            <Layers className="h-4 w-4 shrink-0" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono-tabular text-2xl font-semibold text-primary sm:text-3xl">
            {savedOutfits.length}
          </p>
        </div>

        <div className="rounded-xl border border-subtle bg-surface p-4">
          <div className="flex items-center justify-between gap-2 text-muted">
            <span className="text-xs font-medium">Saved Trips</span>
            <Luggage className="h-4 w-4 shrink-0" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono-tabular text-2xl font-semibold text-primary sm:text-3xl">
            {trips.length}
          </p>
        </div>

        <div className="rounded-xl border border-subtle bg-surface p-4">
          <div className="flex items-center justify-between gap-2 text-muted">
            <span className="text-xs font-medium">Wishlisted Items</span>
            <Bookmark className="h-4 w-4 shrink-0" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono-tabular text-2xl font-semibold text-primary sm:text-3xl">
            {wishlist.length}
          </p>
        </div>
      </section>

      {/* 2. Interactive Color Distribution Pie Chart */}
      <section className="mt-5 rounded-xl border border-subtle bg-surface p-4 sm:p-5">
        <div className="flex flex-col gap-3 border-b border-subtle pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-primary">
              Color Distribution
            </h2>
            {activeColorSlice && (
              <button
                type="button"
                onClick={() => setActiveColorKey(null)}
                className="text-xs font-medium text-accent hover:underline cursor-pointer"
              >
                Clear color focus
              </button>
            )}
          </div>

          {/* Filter controls: Category buttons + Dependent Subcategory dropdown */}
          <div className="flex min-w-0 flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div
              ref={filterScrollRef}
              onPointerDown={handleFilterPointerDown}
              onPointerMove={handleFilterPointerMove}
              onPointerUp={handleFilterPointerUp}
              onPointerLeave={handleFilterPointerUp}
              onPointerCancel={handleFilterPointerUp}
              role="group"
              aria-label="Filter color chart by category"
              className="no-scrollbar flex w-full min-w-0 flex-1 touch-pan-x select-none flex-nowrap items-center gap-2 overflow-x-auto pb-1 cursor-grab active:cursor-grabbing lg:cursor-auto"
            >
              <button
                type="button"
                onClick={() => handleSelectCategory('all')}
                className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  selectedCategory === 'all'
                    ? 'border-accent bg-accent text-accent-text'
                    : 'border-subtle bg-recessed text-secondary hover:border-strong hover:text-primary'
                }`}
              >
                All Categories
              </button>
              {ANALYTICS_CATEGORY_ORDER.map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => handleSelectCategory(cat)}
                    className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'border-accent bg-accent text-accent-text'
                        : 'border-subtle bg-recessed text-secondary hover:border-strong hover:text-primary'
                    }`}
                  >
                    {CATEGORY_LABELS[cat]}
                  </button>
                );
              })}
            </div>

            <label className="flex shrink-0 items-center gap-2 text-xs text-secondary">
              <span className="whitespace-nowrap font-medium">Subcategory</span>
              <select
                value={selectedSubcategory}
                onChange={(e) => {
                  setSelectedSubcategory(e.target.value);
                  setActiveColorKey(null);
                }}
                disabled={availableSubcategories.length === 0}
                className="min-h-[34px] max-w-[200px] rounded-lg border border-subtle bg-recessed px-2.5 py-1 text-xs text-primary outline-none transition-colors focus:border-accent focus:bg-surface disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                <option value="all">
                  All ({availableSubcategories.reduce((acc, s) => acc + s.count, 0)})
                </option>
                {availableSubcategories.map((sub) => (
                  <option key={sub.value} value={sub.value}>
                    {sub.label} ({sub.count})
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {chartItems.length === 0 ? (
          <div className="py-12 text-center text-sm text-muted">
            No items match this category and subcategory filter.
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-12 md:items-center">
            {/* Pure CSS Conic-Gradient Donut Chart */}
            <div className="flex flex-col items-center justify-center md:col-span-5">
              <div
                role="img"
                aria-label={`Color distribution chart covering ${chartItems.length} items`}
                className="relative flex h-52 w-52 items-center justify-center rounded-full border border-subtle/60 shadow-inner transition-all duration-200 sm:h-56 sm:w-56"
                style={{ background: donutGradient }}
              >
                <div className="flex h-32 w-32 flex-col items-center justify-center rounded-full border border-subtle bg-surface px-3 text-center shadow-sm sm:h-36 sm:w-36">
                  {activeColorSlice ? (
                    <>
                      <span
                        className="mb-1 h-3 w-3 rounded-full border border-strong/50"
                        style={{ backgroundColor: activeColorSlice.hex }}
                        aria-hidden="true"
                      />
                      <span className="font-mono-tabular text-2xl font-semibold text-primary leading-none">
                        {activeColorSlice.count}
                      </span>
                      <span className="mt-1 max-w-full truncate text-xs font-medium text-primary">
                        {activeColorSlice.label}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-secondary">
                        {activeColorSlice.pct}%
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="font-mono-tabular text-3xl font-semibold text-primary leading-none">
                        {chartItems.length}
                      </span>
                      <span className="mt-1 text-xs font-medium text-secondary">
                        {chartItems.length === 1 ? 'item' : 'items'}
                      </span>
                      <span className="text-[11px] text-muted">
                        {colorSlices.length} {colorSlices.length === 1 ? 'color' : 'colors'}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Clickable Legend */}
            <div className="md:col-span-7">
              <ul className="thin-scrollbar grid max-h-[240px] grid-cols-1 gap-1.5 overflow-y-auto pr-1.5 sm:grid-cols-2">
                {colorSlices.map((slice) => {
                  const isFocused = activeColorKey === slice.key;
                  const dimmed = Boolean(activeColorKey) && !isFocused;
                  return (
                    <li key={slice.key}>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveColorKey((prev) => (prev === slice.key ? null : slice.key))
                        }
                        aria-pressed={isFocused}
                        className={`flex min-h-[40px] w-full items-center justify-between gap-2.5 rounded-lg border px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                          isFocused
                            ? 'border-accent bg-accent-soft'
                            : dimmed
                              ? 'border-subtle bg-recessed text-secondary hover:border-strong hover:bg-surface-hover'
                              : 'border-subtle bg-recessed hover:border-strong hover:bg-surface-hover'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={`h-3.5 w-3.5 shrink-0 rounded-full border border-strong/50 ${
                              dimmed ? 'opacity-45' : ''
                            }`}
                            style={{ backgroundColor: slice.hex }}
                            aria-hidden="true"
                          />
                          <span
                            className={`truncate font-medium ${
                              dimmed ? 'text-secondary' : 'text-primary'
                            }`}
                          >
                            {slice.label}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2 font-mono-tabular">
                          <span
                            className={`font-semibold ${
                              dimmed ? 'text-secondary' : 'text-primary'
                            }`}
                          >
                            {slice.count}
                          </span>
                          <span className="w-9 text-right text-secondary">{slice.pct}%</span>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>

              {/* Compact item preview when a color legend row is selected */}
              {activeColorSlice && (
                <div className="mt-3 rounded-lg border border-subtle bg-recessed px-3 py-2.5">
                  <p className="text-[11px] font-medium text-secondary">
                    {activeColorSlice.label} pieces ({activeColorSlice.count})
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-primary">
                    {activeColorSlice.items.map((it) => formatItemLabel(it)).join(' · ')}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* 3. Category & Subcategory Breakdown + Most Used */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Category & Subcategory Breakdown */}
        <section className="rounded-xl border border-subtle bg-surface p-4 sm:p-5">
          <div className="border-b border-subtle pb-3">
            <h2 className="font-display text-base font-semibold text-primary">
              Category &amp; Subcategory Breakdown
            </h2>
          </div>

          {items.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">
              Add items to your closet to see category breakdowns.
            </p>
          ) : (
            <ul className="mt-4 flex flex-col gap-2">
              {categoryBreakdown.map((cat) => {
                const isExpanded = Boolean(expandedCategories[cat.category]);
                const barWidth =
                  cat.count > 0 ? Math.max(4, Math.round((cat.count / maxCategoryCount) * 100)) : 0;
                const canExpand = cat.subcategories.length > 0;

                return (
                  <li key={cat.category} className="rounded-lg border border-subtle bg-recessed">
                    <button
                      type="button"
                      disabled={!canExpand}
                      onClick={() => canExpand && toggleCategoryExpand(cat.category)}
                      aria-expanded={canExpand ? isExpanded : undefined}
                      className="flex w-full flex-col gap-1.5 px-3 py-2.5 text-left transition-colors hover:bg-surface-hover disabled:cursor-default disabled:hover:bg-transparent cursor-pointer rounded-lg"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate font-medium text-primary">{cat.label}</span>
                          {canExpand &&
                            (isExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                            ))}
                        </div>
                        <div className="flex shrink-0 items-center gap-2 font-mono-tabular">
                          <span className="font-semibold text-primary">{cat.count}</span>
                          <span className="w-9 text-right text-secondary">{cat.pct}%</span>
                        </div>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-track">
                        <div
                          className="h-full rounded-full bg-accent transition-all duration-300"
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                    </button>

                    {canExpand && isExpanded && (
                      <ul className="space-y-1.5 border-t border-subtle/70 bg-surface/50 px-3 py-2.5">
                        {cat.subcategories.map((sub) => {
                          const subPct =
                            cat.count > 0 ? Math.round((sub.count / cat.count) * 100) : 0;
                          return (
                            <li key={sub.value} className="text-[11px]">
                              <div className="flex items-center justify-between gap-2 text-secondary">
                                <span className="truncate">{sub.label}</span>
                                <span className="shrink-0 font-mono-tabular text-secondary">
                                  {sub.count} · {subPct}%
                                </span>
                              </div>
                              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-track">
                                <div
                                  className="h-full rounded-full bg-accent/75 transition-all duration-300"
                                  style={{ width: `${Math.max(5, subPct)}%` }}
                                />
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Most Used (Outfits + Trips Combined & Scrollable) */}
        <div className="relative lg:min-h-[340px]">
          <section className="flex flex-col rounded-xl border border-subtle bg-surface p-4 sm:p-5 lg:absolute lg:inset-0 lg:h-full">
            <div className="flex shrink-0 flex-col items-start gap-2.5 border-b border-subtle pb-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 shrink-0 text-secondary" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-primary">
                  Most Used
                </h2>
              </div>

              <div
                role="group"
                aria-label="Sort most used items by"
                className="inline-flex items-center rounded-lg border border-subtle bg-recessed p-0.5 text-[11px]"
              >
                {(
                  [
                    { id: 'outfits', label: 'Outfits' },
                    { id: 'trips', label: 'Trips' },
                    { id: 'combined', label: 'Combined' },
                  ] as const
                ).map(({ id, label }) => {
                  const active = mostUsedSort === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setMostUsedSort(id)}
                      aria-pressed={active}
                      className={`min-h-[30px] rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer whitespace-nowrap sm:min-h-[28px] ${
                        active
                          ? 'bg-accent text-accent-text'
                          : 'text-secondary hover:text-primary'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {mostUsedItems.length === 0 ? (
              <p className="flex flex-1 items-center justify-center py-8 text-center text-sm text-secondary">
                Save outfits or pack items in trips to track your most used pieces.
              </p>
            ) : (
              <ul className="thin-scrollbar mt-2 min-h-0 max-h-[340px] flex-1 divide-y divide-subtle overflow-y-auto pr-1.5 lg:max-h-none">
                {mostUsedItems.map(({ item, outfitsCount, tripsCount }, idx) => (
                  <li key={item.item_id} className="flex items-center gap-3 py-2.5">
                    <span className="w-5 shrink-0 text-center font-mono-tabular text-xs font-semibold text-secondary">
                      {idx + 1}
                    </span>
                    <div className="h-12 w-10 shrink-0 overflow-hidden rounded-md border border-subtle bg-surface-hover">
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
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-primary">
                          {formatItemLabel(item)}
                        </p>
                        <p className="truncate text-[11px] text-secondary">
                          {CATEGORY_LABELS[item.category]} · {titleCase(item.subcategory)}
                          {item.unavailable ? ' · Unavailable' : ''}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono-tabular text-[11px] font-medium text-accent whitespace-nowrap sm:text-right">
                        {outfitsCount} {outfitsCount === 1 ? 'outfit' : 'outfits'} · {tripsCount}{' '}
                        {tripsCount === 1 ? 'trip' : 'trips'}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {/* 4. Unused in Saved Outfits */}
      <div className="mt-5 pb-6">
        <section className="rounded-xl border border-subtle bg-surface p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-primary">
              Unused in Saved Outfits
            </h2>
            <span className="font-mono-tabular text-xs font-medium text-secondary">
              {unusedItems.length} of {items.length} · {unusedPct}%
            </span>
          </div>

          {unusedItems.length === 0 ? (
            <p className="mt-2.5 text-xs text-secondary">
              Every piece appears in at least one saved outfit.
            </p>
          ) : (
            <div className="mt-3">
              <button
                type="button"
                onClick={() => setUnusedExpanded((prev) => !prev)}
                aria-expanded={unusedExpanded}
                className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg border border-strong bg-recessed px-3 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-surface-hover cursor-pointer"
              >
                <span>
                  {unusedExpanded
                    ? 'Hide unused items'
                    : `Show ${unusedItems.length} unused ${unusedItems.length === 1 ? 'item' : 'items'}`}
                </span>
                {unusedExpanded ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>

              {unusedExpanded && (
                <ul className="thin-scrollbar mt-3 max-h-[260px] divide-y divide-subtle overflow-y-auto rounded-lg border border-subtle bg-recessed px-3 pr-2">
                  {unusedItems.map((item) => (
                    <li key={item.item_id} className="flex items-center gap-3 py-2.5">
                      <div className="h-10 w-8 shrink-0 overflow-hidden rounded border border-subtle bg-surface">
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
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-primary">
                          {formatItemLabel(item)}
                        </p>
                        <p className="truncate text-[11px] text-secondary">
                          {CATEGORY_LABELS[item.category]} · {titleCase(item.subcategory)}
                          {item.unavailable ? ' · Unavailable' : ''}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      </div>
      </div>
    </div>
  );
}
