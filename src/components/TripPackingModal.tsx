import { useEffect, useMemo, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import {
  CATEGORY_LABELS,
  CATEGORIES,
  formatItemLabel,
  formatMaterials,
  type Category,
  type WardrobeItem,
} from '../types/closet';
import { GarmentThumbnail } from './GarmentThumbnail';

export interface TripPackingModalProps {
  open: boolean;
  initialSelectedIds: string[];
  initialIncludeUnavailable: boolean;
  wardrobeItems: WardrobeItem[];
  images: Record<string, string>;
  imageVersions?: Record<string, number>;
  imageCacheBustVersion?: number;
  onClose: () => void;
  onApply: (selectedIds: string[]) => void;
}

export function TripPackingModal({
  open,
  initialSelectedIds,
  initialIncludeUnavailable,
  wardrobeItems,
  images,
  imageVersions = {},
  imageCacheBustVersion = 0,
  onClose,
  onApply,
}: TripPackingModalProps) {
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | Category>('all');
  const [includeUnavailable, setIncludeUnavailable] = useState(initialIncludeUnavailable);

  const validIdSet = useMemo(
    () => new Set(wardrobeItems.map((it) => String(it.item_id))),
    [wardrobeItems]
  );

  useEffect(() => {
    if (!open) return;
    setCheckedIds(initialSelectedIds.filter((id) => validIdSet.has(id)));
    setIncludeUnavailable(initialIncludeUnavailable);
    setSearchQuery('');
    setCategoryFilter('all');
  }, [open, initialSelectedIds, initialIncludeUnavailable, validIdSet]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const checkedSet = useMemo(() => new Set(checkedIds), [checkedIds]);

  const baseItems = useMemo(
    () => (includeUnavailable ? wardrobeItems : wardrobeItems.filter((i) => !i.unavailable)),
    [wardrobeItems, includeUnavailable]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return baseItems.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (!q) return true;
      const haystack = [
        formatItemLabel(item),
        item.brand,
        item.subcategory,
        item.color_family,
        item.color_note,
        item.tag_size,
        ...item.use_tags,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [baseItems, categoryFilter, searchQuery]);

  const toggleItem = (id: string) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-scrim p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trip-packing-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-drawer-up flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-subtle bg-surface shadow-xl sm:max-w-3xl sm:rounded-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-subtle bg-recessed px-4 py-3.5 sm:px-6">
          <div>
            <h2
              id="trip-packing-modal-title"
              className="font-display text-lg font-semibold text-primary"
            >
              Add / Remove Packing Items
            </h2>
            <p className="text-xs text-secondary">
              Check the pieces you want to bring on this trip.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-subtle bg-surface text-secondary transition-colors hover:border-strong hover:text-primary cursor-pointer md:h-8 md:w-8"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-primary">
              Select Closet Items ({checkedIds.length} packed)
            </span>
            {checkedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setCheckedIds([])}
                className="text-xs font-medium text-muted hover:text-primary cursor-pointer"
              >
                Uncheck all
              </button>
            )}
          </div>

          <div className="mt-2.5 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search closet items by name, brand, or color..."
                className="min-h-[40px] w-full rounded-lg border border-subtle bg-recessed py-1.5 pr-3 pl-9 text-sm text-primary placeholder:text-muted outline-none transition-colors focus:border-accent focus:bg-surface"
              />
            </div>
            <label className="inline-flex min-h-[36px] shrink-0 items-center gap-2 text-xs font-medium text-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={includeUnavailable}
                onChange={(e) => setIncludeUnavailable(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-strong text-accent focus:ring-accent"
              />
              <span>Include unavailable items</span>
            </label>
          </div>

          <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`min-h-[34px] shrink-0 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                categoryFilter === 'all'
                  ? 'border-accent bg-accent text-accent-text'
                  : 'border-subtle bg-recessed text-secondary hover:border-strong hover:text-primary'
              }`}
            >
              All ({baseItems.length})
            </button>
            {CATEGORIES.map((cat) => {
              const count = baseItems.filter((i) => i.category === cat).length;
              if (count === 0) return null;
              const active = categoryFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`min-h-[34px] shrink-0 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'border-accent bg-accent text-accent-text'
                      : 'border-subtle bg-recessed text-secondary hover:border-strong hover:text-primary'
                  }`}
                >
                  {CATEGORY_LABELS[cat]} ({count})
                </button>
              );
            })}
          </div>

          {wardrobeItems.length === 0 ? (
            <div className="mt-3 rounded-xl border border-dashed border-strong bg-recessed px-4 py-8 text-center text-xs text-muted">
              Your closet is empty. Add items in the Closet tab first.
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="mt-3 rounded-xl border border-dashed border-strong bg-recessed px-4 py-8 text-center text-xs text-muted">
              No closet items match your current filter.
            </div>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
              {filteredItems.map((item) => {
                const idStr = String(item.item_id);
                const isChecked = checkedSet.has(idStr);
                const matLabel = formatMaterials(item.materials);
                return (
                  <label
                    key={item.item_id}
                    className={`group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border text-left transition-all select-none ${
                      isChecked
                        ? 'border-accent bg-accent-soft ring-1 ring-accent'
                        : 'border-subtle bg-recessed hover:border-strong hover:bg-surface-hover'
                    } ${item.unavailable ? 'opacity-70' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleItem(idStr)}
                      className="sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className={`absolute top-2 right-2 z-10 flex h-6 w-6 items-center justify-center rounded-md border shadow-sm transition-colors ${
                        isChecked
                          ? 'border-accent bg-accent text-accent-text'
                          : 'border-strong bg-surface/95 text-transparent'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                    </span>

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
                      className="aspect-[4/5] w-full"
                    />

                    <div className="flex flex-1 flex-col justify-between gap-0.5 p-2">
                      <span className="line-clamp-2 text-xs font-semibold leading-snug text-primary">
                        {formatItemLabel(item)}
                      </span>
                      <span className="truncate text-[11px] text-secondary">
                        {CATEGORY_LABELS[item.category]}
                        {item.tag_size ? ` · ${item.tag_size}` : ''}
                      </span>
                      {matLabel && (
                        <span className="truncate text-[10px] text-muted">{matLabel}</span>
                      )}
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="pb-modal-safe flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-subtle bg-recessed px-4 py-3 sm:px-6">
          <span className="text-xs text-muted">
            {checkedIds.length === 0
              ? 'No items selected'
              : `${checkedIds.length} ${checkedIds.length === 1 ? 'item' : 'items'} selected`}
          </span>
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-lg border border-strong bg-surface px-4 py-2 text-xs font-medium text-primary hover:bg-surface-hover cursor-pointer md:min-h-[38px]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onApply(checkedIds)}
              className="min-h-[44px] rounded-lg bg-btn-primary px-4 py-2 text-xs font-medium text-btn-primary-text transition-colors hover:bg-btn-primary-hover cursor-pointer md:min-h-[38px]"
            >
              Apply Items
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
