import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  CheckSquare,
  ChevronDown,
  Copy,
  ImagePlus,
  LayoutGrid,
  List,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { readApiJson } from '../lib/api';
import {
  isLikelyImageFile,
  processCapturedPhoto,
  processImageDataUrl,
} from '../lib/imagePipeline';
import { generateNextItemId } from '../lib/storage';
import {
  CATEGORY_LABELS,
  CATEGORY_SUBTYPES,
  CATEGORIES,
  COLOR_FAMILIES,
  COLOR_SWATCHES,
  formatAutoItemLabel,
  formatItemLabel,
  formatMaterials,
  type Category,
  type ColorFamily,
  type WardrobeData,
  type WardrobeItem,
} from '../types/closet';
import { AddItemModal } from './AddItemModal';
import {
  DEFAULT_RECOLOR_OPTIONS,
  exportRecoloredThumbnail,
  hasRecolorChanges,
  type RecolorOptions,
} from '../lib/thumbnailTools';
import { GarmentThumbnail } from './GarmentThumbnail';
import { ThumbnailStudioControls } from './ThumbnailStudioControls';

interface ClosetTabProps {
  wardrobe: WardrobeData;
  images: Record<string, string>;
  imageVersions?: Record<string, number>;
  imageCacheBustVersion?: number;
  onAddItem: (item: WardrobeItem, compressedImageDataUrl: string | null) => Promise<void>;
  onAddMultipleItems: (
    items: WardrobeItem[],
    compressedImageDataUrl?: string | null
  ) => Promise<void>;
  onUpdateItem: (item: WardrobeItem) => void;
  onUpdateItems?: (itemIds: number[], patch: Partial<WardrobeItem>) => void;
  onDuplicateItem: (item: WardrobeItem) => Promise<number | null>;
  onReplaceItemPhoto: (item: WardrobeItem, compressedImageDataUrl: string) => Promise<string | void>;
  onClearItemPhoto: (item: WardrobeItem) => Promise<void>;
  onDeleteItem: (item: WardrobeItem) => Promise<void>;
  demoMode?: boolean;
}

type SortKey = 'added' | 'alphabetical' | 'color';
type ViewMode = 'grid' | 'list';

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

interface InspectorPanelProps {
  item: WardrobeItem;
  imageSrc: string | null;
  imageVersion?: number | string;
  onClose: () => void;
  onSave: (updated: WardrobeItem) => void;
  onDuplicate: (draft: WardrobeItem) => Promise<void>;
  onReplacePhoto: (item: WardrobeItem, dataUrl: string) => Promise<string | void>;
  onClearPhoto: (item: WardrobeItem) => Promise<void>;
  onRequestDelete: (item: WardrobeItem) => void;
  demoMode?: boolean;
}

interface InspectorPhotoStudioProps {
  item: any;
  label: string;
  imageSrc: string | null;
  imageVersion?: number | string;
  photoBusy: boolean;
  photoError: string | null;
  saving: boolean;
  recolorResetKey: number;
  onOptionsChange: (options: RecolorOptions) => void;
  onTakePhoto: () => void;
  onPickGallery: () => void;
  onSearchWebPhoto: () => void;
  searchingPhoto: boolean;
  onClearPhotoClick: () => void;
  onCommitStudio: (result: { dataUrl: string }) => Promise<void>;
  demoMode?: boolean;
}

const InspectorPhotoStudio = memo(function InspectorPhotoStudio({
  item,
  label,
  imageSrc,
  imageVersion,
  photoBusy,
  photoError,
  saving,
  recolorResetKey,
  onOptionsChange,
  onTakePhoto,
  onPickGallery,
  onSearchWebPhoto,
  searchingPhoto,
  onClearPhotoClick,
  onCommitStudio,
  demoMode = false,
}: InspectorPhotoStudioProps) {
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);

  useEffect(() => {
    setPreviewSrc(null);
  }, [item.item_id, imageSrc, recolorResetKey]);

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative aspect-[3/4] w-44 overflow-hidden rounded-lg border border-subtle sm:w-48">
        <GarmentThumbnail
          src={previewSrc ?? imageSrc}
          version={imageVersion}
          alt={label}
          category={item.category}
          subType={item.subcategory}
          colorFamily={item.color_family}
          className="h-full w-full"
        />
        {photoBusy && (
          <div className="absolute inset-0 flex items-center justify-center bg-app/80 text-xs font-medium text-primary">
            Updating...
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          disabled={photoBusy || searchingPhoto}
          onClick={onTakePhoto}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-strong bg-surface px-2.5 py-1.5 text-xs font-medium text-primary transition-colors hover:border-primary disabled:opacity-50 cursor-pointer md:hidden"
        >
          <Camera className="h-3.5 w-3.5" aria-hidden="true" />
          Take Photo
        </button>
        <button
          type="button"
          disabled={photoBusy || searchingPhoto}
          onClick={onPickGallery}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-strong bg-surface px-2.5 py-1.5 text-xs font-medium text-primary transition-colors hover:border-primary disabled:opacity-50 cursor-pointer md:min-h-[34px]"
        >
          <ImagePlus className="h-3.5 w-3.5 md:h-3 md:w-3" aria-hidden="true" />
          Gallery
        </button>
        <button
          type="button"
          disabled={photoBusy || searchingPhoto || demoMode}
          title={demoMode ? 'Not available in Demo Mode' : undefined}
          onClick={onSearchWebPhoto}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-strong bg-surface px-2.5 py-1.5 text-xs font-medium text-accent transition-colors hover:border-accent disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer md:min-h-[34px]"
        >
          {searchingPhoto ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin md:h-3 md:w-3" aria-hidden="true" />
              Searching...
            </>
          ) : (
            <>
              <Search className="h-3.5 w-3.5 md:h-3 md:w-3" aria-hidden="true" />
              Search photo
            </>
          )}
        </button>
        {imageSrc && (
          <button
            type="button"
            disabled={photoBusy || searchingPhoto}
            onClick={() => {
              setPreviewSrc(null);
              onClearPhotoClick();
            }}
            className="inline-flex min-h-[44px] items-center px-2 text-xs font-medium text-secondary hover:text-danger-text disabled:opacity-50 cursor-pointer md:min-h-[34px]"
          >
            Use icon
          </button>
        )}
      </div>
      {demoMode && (
        <p className="text-[11px] text-muted">
          Web photo search · Not available in Demo Mode
        </p>
      )}
      {imageSrc && (
        <div className="w-full pt-1">
          <ThumbnailStudioControls
            sourceDataUrl={imageSrc}
            onPreviewChange={setPreviewSrc}
            onOptionsChange={onOptionsChange}
            resetKey={recolorResetKey}
            onCommit={async (result) => {
              await onCommitStudio(result);
              setPreviewSrc(null);
            }}
            disabled={photoBusy || saving}
          />
        </div>
      )}
      {photoError && (
        <p className="rounded-lg bg-danger-bg px-2.5 py-1.5 text-center text-xs text-danger-text">
          {photoError}
        </p>
      )}
    </div>
  );
});

interface ClosetItemCardProps {
  item: WardrobeItem;
  imgSrc: string | null;
  imgVersion?: number | string;
  isSelected: boolean;
  onSelect: (itemId: number) => void;
  selectMode: boolean;
  isBulkSelected: boolean;
  onBulkSelect: (itemId: number) => void;
  onToggleAvailable: (item: WardrobeItem) => void;
}

const ClosetGridCard = memo(function ClosetGridCard({
  item,
  imgSrc,
  imgVersion,
  isSelected,
  onSelect,
  selectMode,
  isBulkSelected,
  onBulkSelect,
  onToggleAvailable,
}: ClosetItemCardProps) {
  const label = formatItemLabel(item);
  const matSummary = formatMaterials(item.materials);
  const qty = item.quantity ?? 1;

  return (
    <div
      onClick={() => {
        if (selectMode) onBulkSelect(item.item_id);
        else onSelect(item.item_id);
      }}
      className={`group relative flex h-full flex-col overflow-hidden rounded-xl border bg-surface text-left transition-all duration-150 cursor-pointer ${
        item.unavailable ? 'opacity-60' : ''
      } ${
        selectMode && isBulkSelected
          ? 'border-accent ring-2 ring-accent/30 bg-accent-soft'
          : isSelected
            ? 'border-accent ring-2 ring-accent/15'
            : 'border-subtle hover:-translate-y-0.5 hover:border-strong'
      }`}
    >
      {selectMode ? (
        <span
          aria-hidden="true"
          className={`absolute top-2 left-2 z-10 flex h-6 w-6 items-center justify-center rounded-md border shadow-sm transition-colors ${
            isBulkSelected ? 'border-accent bg-accent text-accent-text' : 'border-strong bg-surface/95 text-transparent'
          }`}
        >
          <Check className="h-3.5 w-3.5 stroke-[2.5]" />
        </span>
      ) : (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleAvailable(item);
          }}
          title={item.unavailable ? 'Mark as available' : 'Mark as unavailable'}
          className={`absolute top-2 left-2 z-10 rounded-full px-2 py-0.5 text-[10px] font-semibold shadow-sm transition-colors cursor-pointer ${
            item.unavailable
              ? 'bg-danger-bg text-danger-text border border-danger/30'
              : 'bg-surface/90 text-secondary border border-subtle hover:bg-surface hover:text-primary'
          }`}
        >
          {item.unavailable ? 'Unavailable' : 'Available'}
        </button>
      )}

      <GarmentThumbnail
        src={imgSrc}
        version={imgVersion}
        alt={label}
        category={item.category}
        subType={item.subcategory}
        colorFamily={item.color_family}
        className="aspect-[3/4] w-full"
      />
      <div className="flex flex-1 flex-col p-3">
        <span className="line-clamp-2 text-sm font-medium leading-snug text-primary">
          {label}
        </span>
        <span className="mt-1.5 text-xs text-secondary font-mono-tabular">
          {item.tag_size ? `Size ${item.tag_size} · ` : ''}Qty {qty}
        </span>
        {matSummary && (
          <span className="mt-1 truncate text-[11px] text-muted">
            {matSummary}
          </span>
        )}
      </div>
    </div>
  );
});

const ClosetListRow = memo(function ClosetListRow({
  item,
  imgSrc,
  imgVersion,
  isSelected,
  onSelect,
  selectMode,
  isBulkSelected,
  onBulkSelect,
  onToggleAvailable,
}: ClosetItemCardProps) {
  const label = formatItemLabel(item);
  const matSummary = formatMaterials(item.materials);
  const qty = item.quantity ?? 1;

  return (
    <div
      onClick={() => {
        if (selectMode) onBulkSelect(item.item_id);
        else onSelect(item.item_id);
      }}
      className={`flex w-full items-center gap-4 px-4 py-3 text-left transition-colors cursor-pointer ${
        item.unavailable ? 'opacity-60' : ''
      } ${
        selectMode && isBulkSelected ? 'bg-accent/[0.12]' : isSelected ? 'bg-accent/[0.08]' : 'hover:bg-recessed'
      }`}
    >
      {selectMode && (
        <span
          aria-hidden="true"
          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border shadow-sm transition-colors ${
            isBulkSelected ? 'border-accent bg-accent text-accent-text' : 'border-strong bg-surface text-transparent'
          }`}
        >
          <Check className="h-3 w-3 stroke-[2.5]" />
        </span>
      )}
      <div className="h-14 w-11 shrink-0 overflow-hidden rounded-md border border-subtle">
        <GarmentThumbnail
          src={imgSrc}
          version={imgVersion}
          alt={label}
          category={item.category}
          subType={item.subcategory}
          colorFamily={item.color_family}
          className="h-full w-full"
          compact
        />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-medium text-primary">
            {label}
          </p>
          {item.unavailable && (
            <span className="shrink-0 rounded bg-danger-bg px-1.5 py-0.5 text-[10px] font-semibold text-danger-text border border-danger/25">
              Unavailable
            </span>
          )}
        </div>
        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-secondary">
          <span
            className="inline-block h-2 w-2 rounded-full border border-primary/15"
            style={{ backgroundColor: COLOR_SWATCHES[item.color_family] }}
            aria-hidden="true"
          />
          <span>{CATEGORY_LABELS[item.category]}</span>
          <span aria-hidden="true">·</span>
          <span className="capitalize">{item.subcategory}</span>
          {matSummary && (
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <span aria-hidden="true">·</span>
              <span className="truncate">{matSummary}</span>
            </span>
          )}
        </p>
      </div>
      <div className="hidden shrink-0 items-center gap-3 text-right text-xs font-mono-tabular text-secondary sm:flex">
        {!selectMode && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleAvailable(item);
            }}
            className={`rounded px-2 py-1 text-[11px] font-medium border transition-colors cursor-pointer ${
              item.unavailable
                ? 'bg-danger-bg text-danger-text border-danger/30 hover:bg-danger/20'
                : 'bg-surface text-secondary border-subtle hover:text-primary hover:border-strong'
            }`}
          >
            {item.unavailable ? 'Unavailable' : 'Available'}
          </button>
        )}
        <div>
          {item.tag_size && <div>Size {item.tag_size}</div>}
          <div className="text-muted">Qty {qty}</div>
        </div>
      </div>
    </div>
  );
});

const InspectorPanel = memo(function InspectorPanel({
  item,
  imageSrc,
  imageVersion,
  onClose,
  onSave,
  onDuplicate,
  onReplacePhoto,
  onClearPhoto,
  onRequestDelete,
  demoMode = false,
}: InspectorPanelProps) {
  const [draft, setDraft] = useState<Omit<WardrobeItem, 'quantity' | 'materials'> & {
    quantity: number | '';
    materials: { fiber: string; pct: number | '' }[];
  }>(item);
  const [saving, setSaving] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [searchingPhoto, setSearchingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const recolorOptionsRef = useRef<RecolorOptions>(DEFAULT_RECOLOR_OPTIONS);
  const [recolorResetKey, setRecolorResetKey] = useState(0);
  const panelRef = useRef<HTMLFormElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const [showMeasurements, setShowMeasurements] = useState(
    Boolean(
      item.measurements.waist_in ||
        item.measurements.inseam_in ||
        item.measurements.rise_in ||
        item.measurements.pit_to_pit_in ||
        item.measurements.length_in
    )
  );

  useEffect(() => {
    setDraft(item);
    recolorOptionsRef.current = DEFAULT_RECOLOR_OPTIONS;
    setRecolorResetKey((k) => k + 1);
    setShowMeasurements(
      Boolean(
        item.measurements.waist_in ||
          item.measurements.inseam_in ||
          item.measurements.rise_in ||
          item.measurements.pit_to_pit_in ||
          item.measurements.length_in
      )
    );
  }, [item]);

  const handleRecolorOptionsChange = useCallback((options: RecolorOptions) => {
    recolorOptionsRef.current = options;
  }, []);

  const handleTakePhoto = useCallback(() => {
    cameraInputRef.current?.click();
  }, []);

  const handlePickGallery = useCallback(() => {
    galleryInputRef.current?.click();
  }, []);

  const handleSearchWebPhoto = useCallback(async () => {
    if (demoMode) {
      setPhotoError('Live photo search is disabled in Demo Mode — paste or upload an image instead.');
      return;
    }
    const queryText = [
      draft.brand.trim(),
      draft.color_note.trim() || draft.color_family,
      draft.title?.trim() || draft.subcategory.trim(),
    ]
      .filter(Boolean)
      .join(' ')
      .trim();

    if (!queryText) {
      setPhotoError('Enter a brand or item description first to search for a photo.');
      return;
    }

    setSearchingPhoto(true);
    setPhotoError(null);
    try {
      const res = await fetch('/api/closet/lookup-product', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: queryText,
          imageOnly: true,
        }),
      });
      const payload = await readApiJson(res, 'Could not search for a product photo.');
      if (typeof payload.image_data_url === 'string' && payload.image_data_url) {
        const processed = await processImageDataUrl(payload.image_data_url);
        await onReplacePhoto(item, processed.compressedDataUrl);
      } else {
        setPhotoError('No matching product photo found — you can take or upload your own.');
      }
    } catch (err) {
      setPhotoError(
        err instanceof Error
          ? err.message
          : 'Could not search for a photo — you can take or upload your own.'
      );
    } finally {
      setSearchingPhoto(false);
    }
  }, [demoMode, draft, item, onReplacePhoto]);

  const handlePhotoFile = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      setPhotoBusy(true);
      setPhotoError(null);
      try {
        const processed = await processCapturedPhoto(file);
        await onReplacePhoto(item, processed.compressedDataUrl);
      } catch (err) {
        setPhotoError(err instanceof Error ? err.message : 'Unable to update photo.');
      } finally {
        setPhotoBusy(false);
      }
    },
    [item, onReplacePhoto]
  );

  const handlePhotoDataUrl = useCallback(
    async (dataUrl: string) => {
      setPhotoBusy(true);
      setPhotoError(null);
      try {
        const processed = await processImageDataUrl(dataUrl);
        await onReplacePhoto(item, processed.compressedDataUrl);
      } catch (err) {
        setPhotoError(err instanceof Error ? err.message : 'Unable to update photo.');
      } finally {
        setPhotoBusy(false);
      }
    },
    [item, onReplacePhoto]
  );

  const handlePhotoUrl = useCallback(
    async (url: string) => {
      if (demoMode) {
        setPhotoError('Remote image URL loading is disabled in Demo Mode — paste or upload an image file instead.');
        return;
      }
      setPhotoBusy(true);
      setPhotoError(null);
      try {
        const res = await fetch('/api/closet/lookup-product', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: url, imageOnly: true }),
        });
        const payload = await readApiJson(res, 'Could not load pasted image URL.');
        if (typeof payload.image_data_url === 'string' && payload.image_data_url) {
          const processed = await processImageDataUrl(payload.image_data_url);
          await onReplacePhoto(item, processed.compressedDataUrl);
        } else {
          setPhotoError('Could not load an image from the pasted clipboard item.');
        }
      } catch (err) {
        setPhotoError(err instanceof Error ? err.message : 'Unable to load pasted image.');
      } finally {
        setPhotoBusy(false);
      }
    },
    [demoMode, item, onReplacePhoto]
  );

  useEffect(() => {
    const onDocumentPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented || photoBusy || searchingPhoto) return;
      const isElementVisible = (el: Element | null) =>
        Boolean(el && el.getClientRects().length > 0);

      const panelEl = panelRef.current;
      // ClosetTab mounts both desktop sidebar and mobile drawer; only handle in the visible one
      if (!isElementVisible(panelEl)) return;

      const target = e.target instanceof Element ? e.target : null;
      const activeDialog = target?.closest('[role="dialog"]');
      const panelDialog = panelEl!.closest('[role="dialog"]');
      if (activeDialog && activeDialog !== panelDialog) return;

      const hasOtherVisibleDialog = Array.from(document.querySelectorAll('[role="dialog"]')).some(
        (dialog) => dialog !== panelDialog && isElementVisible(dialog)
      );
      if (hasOtherVisibleDialog) return;

      const data = e.clipboardData;
      if (!data) return;

      const isInTextField = Boolean(
        target?.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')
      );

      // 1. Real image files/blobs always win, even if a text box is focused
      for (const clipItem of Array.from(data.items ?? [])) {
        if (clipItem.kind === 'file') {
          const file = clipItem.getAsFile();
          if (file && (clipItem.type.startsWith('image/') || isLikelyImageFile(file))) {
            e.preventDefault();
            void handlePhotoFile(file);
            return;
          }
        }
      }

      for (const file of Array.from(data.files ?? [])) {
        if (isLikelyImageFile(file)) {
          e.preventDefault();
          void handlePhotoFile(file);
          return;
        }
      }

      const plainText = data.getData('text/plain').trim();

      // 2. Inline base64 image data URL always wins (nobody wants raw base64 in a text field)
      if (plainText.startsWith('data:image/')) {
        e.preventDefault();
        void handlePhotoDataUrl(plainText);
        return;
      }

      // 3. Right-click "Copy image" on some sites puts only <img src="..."> in text/html
      const html = data.getData('text/html');
      if (html && (!isInTextField || !plainText)) {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const imgSrc = doc.querySelector('img')?.getAttribute('src')?.trim() ?? '';
        if (imgSrc.startsWith('data:image/')) {
          e.preventDefault();
          void handlePhotoDataUrl(imgSrc);
          return;
        }
        if (/^https?:\/\//i.test(imgSrc)) {
          e.preventDefault();
          void handlePhotoUrl(imgSrc);
          return;
        }
      }

      // 4. Direct image URL in plain text when not typing inside a text field
      if (
        !isInTextField &&
        /^https?:\/\/\S+\.(?:jpe?g|png|webp|gif|avif|bmp)(?:[?#]\S*)?$/i.test(plainText)
      ) {
        e.preventDefault();
        void handlePhotoUrl(plainText);
      }
    };

    document.addEventListener('paste', onDocumentPaste, true);
    return () => document.removeEventListener('paste', onDocumentPaste, true);
  }, [handlePhotoDataUrl, handlePhotoFile, handlePhotoUrl, photoBusy, searchingPhoto]);

  const handleClearPhotoClick = useCallback(() => {
    setPhotoBusy(true);
    setPhotoError(null);
    void onClearPhoto(item)
      .catch((err) => {
        setPhotoError(err instanceof Error ? err.message : 'Unable to remove photo.');
      })
      .finally(() => {
        setPhotoBusy(false);
      });
  }, [item, onClearPhoto]);

  const handleCommitStudio = useCallback(
    async (result: { dataUrl: string }) => {
      setPhotoBusy(true);
      setPhotoError(null);
      try {
        await onReplacePhoto(item, result.dataUrl);
        recolorOptionsRef.current = DEFAULT_RECOLOR_OPTIONS;
        setRecolorResetKey((k) => k + 1);
      } catch (err) {
        setPhotoError(
          err instanceof Error ? err.message : 'Unable to save updated thumbnail.'
        );
      } finally {
        setPhotoBusy(false);
      }
    },
    [item, onReplacePhoto]
  );

  const setField = (key: string, value: any) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const setMeasurement = (key: keyof WardrobeItem['measurements'], raw: string) => {
    setDraft((prev) => ({
      ...prev,
      measurements: { ...prev.measurements, [key]: parseOptionalNumber(raw) },
    }));
  };

  const updateMaterial = (idx: number, patch: Partial<{ fiber: string; pct: number | '' }>) => {
    setDraft((prev) => {
      const next = prev.materials.map((m, i) => (i === idx ? { ...m, ...patch } : m));
      return { ...prev, materials: next };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setPhotoError(null);
    try {
      let nextImageFileId = draft.image_file_id;
      const pendingRecolor = recolorOptionsRef.current;
      if (imageSrc && hasRecolorChanges(pendingRecolor)) {
        setPhotoBusy(true);
        const recolored = await exportRecoloredThumbnail(imageSrc, pendingRecolor);
        const savedFileId = await onReplacePhoto(item, recolored.dataUrl);
        if (typeof savedFileId === 'string' && savedFileId) {
          nextImageFileId = savedFileId;
        }
        recolorOptionsRef.current = DEFAULT_RECOLOR_OPTIONS;
        setRecolorResetKey((k) => k + 1);
      }

      const cleanedMaterials = draft.materials
        .filter((m) => m.fiber.trim() && m.pct !== '' && Number(m.pct) > 0)
        .map((m) => ({ fiber: m.fiber.trim().toLowerCase(), pct: Math.round(Number(m.pct)) }));

      onSave({
        ...draft,
        title: draft.title?.trim() || undefined,
        brand: draft.brand.trim(),
        color_note: draft.color_note.trim(),
        tag_size: draft.tag_size.trim(),
        quantity: Math.max(1, Math.round(Number(draft.quantity) || 1)),
        notes: (draft.notes ?? '').trim(),
        image_file_id: nextImageFileId,
        materials: cleanedMaterials,
      });
    } catch (err) {
      setPhotoError(
        err instanceof Error ? err.message : 'Unable to save thumbnail adjustments.'
      );
    } finally {
      setPhotoBusy(false);
      setSaving(false);
    }
  };

  const autoLabel = formatAutoItemLabel(draft);
  const subTypeOptions = CATEGORY_SUBTYPES[draft.category];
  const hasCustomSubType = draft.subcategory && !subTypeOptions.includes(draft.subcategory);

  return (
    <form ref={panelRef} onSubmit={handleSave} className="flex h-full flex-col bg-surface">
      {/* Top Bar: Inline Editable Title (no item_id shown) */}
      <div className="flex items-center justify-between gap-2 border-b border-subtle px-4 py-3.5 sm:px-5">
        <input
          type="text"
          value={draft.title ?? ''}
          onChange={(e) => setField('title', e.target.value)}
          placeholder={autoLabel}
          aria-label="Edit garment title"
          className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1.5 py-1 font-display text-lg font-medium text-primary placeholder:text-primary outline-none transition-colors hover:border-subtle focus:border-accent focus:bg-recessed"
        />
        <button
          type="button"
          onClick={onClose}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-secondary transition-colors hover:bg-surface-hover hover:text-primary cursor-pointer md:h-9 md:w-9"
          aria-label="Close inspector"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Editable Content */}
      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            void handlePhotoFile(file);
          }}
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            void handlePhotoFile(file);
          }}
        />
        <InspectorPhotoStudio
          item={draft}
          label={formatItemLabel(draft)}
          imageSrc={imageSrc}
          imageVersion={imageVersion}
          photoBusy={photoBusy}
          searchingPhoto={searchingPhoto}
          photoError={photoError}
          saving={saving}
          recolorResetKey={recolorResetKey}
          onOptionsChange={handleRecolorOptionsChange}
          onTakePhoto={handleTakePhoto}
          onPickGallery={handlePickGallery}
          onSearchWebPhoto={() => void handleSearchWebPhoto()}
          onClearPhotoClick={handleClearPhotoClick}
          onCommitStudio={handleCommitStudio}
          demoMode={demoMode}
        />

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="block text-xs font-medium text-secondary">Category</span>
            <select
              value={draft.category}
              onChange={(e) => {
                const nextCat = e.target.value as Category;
                setDraft((prev) => ({
                  ...prev,
                  category: nextCat,
                  subcategory: CATEGORY_SUBTYPES[nextCat][0] ?? '',
                }));
              }}
              className="mt-1 w-full rounded-lg border border-subtle bg-surface px-2.5 py-2 text-sm text-primary outline-none focus:border-accent"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-secondary">Subcategory</span>
            <select
              value={draft.subcategory}
              onChange={(e) => setField('subcategory', e.target.value)}
              className="mt-1 w-full rounded-lg border border-subtle bg-surface px-2.5 py-2 text-sm text-primary capitalize outline-none focus:border-accent"
            >
              {hasCustomSubType && <option value={draft.subcategory}>{draft.subcategory}</option>}
              {subTypeOptions.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="block text-xs font-medium text-secondary">Brand</span>
            <input
              type="text"
              value={draft.brand}
              onChange={(e) => setField('brand', e.target.value)}
              className="mt-1 w-full rounded-lg border border-subtle bg-surface px-2.5 py-2 text-sm text-primary outline-none focus:border-accent"
            />
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-secondary">Color Family</span>
            <select
              value={draft.color_family}
              onChange={(e) => setField('color_family', e.target.value as ColorFamily)}
              className="mt-1 w-full rounded-lg border border-subtle bg-surface px-2.5 py-2 text-sm text-primary capitalize outline-none focus:border-accent"
            >
              {COLOR_FAMILIES.map((cf) => (
                <option key={cf} value={cf}>
                  {cf}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="block">
          <span className="block text-xs font-medium text-secondary">Color Note</span>
          <input
            type="text"
            value={draft.color_note}
            onChange={(e) => setField('color_note', e.target.value)}
            placeholder="khaki brown"
            className="mt-1 w-full rounded-lg border border-subtle bg-surface px-2.5 py-2 text-sm text-primary outline-none focus:border-accent"
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="block text-xs font-medium text-secondary">Tag Size</span>
            <input
              type="text"
              value={draft.tag_size}
              onChange={(e) => setField('tag_size', e.target.value)}
              placeholder="34x32"
              className="mt-1 w-full rounded-lg border border-subtle bg-surface px-2.5 py-2 text-sm text-primary font-mono-tabular outline-none focus:border-accent"
            />
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-secondary">Quantity</span>
            <input
              type="number"
              min={1}
              step={1}
              inputMode="numeric"
              value={draft.quantity === '' ? '' : draft.quantity}
              onChange={(e) => {
                const val = e.target.value;
                setField('quantity', val === '' ? '' : Number(val));
              }}
              className="mt-1 w-full rounded-lg border border-subtle bg-surface px-2.5 py-2 text-sm text-primary font-mono-tabular outline-none focus:border-accent"
            />
          </label>
        </div>

        {/* Materials */}
        <div className="border-t border-subtle pt-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-primary">Materials</span>
            <button
              type="button"
              onClick={() =>
                setDraft((prev) => ({
                  ...prev,
                  materials: [...prev.materials, { fiber: '', pct: '' }],
                }))
              }
              className="inline-flex min-h-[44px] items-center text-xs font-medium text-accent hover:underline cursor-pointer md:min-h-0"
            >
              + Add fiber
            </button>
          </div>
          {draft.materials.length === 0 ? (
            <p className="mt-2 text-xs text-muted">No fabric specs recorded yet.</p>
          ) : (
            <div className="mt-2 space-y-2">
              {draft.materials.map((m, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={m.fiber}
                    onChange={(e) => updateMaterial(idx, { fiber: e.target.value })}
                    placeholder="cotton"
                    className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-subtle bg-surface px-2.5 py-2 text-sm text-primary outline-none focus:border-accent md:min-h-0 md:py-1.5"
                  />
                  <div className="flex shrink-0 items-center gap-1">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      inputMode="numeric"
                      value={m.pct === '' ? '' : m.pct}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateMaterial(idx, { pct: val === '' ? '' : Number(val) });
                      }}
                      className="min-h-[44px] w-16 rounded-lg border border-subtle bg-surface px-2 py-2 text-sm text-primary font-mono-tabular outline-none focus:border-accent md:min-h-0 md:py-1.5"
                    />
                    <span className="text-xs text-secondary">%</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        materials: prev.materials.filter((_, i) => i !== idx),
                      }))
                    }
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface-hover hover:text-danger-text cursor-pointer md:h-8 md:w-8"
                    aria-label="Remove fiber"
                  >
                    <X className="h-4 w-4 md:h-3.5 md:w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Strictly User-Driven Additional Notes */}
        <label className="block border-t border-subtle pt-4">
          <span className="block text-xs font-semibold text-primary">Additional Notes</span>
          <textarea
            rows={2}
            value={draft.notes ?? ''}
            onChange={(e) => setField('notes', e.target.value)}
            placeholder="Optional details (e.g. zip-off convertible legs, hang dry only)"
            className="mt-1.5 w-full resize-none rounded-lg border border-subtle bg-surface px-2.5 py-2 text-sm text-primary placeholder:text-muted outline-none focus:border-accent"
          />
        </label>

        {/* Collapsible Optional Measurements */}
        <div className="border-t border-subtle pt-4">
          <button
            type="button"
            onClick={() => setShowMeasurements((s) => !s)}
            className="flex min-h-[44px] w-full items-center justify-between text-left text-xs font-semibold text-primary cursor-pointer md:min-h-0"
            aria-expanded={showMeasurements}
          >
            <span>Optional Measurements (in)</span>
            <ChevronDown
              className={`h-4 w-4 text-secondary transition-transform ${
                showMeasurements ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>
          {showMeasurements && (
            <div className="mt-2.5 grid grid-cols-3 gap-2.5">
              {(
                [
                  ['waist_in', 'Waist'],
                  ['inseam_in', 'Inseam'],
                  ['rise_in', 'Rise'],
                  ['pit_to_pit_in', 'Pit to Pit'],
                  ['length_in', 'Length'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="block">
                  <span className="block text-[11px] text-secondary">{label}</span>
                  <input
                    type="number"
                    step="0.25"
                    inputMode="decimal"
                    value={draft.measurements[key] ?? ''}
                    onChange={(e) => setMeasurement(key, e.target.value)}
                    className="mt-1 w-full rounded-lg border border-subtle bg-surface px-2 py-1.5 text-sm text-primary font-mono-tabular outline-none focus:border-accent"
                  />
                </label>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Action Bar: Red Delete + Blue Save Changes + Copy/Duplicate icon */}
      <div className="pb-modal-safe flex items-center gap-2.5 border-t border-subtle bg-recessed px-4 pt-3.5 sm:px-5 lg:pb-3.5">
        <button
          type="button"
          onClick={() => onRequestDelete(item)}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-danger px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-danger-hover whitespace-nowrap cursor-pointer"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Delete
        </button>
        <button
          type="submit"
          disabled={saving || photoBusy}
          className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-text transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:bg-disabled whitespace-nowrap cursor-pointer"
        >
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
        <button
          type="button"
          disabled={duplicating || saving}
          title="Duplicate item"
          aria-label="Duplicate item"
          onClick={async () => {
            setDuplicating(true);
            try {
              const cleanedMaterials = draft.materials
                .filter((m) => m.fiber.trim() && m.pct !== '' && Number(m.pct) > 0)
                .map((m) => ({ fiber: m.fiber.trim().toLowerCase(), pct: Math.round(Number(m.pct)) }));
              await onDuplicate({
                ...draft,
                title: draft.title?.trim() || undefined,
                brand: draft.brand.trim(),
                color_note: draft.color_note.trim(),
                tag_size: draft.tag_size.trim(),
                quantity: Math.max(1, Math.round(Number(draft.quantity) || 1)),
                notes: (draft.notes ?? '').trim(),
                materials: cleanedMaterials,
              });
            } finally {
              setDuplicating(false);
            }
          }}
          className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-lg border border-strong bg-surface text-primary transition-colors hover:border-primary hover:bg-surface-hover disabled:opacity-50 cursor-pointer"
        >
          <Copy className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </form>
  );
});

export const ClosetTab = memo(function ClosetTab({
  wardrobe,
  images,
  imageVersions = {},
  imageCacheBustVersion = 0,
  onAddItem,
  onAddMultipleItems,
  onUpdateItem,
  onUpdateItems,
  onDuplicateItem,
  onReplaceItemPhoto,
  onClearItemPhoto,
  onDeleteItem,
  demoMode = false,
}: ClosetTabProps) {
  const getItemVersion = (it: WardrobeItem) =>
    it.image_file_id
      ? imageVersions[it.image_file_id] ?? imageCacheBustVersion
      : imageCacheBustVersion;

  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [selectedCategory, setSelectedCategory] = useState<Category | 'all'>('all');
  const [sortBy, setSortBy] = useState<SortKey>('added');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [selectedItemId, setSelectedItemId] = useState<number | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<WardrobeItem | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedCardIds, setSelectedCardIds] = useState<Set<number>>(new Set());

  const handleToggleAvailable = useCallback(
    (item: WardrobeItem) => {
      onUpdateItem({ ...item, unavailable: !item.unavailable });
    },
    [onUpdateItem]
  );

  const handleBulkSelect = useCallback((itemId: number) => {
    setSelectedCardIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  }, []);

  const filterScrollRef = useRef<HTMLDivElement>(null);
  const filterDragRef = useRef<{ active: boolean; startX: number; scrollLeft: number; moved: boolean }>({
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

  const handleSelectCategory = useCallback((cat: Category | 'all') => {
    if (filterDragRef.current.moved) {
      filterDragRef.current.moved = false;
      return;
    }
    setSelectedCategory(cat);
  }, []);

  const handleSelectItem = useCallback((itemId: number) => {
    setSelectedItemId(itemId);
  }, []);

  const handleCloseInspector = useCallback(() => {
    setSelectedItemId(null);
  }, []);

  const handleDuplicateAndSelect = useCallback(
    async (draft: WardrobeItem) => {
      const newId = await onDuplicateItem(draft);
      if (newId) setSelectedItemId(newId);
    },
    [onDuplicateItem]
  );

  const handleSaveMobile = useCallback(
    (updated: WardrobeItem) => {
      onUpdateItem(updated);
      setSelectedItemId(null);
    },
    [onUpdateItem]
  );

  const searchIndex = useMemo(() => {
    const index = new Map<number, string>();
    for (const item of wardrobe.items) {
      index.set(
        item.item_id,
        [
          item.title ?? '',
          item.brand,
          item.color_family,
          item.color_note,
          item.category,
          CATEGORY_LABELS[item.category],
          item.subcategory,
          item.notes ?? '',
          ...item.use_tags,
        ]
          .join(' ')
          .toLowerCase()
      );
    }
    return index;
  }, [wardrobe.items]);

  const categoryCounts = useMemo(() => {
    const counts = {} as Record<Category, number>;
    for (const cat of CATEGORIES) counts[cat] = 0;
    for (const item of wardrobe.items) {
      counts[item.category] = (counts[item.category] ?? 0) + 1;
    }
    return counts;
  }, [wardrobe.items]);

  const filteredItems = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    const list = wardrobe.items.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
      if (!q) return true;
      return (searchIndex.get(item.item_id) ?? '').includes(q);
    });

    const mult = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortBy === 'alphabetical') {
        return formatItemLabel(a).localeCompare(formatItemLabel(b)) * mult;
      }
      if (sortBy === 'color') {
        return a.color_family.localeCompare(b.color_family) * mult;
      }
      return (Date.parse(a.created_at) - Date.parse(b.created_at)) * mult;
    });
  }, [wardrobe.items, searchIndex, deferredSearchQuery, selectedCategory, sortBy, sortDir]);

  const selectedItem = useMemo(
    () => wardrobe.items.find((it) => it.item_id === selectedItemId) ?? null,
    [wardrobe.items, selectedItemId]
  );

  const nextItemId = useMemo(() => generateNextItemId(wardrobe.items), [wardrobe.items]);

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const toRemove = pendingDelete;
    setPendingDelete(null);
    if (selectedItemId === toRemove.item_id) setSelectedItemId(null);
    await onDeleteItem(toRemove);
  };

  return (
    <div className="mx-auto w-full max-w-[1440px] lg:flex lg:min-h-0 lg:flex-1 lg:overflow-hidden">
      {/* Left Column (~65%): Fixed Search/Filter/Add + Independently Scrollable Grid/List */}
      <div className="flex min-w-0 flex-1 flex-col lg:h-full lg:w-[65%] lg:overflow-hidden lg:border-r lg:border-subtle">
        {/* Toolbar */}
        <div className="top-below-mobile-header sticky z-20 shrink-0 border-b border-subtle bg-app/95 px-4 py-3.5 backdrop-blur-sm sm:px-6 lg:static">
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-nowrap sm:items-center">
            <div className="relative w-full sm:w-auto sm:min-w-[180px] sm:flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, brand, color, category, or subcategory"
                className="min-h-[44px] w-full rounded-lg border border-subtle bg-surface pl-9 pr-3 text-sm text-primary placeholder:text-muted outline-none transition-colors focus:border-accent md:min-h-[42px]"
              />
            </div>

            <div className="flex w-full items-center gap-2 sm:contents">
              {/* Sort Selector + Direction */}
              <div className="flex shrink-0 items-center rounded-lg border border-subtle bg-surface">
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortKey)}
                  aria-label="Sort items by"
                  className="min-h-[44px] rounded-l-lg bg-transparent pl-3 pr-2 text-xs font-medium text-primary outline-none cursor-pointer md:min-h-[40px]"
                >
                  <option value="added">Added</option>
                  <option value="alphabetical">A–Z</option>
                  <option value="color">Color</option>
                </select>
                <button
                  type="button"
                  onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
                  title={sortDir === 'asc' ? 'Ascending' : 'Descending'}
                  aria-label={`Toggle sort direction (${sortDir === 'asc' ? 'ascending' : 'descending'})`}
                  className="flex min-h-[44px] w-10 items-center justify-center border-l border-subtle text-secondary hover:bg-surface-hover hover:text-primary rounded-r-lg cursor-pointer sm:w-11 md:min-h-[40px] md:w-9"
                >
                  {sortDir === 'asc' ? (
                    <ArrowUp className="h-3.5 w-3.5" />
                  ) : (
                    <ArrowDown className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              {/* Grid / List View Toggle */}
              <div
                role="group"
                aria-label="View mode"
                className="inline-flex shrink-0 rounded-lg border border-subtle bg-surface p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  title="Grid view"
                  aria-label="Grid view"
                  aria-pressed={viewMode === 'grid'}
                  className={`flex h-10 w-10 items-center justify-center rounded-md transition-colors cursor-pointer md:h-9 md:w-9 ${
                    viewMode === 'grid'
                      ? 'bg-btn-primary text-btn-primary-text'
                      : 'text-secondary hover:text-primary'
                  }`}
                >
                  <LayoutGrid className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  title="List view"
                  aria-label="List view"
                  aria-pressed={viewMode === 'list'}
                  className={`flex h-10 w-10 items-center justify-center rounded-md transition-colors cursor-pointer md:h-9 md:w-9 ${
                    viewMode === 'list'
                      ? 'bg-btn-primary text-btn-primary-text'
                      : 'text-secondary hover:text-primary'
                  }`}
                >
                  <List className="h-4 w-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  const next = !selectMode;
                  setSelectMode(next);
                  if (!next) setSelectedCardIds(new Set());
                }}
                className={`inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer sm:px-3.5 md:min-h-[42px] ${
                  selectMode
                    ? 'border-accent bg-accent text-accent-text'
                    : 'border-strong bg-surface text-primary hover:bg-surface-hover'
                }`}
              >
                <CheckSquare className="h-4 w-4" aria-hidden="true" />
                <span>{selectMode ? 'Cancel Select' : 'Select'}</span>
              </button>

              <button
                type="button"
                onClick={() => setAddOpen(true)}
                className="ml-auto inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-accent-text transition-colors hover:bg-accent-hover whitespace-nowrap cursor-pointer sm:ml-0 sm:px-4 md:min-h-[42px]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Add Item</span>
              </button>
            </div>
          </div>

          {/* Bulk Select Action Bar */}
          {selectMode && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-subtle bg-accent-soft px-4 py-2.5 sm:px-6">
              <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                <span>{selectedCardIds.size} selected</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedCardIds(new Set(filteredItems.map((i) => i.item_id)))}
                  className="min-h-[34px] rounded-md border border-subtle bg-surface px-2.5 py-1 text-xs font-medium text-primary hover:border-strong cursor-pointer"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedCardIds(new Set())}
                  className="min-h-[34px] rounded-md border border-subtle bg-surface px-2.5 py-1 text-xs font-medium text-secondary hover:text-primary cursor-pointer"
                >
                  Clear
                </button>
                <button
                  type="button"
                  disabled={selectedCardIds.size === 0}
                  onClick={() => {
                    onUpdateItems?.([...selectedCardIds], { unavailable: false });
                    setSelectedCardIds(new Set());
                    setSelectMode(false);
                  }}
                  className="min-h-[34px] rounded-md border border-strong bg-surface px-2.5 py-1 text-xs font-medium text-primary hover:border-primary disabled:opacity-50 cursor-pointer"
                >
                  Mark Available
                </button>
                <button
                  type="button"
                  disabled={selectedCardIds.size === 0}
                  onClick={() => {
                    onUpdateItems?.([...selectedCardIds], { unavailable: true });
                    setSelectedCardIds(new Set());
                    setSelectMode(false);
                  }}
                  className="min-h-[34px] rounded-md border border-strong bg-surface px-2.5 py-1 text-xs font-medium text-primary hover:border-primary disabled:opacity-50 cursor-pointer"
                >
                  Mark Unavailable
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCardIds(new Set());
                    setSelectMode(false);
                  }}
                  className="min-h-[34px] rounded-md bg-btn-primary px-3 py-1 text-xs font-medium text-btn-primary-text cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          )}

          {/* Interactive Category Filter Buttons (swipe on touch, drag or wheel-scroll on desktop preview) */}
          <div
            ref={filterScrollRef}
            onPointerDown={handleFilterPointerDown}
            onPointerMove={handleFilterPointerMove}
            onPointerUp={handleFilterPointerUp}
            onPointerLeave={handleFilterPointerUp}
            onPointerCancel={handleFilterPointerUp}
            className="no-scrollbar mt-3 flex touch-pan-x select-none items-center gap-1.5 overflow-x-auto pb-0.5 cursor-grab active:cursor-grabbing lg:cursor-auto px-4 sm:px-6"
          >
            <button
              type="button"
              onClick={() => handleSelectCategory('all')}
              className={`min-h-[44px] shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer md:min-h-[34px] ${
                selectedCategory === 'all'
                  ? 'bg-btn-primary text-btn-primary-text'
                  : 'bg-track text-secondary hover:bg-active'
              }`}
            >
              All ({wardrobe.items.length})
            </button>
            {CATEGORIES.map((cat) => {
              const count = categoryCounts[cat] ?? 0;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => handleSelectCategory(cat)}
                  className={`min-h-[44px] shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer md:min-h-[34px] ${
                    selectedCategory === cat
                      ? 'bg-btn-primary text-btn-primary-text'
                      : 'bg-track text-secondary hover:bg-active'
                  }`}
                >
                  {CATEGORY_LABELS[cat]}
                  {count > 0 ? ` (${count})` : ''}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Grid or List Area */}
        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          {wardrobe.items.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-strong bg-surface/60 px-6 py-16 text-center">
              <p className="font-display text-lg text-primary">Your closet is empty</p>
              <p className="mt-1 max-w-[36ch] text-sm text-secondary">
                Snap a garment photo, paste a product link, or enter a few basics to build your wardrobe.
              </p>
              <button
                type="button"
                onClick={() => setAddOpen(true)}
                className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-medium text-accent-text transition-colors hover:bg-accent-hover cursor-pointer md:min-h-[40px]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add First Item
              </button>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-strong bg-surface/60 px-6 py-16 text-center">
              <p className="font-display text-lg text-primary">No matching garments</p>
              <p className="mt-1 text-sm text-secondary">
                Try clearing your search or switching categories.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('all');
                }}
                className="mt-4 min-h-[44px] rounded-lg border border-strong bg-surface px-4 py-2 text-xs font-medium text-primary hover:border-primary cursor-pointer md:min-h-[40px]"
              >
                Reset Filters
              </button>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-3">
              {filteredItems.map((item) => (
                <ClosetGridCard
                  key={item.item_id}
                  item={item}
                  imgSrc={item.image_file_id ? images[item.image_file_id] ?? null : null}
                  imgVersion={getItemVersion(item)}
                  isSelected={item.item_id === selectedItemId}
                  onSelect={handleSelectItem}
                  selectMode={selectMode}
                  isBulkSelected={selectedCardIds.has(item.item_id)}
                  onBulkSelect={handleBulkSelect}
                  onToggleAvailable={handleToggleAvailable}
                />
              ))}
            </div>
          ) : (
            <div className="divide-y divide-subtle overflow-hidden rounded-xl border border-subtle bg-surface">
              {filteredItems.map((item) => (
                <ClosetListRow
                  key={item.item_id}
                  item={item}
                  imgSrc={item.image_file_id ? images[item.image_file_id] ?? null : null}
                  imgVersion={getItemVersion(item)}
                  isSelected={item.item_id === selectedItemId}
                  onSelect={handleSelectItem}
                  selectMode={selectMode}
                  isBulkSelected={selectedCardIds.has(item.item_id)}
                  onBulkSelect={handleBulkSelect}
                  onToggleAvailable={handleToggleAvailable}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Right Column (~35%): Desktop Dedicated Inspector Panel */}
      <aside className="hidden lg:flex lg:h-full lg:w-[35%] lg:max-w-[460px] lg:shrink-0 lg:flex-col lg:overflow-hidden lg:bg-white">
        {selectedItem ? (
          <InspectorPanel
            item={selectedItem}
            imageSrc={selectedItem.image_file_id ? images[selectedItem.image_file_id] ?? null : null}
            imageVersion={getItemVersion(selectedItem)}
            onClose={handleCloseInspector}
            onSave={onUpdateItem}
            onDuplicate={handleDuplicateAndSelect}
            onReplacePhoto={onReplaceItemPhoto}
            onClearPhoto={onClearItemPhoto}
            onRequestDelete={setPendingDelete}
            demoMode={demoMode}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center px-8 text-center">
            <p className="font-display text-xl text-primary">Garment Inspector</p>
            <p className="mt-2 max-w-[26ch] text-sm leading-relaxed text-muted">
              Select any piece from your closet to edit its title, quantity, materials, notes, duplicate it, or remove it.
            </p>
          </div>
        )}
      </aside>

      {/* Mobile Full-Screen Bottom Drawer Inspector */}
      {selectedItem && (
        <div
          className="fixed inset-0 z-50 flex flex-col justify-end bg-scrim backdrop-blur-[2px] lg:hidden"
          role="dialog"
          aria-modal="true"
        >
          <div className="animate-drawer-up flex h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-surface shadow-xl">
            <div className="flex justify-center pt-2.5 pb-1">
              <div className="h-1 w-10 rounded-full bg-strong" aria-hidden="true" />
            </div>
            <div className="min-h-0 flex-1 overflow-hidden">
              <InspectorPanel
                item={selectedItem}
                imageSrc={selectedItem.image_file_id ? images[selectedItem.image_file_id] ?? null : null}
                imageVersion={getItemVersion(selectedItem)}
                onClose={handleCloseInspector}
                onSave={handleSaveMobile}
                onDuplicate={handleDuplicateAndSelect}
                onReplacePhoto={onReplaceItemPhoto}
                onClearPhoto={onClearItemPhoto}
                onRequestDelete={setPendingDelete}
                demoMode={demoMode}
              />
            </div>
          </div>
        </div>
      )}

      {/* Add Item Modal */}
      {addOpen && (
        <AddItemModal
          existingItems={wardrobe.items}
          nextItemId={nextItemId}
          onClose={() => setAddOpen(false)}
          onAdd={onAddItem}
          onAddMultiple={onAddMultipleItems}
          demoMode={demoMode}
        />
      )}

      {/* Delete Confirmation Modal */}
      {pendingDelete && (
        <div
          className="pb-modal-safe fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-scrim p-4 backdrop-blur-[2px]"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="delete-confirm-title"
        >
          <div className="max-h-[85dvh] w-full max-w-sm overflow-y-auto rounded-xl border border-subtle bg-surface p-6 shadow-xl">
            <h3 id="delete-confirm-title" className="font-display text-lg font-medium text-primary">
              Delete garment?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-secondary">
              This permanently removes <strong className="text-primary">{formatItemLabel(pendingDelete)}</strong> and its saved photo from your VirtualCloset/ Google Drive folder and local cache.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="min-h-[44px] rounded-lg px-4 py-2 text-sm font-medium text-secondary hover:bg-surface-hover hover:text-primary cursor-pointer md:min-h-[42px]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmDelete()}
                className="min-h-[44px] rounded-lg bg-danger px-4 py-2 text-sm font-medium text-white hover:bg-danger-hover cursor-pointer md:min-h-[42px]"
              >
                Delete Item
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
