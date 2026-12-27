import { useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  ChevronDown,
  ImagePlus,
  Link2,
  Loader2,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { readApiJson } from '../lib/api';
import {
  formatKilobytes,
  processCapturedPhoto,
  processImageDataUrl,
  type ProcessedPhoto,
} from '../lib/imagePipeline';
import { generateNextItemIds } from '../lib/storage';
import {
  CATEGORY_LABELS,
  CATEGORY_SUBTYPES,
  CATEGORIES,
  COLOR_FAMILIES,
  formatAutoItemLabel,
  formatCategoryPath,
  normalizeSubType,
  type Category,
  type ColorFamily,
  type GarmentMeasurements,
  type MaterialSpec,
  type WardrobeItem,
} from '../types/closet';
import {
  DEFAULT_RECOLOR_OPTIONS,
  exportRecoloredThumbnail,
  hasRecolorChanges,
  type RecolorOptions,
} from '../lib/thumbnailTools';
import { GarmentThumbnail } from './GarmentThumbnail';
import { ThumbnailStudioControls } from './ThumbnailStudioControls';

interface AddItemModalProps {
  existingItems: WardrobeItem[];
  nextItemId: number;
  onClose: () => void;
  onAdd: (item: WardrobeItem, compressedImageDataUrl: string | null) => Promise<void>;
  onAddMultiple?: (
    items: WardrobeItem[],
    compressedImageDataUrl?: string | null
  ) => Promise<void>;
  demoMode?: boolean;
}

interface LookupVariantDraft {
  key: string;
  selected: boolean;
  title: string;
  category: Category;
  subcategory: string;
  brand: string;
  color_family: ColorFamily;
  color_note: string;
  tag_size: string;
  quantity: number;
  materials: MaterialSpec[];
  measurements: GarmentMeasurements;
  use_tags: string[];
}

function normalizeMeasurements(raw: unknown): GarmentMeasurements {
  const empty: GarmentMeasurements = {
    waist_in: null,
    inseam_in: null,
    rise_in: null,
    pit_to_pit_in: null,
    length_in: null,
  };
  if (!raw || typeof raw !== 'object') return empty;
  const obj = raw as Record<string, unknown>;
  const num = (val: unknown): number | null => {
    if (val === null || val === undefined || val === '') return null;
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  return {
    waist_in: num(obj.waist_in),
    inseam_in: num(obj.inseam_in),
    rise_in: num(obj.rise_in),
    pit_to_pit_in: num(obj.pit_to_pit_in),
    length_in: num(obj.length_in),
  };
}

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

function normalizeMaterials(raw: unknown): MaterialSpec[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (m): m is { fiber: string; pct: number | string } =>
        Boolean(m) &&
        typeof m === 'object' &&
        typeof (m as MaterialSpec).fiber === 'string' &&
        Number.isFinite(Number((m as MaterialSpec).pct))
    )
    .map((m) => ({
      fiber: m.fiber.trim().toLowerCase(),
      pct: Math.round(Number(m.pct)),
    }))
    .filter((m) => m.fiber && m.pct > 0);
}

export function AddItemModal({
  existingItems,
  nextItemId,
  onClose,
  onAdd,
  onAddMultiple,
  demoMode = false,
}: AddItemModalProps) {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const extractRunIdRef = useRef(0);
  const lookupImageRunIdRef = useRef(0);
  const manualEditRef = useRef(false);

  const [photo, setPhoto] = useState<ProcessedPhoto | null>(null);
  const [photoSource, setPhotoSource] = useState<'user' | 'lookup' | null>(null);
  const photoSourceRef = useRef<'user' | 'lookup' | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [recolorOptions, setRecolorOptions] = useState<RecolorOptions>(DEFAULT_RECOLOR_OPTIONS);
  const [recolorResetKey, setRecolorResetKey] = useState(0);
  const [compressing, setCompressing] = useState(false);
  const [searchingPhoto, setSearchingPhoto] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [extractDone, setExtractDone] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showMeasurements, setShowMeasurements] = useState(false);

  // Link / Description lookup state
  const [lookupInput, setLookupInput] = useState('');
  const [lookupPackHint, setLookupPackHint] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupSummary, setLookupSummary] = useState<string | null>(null);
  const [lookupFallbackUsed, setLookupFallbackUsed] = useState(false);
  const [lookupBlockedBySite, setLookupBlockedBySite] = useState(false);
  const [foundLookupPhotoDataUrl, setFoundLookupPhotoDataUrl] = useState<string | null>(null);
  const [variants, setVariants] = useState<LookupVariantDraft[]>([]);

  // Only category and subcategory are mandatory
  const [customTitle, setCustomTitle] = useState('');
  const [category, setCategory] = useState<Category>('tops');
  const [subcategory, setSubcategory] = useState<string>(CATEGORY_SUBTYPES.tops[0]);
  const [brand, setBrand] = useState('');
  const [colorFamily, setColorFamily] = useState<ColorFamily>('navy');
  const [colorNote, setColorNote] = useState('');
  const [tagSize, setTagSize] = useState('');
  const [quantity, setQuantity] = useState<number | ''>(1);
  const [materials, setMaterials] = useState<{ fiber: string; pct: number | '' }[]>([]);
  const [measurements, setMeasurements] = useState<GarmentMeasurements>({
    waist_in: null,
    inseam_in: null,
    rise_in: null,
    pit_to_pit_in: null,
    length_in: null,
  });
  // Strictly user-driven notes (never auto-filled by AI)
  const [notes, setNotes] = useState('');
  // Auto-extracted silently for Outfit Builder, Discover, and Closet search
  const [autoUseTags, setAutoUseTags] = useState<string[]>([]);

  const handleCategoryChange = (next: Category) => {
    manualEditRef.current = true;
    setCategory(next);
    setSubcategory(CATEGORY_SUBTYPES[next][0] ?? '');
  };

  const updateMaterial = (idx: number, patch: Partial<{ fiber: string; pct: number | '' }>) => {
    setMaterials((prev) => prev.map((m, i) => (i === idx ? { ...m, ...patch } : m)));
  };

  const applyVariantToForm = (v: LookupVariantDraft) => {
    setCustomTitle(v.title);
    setCategory(v.category);
    setSubcategory(v.subcategory);
    setBrand(v.brand);
    setColorFamily(v.color_family);
    setColorNote(v.color_note);
    setTagSize(v.tag_size);
    setQuantity(v.quantity);
    setMaterials(v.materials);
    setMeasurements(v.measurements);
    if (
      v.measurements.waist_in ||
      v.measurements.inseam_in ||
      v.measurements.rise_in ||
      v.measurements.pit_to_pit_in ||
      v.measurements.length_in
    ) {
      setShowMeasurements(true);
    }
    setAutoUseTags(v.use_tags);
    setExtractDone(true);
  };

  const clearPhotoState = () => {
    extractRunIdRef.current += 1;
    lookupImageRunIdRef.current += 1;
    photoSourceRef.current = null;
    setPhotoSource(null);
    setCompressing(false);
    setSearchingPhoto(false);
    setExtracting(false);
    setPhoto(null);
    setPhotoPreviewUrl(null);
    setRecolorOptions(DEFAULT_RECOLOR_OPTIONS);
    setRecolorResetKey((k) => k + 1);
    setExtractError(null);
    setExtractDone(false);
    setSaveError(null);
  };

  const applyLookupPhotoDataUrl = async (rawDataUrl: string) => {
    const runId = ++lookupImageRunIdRef.current;
    setCompressing(true);
    setExtractError(null);
    try {
      const processed = await processImageDataUrl(rawDataUrl);
      if (lookupImageRunIdRef.current !== runId) return;
      photoSourceRef.current = 'lookup';
      setPhotoSource('lookup');
      setPhoto(processed);
      setPhotoPreviewUrl(null);
      setRecolorOptions(DEFAULT_RECOLOR_OPTIONS);
      setRecolorResetKey((k) => k + 1);
    } catch {
      if (lookupImageRunIdRef.current !== runId) return;
      setExtractError('Found product photo could not be loaded — you can take or upload your own.');
    } finally {
      if (lookupImageRunIdRef.current === runId) {
        setCompressing(false);
      }
    }
  };

  const handleSearchWebPhoto = async () => {
    if (demoMode) {
      setExtractError('Live photo search is disabled in Demo Mode — upload your own image or save with an icon.');
      return;
    }
    const queryText =
      lookupInput.trim() ||
      [brand.trim(), colorNote.trim() || colorFamily, customTitle.trim() || subcategory.trim()]
        .filter(Boolean)
        .join(' ')
        .trim();
    if (!queryText) {
      setExtractError('Enter a product link, brand, or item description first to search for a photo.');
      return;
    }

    const runId = ++lookupImageRunIdRef.current;
    setSearchingPhoto(true);
    setExtractError(null);
    try {
      const res = await fetch('/api/closet/lookup-product', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: queryText,
          notes: lookupPackHint.trim(),
          imageOnly: true,
        }),
      });
      const payload = await readApiJson(res, 'Could not search for a product photo.');
      if (lookupImageRunIdRef.current !== runId) return;
      if (typeof payload.image_data_url === 'string' && payload.image_data_url) {
        setFoundLookupPhotoDataUrl(payload.image_data_url);
        await applyLookupPhotoDataUrl(payload.image_data_url);
      } else {
        setExtractError('No matching product photo found — you can take or upload your own.');
      }
    } catch (err) {
      if (lookupImageRunIdRef.current !== runId) return;
      setExtractError(
        err instanceof Error
          ? err.message
          : 'Could not search for a photo — you can take or upload your own.'
      );
    } finally {
      if (lookupImageRunIdRef.current === runId) {
        setSearchingPhoto(false);
      }
    }
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (demoMode) {
      setLookupError('Live product lookup is disabled in Demo Mode — fill in the garment fields below to try adding an item.');
      return;
    }
    if (!lookupInput.trim() && !lookupPackHint.trim()) return;

    setLookingUp(true);
    setLookupError(null);
    setLookupSummary(null);
    setLookupFallbackUsed(false);
    setLookupBlockedBySite(false);
    setFoundLookupPhotoDataUrl(null);
    setExtractError(null);

    try {
      const res = await fetch('/api/closet/lookup-product', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: lookupInput.trim(),
          notes: lookupPackHint.trim(),
        }),
      });
      const payload = await readApiJson(res, 'Could not look up that product.');

      const rawVariants = Array.isArray(payload.variants) ? payload.variants : [];
      const mapped: LookupVariantDraft[] = rawVariants.map(
        (v: Record<string, unknown>, idx: number) => {
          const cat: Category =
            typeof v.category === 'string' && CATEGORIES.includes(v.category as Category)
              ? (v.category as Category)
              : 'tops';
          const rawSub =
            typeof v.subcategory === 'string' && v.subcategory.trim()
              ? v.subcategory.trim()
              : typeof v.sub_type === 'string' && v.sub_type.trim()
                ? v.sub_type.trim()
                : '';
          const normalizedSub = rawSub
            ? normalizeSubType(rawSub)
            : CATEGORY_SUBTYPES[cat][0] ?? 'items';
          const cf: ColorFamily =
            typeof v.color_family === 'string' &&
            COLOR_FAMILIES.includes(v.color_family as ColorFamily)
              ? (v.color_family as ColorFamily)
              : 'navy';

          return {
            key: `var_${Date.now()}_${idx}`,
            selected: true,
            title: typeof v.title === 'string' ? v.title.trim() : '',
            category: cat,
            subcategory: normalizedSub,
            brand: typeof v.brand === 'string' ? v.brand.trim() : '',
            color_family: cf,
            color_note: typeof v.color_note === 'string' ? v.color_note.trim() : '',
            tag_size: typeof v.tag_size === 'string' ? v.tag_size.trim() : '',
            quantity: Math.max(1, Math.round(Number(v.quantity) || 1)),
            materials: normalizeMaterials(v.materials),
            measurements: normalizeMeasurements(v.measurements),
            use_tags: Array.isArray(v.use_tags)
              ? v.use_tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean)
              : [],
          };
        }
      );

      setLookupSummary(typeof payload.source_summary === 'string' ? payload.source_summary : null);
      setLookupFallbackUsed(Boolean(payload.used_url_fallback));
      setLookupBlockedBySite(Boolean(payload.blocked_by_site));

      const foundDataUrl =
        typeof payload.image_data_url === 'string' && payload.image_data_url
          ? payload.image_data_url
          : null;
      setFoundLookupPhotoDataUrl(foundDataUrl);

      if (mapped.length === 1) {
        setVariants([]);
        applyVariantToForm(mapped[0]);
      } else {
        setVariants(mapped);
      }

      if (foundDataUrl && photoSourceRef.current !== 'user') {
        void applyLookupPhotoDataUrl(foundDataUrl);
      }
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Network error looking up product.');
    } finally {
      setLookingUp(false);
    }
  };

  const handleSaveSelectedVariants = async () => {
    const selected = variants.filter((v) => v.selected);
    if (selected.length === 0) return;

    setSaving(true);
    setSaveError(null);
    try {
      let imageDataToSave: string | null = photo ? photo.compressedDataUrl : null;
      if (photo && hasRecolorChanges(recolorOptions)) {
        const recolored = await exportRecoloredThumbnail(photo.compressedDataUrl, recolorOptions);
        imageDataToSave = recolored.dataUrl;
      }

      const ids = generateNextItemIds(existingItems, selected.length);
      const now = new Date().toISOString();
      const itemsToCreate: WardrobeItem[] = selected.map((v, idx) => ({
        item_id: ids[idx] ?? nextItemId + idx,
        title: v.title.trim() || undefined,
        category: v.category,
        subcategory: v.subcategory.trim().toLowerCase(),
        brand: v.brand.trim(),
        color_family: v.color_family,
        color_note: v.color_note.trim(),
        tag_size: v.tag_size.trim(),
        quantity: Math.max(1, Math.round(v.quantity) || 1),
        materials: v.materials,
        measurements: v.measurements,
        use_tags: v.use_tags,
        notes: notes.trim(),
        image_file_id: null,
        created_at: now,
      }));

      if (onAddMultiple) {
        await onAddMultiple(itemsToCreate, imageDataToSave);
      } else {
        for (const item of itemsToCreate) {
          await onAdd(item, imageDataToSave);
        }
      }
      onClose();
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? `${err.message} Your selected items are preserved — try saving again.`
          : 'Could not save selected items. Try saving again.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handlePhotoCapture = async (file: File | undefined) => {
    if (!file) return;
    const runId = ++extractRunIdRef.current;
    lookupImageRunIdRef.current += 1;
    manualEditRef.current = false;
    photoSourceRef.current = 'user';
    setPhotoSource('user');
    setCompressing(true);
    setSearchingPhoto(false);
    setExtractError(null);
    setExtractDone(false);
    setSaveError(null);

    try {
      const processed = await processCapturedPhoto(file);
      if (extractRunIdRef.current !== runId) return;
      setPhoto(processed);
      setPhotoPreviewUrl(null);
      setRecolorOptions(DEFAULT_RECOLOR_OPTIONS);
      setRecolorResetKey((k) => k + 1);
      setCompressing(false);

      if (demoMode) {
        setExtractError('AI auto-tagging is disabled in Demo Mode — fill in the fields below to add this item.');
        return;
      }

      setExtracting(true);
      const res = await fetch('/api/closet/extract-garment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: processed.extractionBase64,
          mimeType: processed.extractionMimeType,
        }),
      });
      let payload: Record<string, any>;
      try {
        payload = await readApiJson(res, 'Could not auto-tag photo.');
      } catch (apiErr) {
        if (extractRunIdRef.current !== runId) return;
        const msg = apiErr instanceof Error ? apiErr.message : 'Could not auto-tag photo.';
        setExtractError(`${msg} You can still enter fields below.`);
        return;
      }
      if (extractRunIdRef.current !== runId) return;

      const ext = payload.extracted;
      if (!manualEditRef.current) {
        if (ext && CATEGORIES.includes(ext.category)) {
          setCategory(ext.category);
          const rawSub =
            typeof ext.subcategory === 'string' && ext.subcategory.trim()
              ? ext.subcategory.trim()
              : typeof ext.sub_type === 'string' && ext.sub_type.trim()
                ? ext.sub_type.trim()
                : '';
          if (rawSub) {
            setSubcategory(normalizeSubType(rawSub));
          } else {
            setSubcategory(CATEGORY_SUBTYPES[ext.category as Category][0] ?? '');
          }
        }
        if (ext?.brand && typeof ext.brand === 'string') setBrand(ext.brand.trim());
        if (ext?.color_family && COLOR_FAMILIES.includes(ext.color_family)) {
          setColorFamily(ext.color_family);
        }
        if (ext?.color_note && typeof ext.color_note === 'string') setColorNote(ext.color_note);
        if (ext?.tag_size && typeof ext.tag_size === 'string') setTagSize(ext.tag_size);
        if (Array.isArray(ext?.materials)) {
          setMaterials(normalizeMaterials(ext.materials));
        }
        setExtractDone(true);
      }
      if (Array.isArray(ext?.use_tags)) {
        setAutoUseTags(
          ext.use_tags.map((t: unknown) => String(t).trim().toLowerCase()).filter(Boolean)
        );
      }
    } catch (err) {
      if (extractRunIdRef.current !== runId) return;
      setExtractError(
        err instanceof Error
          ? `${err.message} You can still enter fields below.`
          : 'Unable to process photo. You can still enter fields below.'
      );
    } finally {
      if (extractRunIdRef.current === runId) {
        setCompressing(false);
        setExtracting(false);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!category || !subcategory.trim()) return;
    setSaving(true);
    setSaveError(null);

    try {
      let imageDataToSave: string | null = photo ? photo.compressedDataUrl : null;
      if (photo && hasRecolorChanges(recolorOptions)) {
        const recolored = await exportRecoloredThumbnail(photo.compressedDataUrl, recolorOptions);
        imageDataToSave = recolored.dataUrl;
      }

      const cleanedMaterials = materials
        .filter((m) => m.fiber.trim() && m.pct !== '' && Number(m.pct) > 0)
        .map((m) => ({ fiber: m.fiber.trim().toLowerCase(), pct: Math.round(Number(m.pct)) }));

      const item: WardrobeItem = {
        item_id: nextItemId,
        title: customTitle.trim() || undefined,
        category,
        subcategory: subcategory.trim().toLowerCase(),
        brand: brand.trim(),
        color_family: colorFamily,
        color_note: colorNote.trim(),
        tag_size: tagSize.trim(),
        quantity: Math.max(1, Math.round(Number(quantity) || 1)),
        materials: cleanedMaterials,
        measurements,
        use_tags: autoUseTags,
        notes: notes.trim(),
        image_file_id: null,
        created_at: new Date().toISOString(),
      };

      await onAdd(item, imageDataToSave);
      onClose();
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? `${err.message} You can retry or switch to an icon below.`
          : 'Could not save item. Please retry.'
      );
    } finally {
      setSaving(false);
    }
  };

  const autoLabel = formatAutoItemLabel({
    brand,
    color_family: colorFamily,
    subcategory: subcategory || CATEGORY_SUBTYPES[category][0] || 'item',
  });

  const subTypeOptions = CATEGORY_SUBTYPES[category];
  const hasCustomSubType = subcategory && !subTypeOptions.includes(subcategory);
  const selectedVariantCount = variants.filter((v) => v.selected).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#222222]/40 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-item-title"
    >
      <div className="animate-drawer-up flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-[#E5E1D8] bg-white shadow-xl sm:max-w-2xl sm:rounded-xl">
        {/* Header with inline editable Title */}
        <div className="flex items-center justify-between gap-3 border-b border-[#E5E1D8] px-5 py-3.5">
          <div className="min-w-0 flex-1">
            <input
              id="add-item-title"
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder={variants.length > 1 ? 'Add Multiple Items' : autoLabel || 'Add Item'}
              aria-label="Item title"
              className="w-full rounded-md border border-transparent bg-transparent px-1 py-0.5 font-display text-xl font-medium text-[#222222] placeholder:text-[#8F897F] outline-none transition-colors hover:border-[#E5E1D8] focus:border-[#1E4E79] focus:bg-[#FAF9F6]"
            />
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#5F5B53] transition-colors hover:bg-[#F1EDE5] hover:text-[#222222] cursor-pointer md:h-10 md:w-10"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              void handlePhotoCapture(f);
            }}
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              void handlePhotoCapture(f);
            }}
          />

          {/* Quick Paste Link / Multi-Pack Generator */}
          <form
            onSubmit={handleLookup}
            className="rounded-xl border border-[#E5E1D8] bg-[#FAF9F6] p-3.5 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#222222]">
                <Link2 className="h-3.5 w-3.5 text-[#1E4E79]" aria-hidden="true" />
                Paste Product Link or Describe Items
              </div>
              {demoMode && (
                <span className="text-[11px] font-medium text-[#78736A]">
                  Not available in Demo Mode
                </span>
              )}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                disabled={demoMode}
                value={lookupInput}
                onChange={(e) => setLookupInput(e.target.value)}
                placeholder="Amazon/store URL or e.g. Uniqlo Supima tees 5-pack"
                aria-label="Product link or item description"
                className="min-w-0 flex-1 rounded-lg border border-[#E5E1D8] bg-white px-3 py-2 text-sm text-[#222222] placeholder:text-[#8F897F] outline-none focus:border-[#1E4E79] disabled:cursor-not-allowed disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={demoMode || lookingUp || (!lookupInput.trim() && !lookupPackHint.trim())}
                title={demoMode ? 'Not available in Demo Mode' : undefined}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#222222] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#3A3A3A] disabled:cursor-not-allowed disabled:bg-[#C8C3B8] cursor-pointer whitespace-nowrap md:min-h-[38px]"
              >
                {lookingUp ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Searching...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Generate
                  </>
                )}
              </button>
            </div>
            <input
              type="text"
              value={lookupPackHint}
              onChange={(e) => setLookupPackHint(e.target.value)}
              placeholder='Optional colors/quantities/size (e.g. "2 gray, 2 dark blue, 1 light blue, size M")'
              aria-label="Colors, quantities, or size breakdown"
              className="w-full rounded-lg border border-[#E5E1D8] bg-white px-3 py-1.5 text-xs text-[#222222] placeholder:text-[#8F897F] outline-none focus:border-[#1E4E79]"
            />
            {lookupError && (
              <p className="rounded-lg bg-[#FEF3F2] px-3 py-2 text-xs text-[#B42318]">
                {lookupError}
              </p>
            )}
            {lookupSummary && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] leading-relaxed text-[#5F5B53]">
                  {lookupSummary}
                  {lookupBlockedBySite
                    ? ' (This retailer blocked automated page reading, so materials/measurements couldn’t be pulled directly — paste those bullet points into the note box above to extract them automatically.)'
                    : lookupFallbackUsed
                      ? ' (Parsed from the link text and your note. Double-check details before saving.)'
                      : ''}
                </p>
                {foundLookupPhotoDataUrl && photoSource === 'user' && (
                  <button
                    type="button"
                    onClick={() => void applyLookupPhotoDataUrl(foundLookupPhotoDataUrl)}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-[#D5CFC2] bg-white px-2.5 py-1 text-[11px] font-medium text-[#1E4E79] hover:border-[#1E4E79] cursor-pointer"
                  >
                    <Search className="h-3 w-3" aria-hidden="true" />
                    Use found photo instead
                  </button>
                )}
              </div>
            )}
          </form>

          {/* Multi-variant selector when 2+ items were generated */}
          {variants.length > 1 ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-[#222222]">
                  Generated Variants ({selectedVariantCount} of {variants.length} selected)
                </p>
                <button
                  type="button"
                  onClick={() => setVariants([])}
                  className="inline-flex min-h-[44px] items-center text-xs font-medium text-[#5F5B53] hover:text-[#222222] cursor-pointer md:min-h-0"
                >
                  Switch to single form
                </button>
              </div>

              {/* Optional shared product photo card for generated variants */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5E1D8] bg-[#FAF9F6] p-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative h-14 w-11 shrink-0 overflow-hidden rounded-md border border-[#E5E1D8] bg-white">
                    {photo ? (
                      <img
                        src={photoPreviewUrl ?? photo.compressedDataUrl}
                        alt="Product photo preview"
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[#8F897F]">
                        <Camera className="h-4 w-4" aria-hidden="true" />
                      </div>
                    )}
                    {(compressing || searchingPhoto) && (
                      <div className="absolute inset-0 flex items-center justify-center bg-white/80">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1E4E79]" aria-hidden="true" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#222222]">
                      {photo
                        ? photoSource === 'lookup'
                          ? 'Found Product Photo'
                          : 'Attached Photo'
                        : 'No Photo Attached'}
                    </p>
                    <p className="text-[11px] text-[#5F5B53]">
                      {photo
                        ? `${formatKilobytes(photo.compressedBytes)} WebP · Applies to selected items`
                        : 'Using color-matched icons (or add/search a photo)'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {photo && (
                    <button
                      type="button"
                      onClick={clearPhotoState}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#E5E1D8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#5F5B53] hover:text-[#B42318] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#D5CFC2] bg-white px-2.5 py-1.5 text-xs font-medium text-[#222222] hover:border-[#222222] cursor-pointer"
                  >
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                    Take Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#D5CFC2] bg-white px-2.5 py-1.5 text-xs font-medium text-[#222222] hover:border-[#222222] cursor-pointer"
                  >
                    <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                    Gallery
                  </button>
                  {!photo && (
                    <button
                      type="button"
                      disabled={searchingPhoto || demoMode}
                      title={demoMode ? 'Not available in Demo Mode' : undefined}
                      onClick={() => void handleSearchWebPhoto()}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#D5CFC2] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1E4E79] hover:border-[#1E4E79] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                    >
                      <Search className="h-3.5 w-3.5" aria-hidden="true" />
                      Search photo
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-2.5">
                {variants.map((v, idx) => (
                  <div
                    key={v.key}
                    className={`flex flex-col gap-3 rounded-xl border p-3 transition-colors sm:flex-row sm:items-center ${
                      v.selected ? 'border-[#1E4E79]/40 bg-[#F4F8FB]' : 'border-[#E5E1D8] bg-white opacity-70'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1 sm:gap-3">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={v.selected}
                        aria-label={`Select ${v.title || v.subcategory}`}
                        onClick={() =>
                          setVariants((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, selected: !row.selected } : row
                            )
                          )
                        }
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md cursor-pointer md:h-auto md:w-auto"
                      >
                        <span
                          className={`flex h-5 w-5 items-center justify-center rounded border transition-colors ${
                            v.selected
                              ? 'border-[#1E4E79] bg-[#1E4E79] text-white'
                              : 'border-[#C8C3B8] bg-white'
                          }`}
                        >
                          {v.selected && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                        </span>
                      </button>

                      <div className="h-14 w-11 shrink-0 overflow-hidden rounded-md border border-[#E5E1D8] bg-white">
                        <GarmentThumbnail
                          src={photo ? photoPreviewUrl ?? photo.compressedDataUrl : null}
                          alt={v.title || v.subcategory}
                          category={v.category}
                          subType={v.subcategory}
                          colorFamily={v.color_family}
                          className="h-full w-full"
                          compact
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <input
                          type="text"
                          value={v.title}
                          onChange={(e) =>
                            setVariants((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, title: e.target.value } : row
                              )
                            )
                          }
                          placeholder={formatAutoItemLabel(v)}
                          aria-label="Variant title"
                          className="w-full rounded border border-[#E5E1D8] bg-white px-2 py-1 text-xs font-medium text-[#222222] outline-none focus:border-[#1E4E79]"
                        />
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#5F5B53]">
                          <span>{formatCategoryPath(v.category, v.subcategory)}</span>
                          {v.tag_size && (
                            <span className="font-mono-tabular">Size {v.tag_size}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pl-0 sm:flex-nowrap sm:pl-0">
                      <select
                        value={v.color_family}
                        aria-label="Variant color family"
                        onChange={(e) =>
                          setVariants((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? { ...row, color_family: e.target.value as ColorFamily }
                                : row
                            )
                          )
                        }
                        className="min-h-[44px] flex-1 rounded-lg border border-[#E5E1D8] bg-white px-2.5 py-2 text-xs capitalize text-[#222222] outline-none focus:border-[#1E4E79] sm:min-h-0 sm:flex-none sm:px-2 sm:py-1.5"
                      >
                        {COLOR_FAMILIES.map((cf) => (
                          <option key={cf} value={cf}>
                            {cf}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={v.color_note}
                        placeholder="shade"
                        aria-label="Variant color note"
                        onChange={(e) =>
                          setVariants((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, color_note: e.target.value } : row
                            )
                          )
                        }
                        className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-[#E5E1D8] bg-white px-2.5 py-2 text-xs text-[#222222] outline-none focus:border-[#1E4E79] sm:min-h-0 sm:w-24 sm:flex-none sm:px-2 sm:py-1.5"
                      />
                      <label className="flex shrink-0 items-center gap-1.5 text-xs text-[#5F5B53]">
                        Qty
                        <input
                          type="number"
                          min={1}
                          step={1}
                          inputMode="numeric"
                          value={v.quantity === 0 ? '' : v.quantity}
                          onChange={(e) => {
                            const val = e.target.value;
                            const nextQty = val === '' ? 0 : Math.max(1, Number(val) || 1);
                            setVariants((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, quantity: nextQty } : row
                              )
                            );
                          }}
                          className="min-h-[44px] w-14 rounded-lg border border-[#E5E1D8] bg-white px-2 py-2 text-xs font-mono-tabular text-[#222222] outline-none focus:border-[#1E4E79] sm:min-h-0 sm:w-12 sm:px-1.5 sm:py-1.5"
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-[#78736A]">
                Each variant is saved with its own item ID and a clean color-matched icon thumbnail. You can snap or replace photos anytime in the Closet inspector.
              </p>
            </div>
          ) : (
            <form id="add-item-form" onSubmit={handleSubmit}>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-12">
                {/* Photo Capture Slot */}
                <div className="sm:col-span-5">
                  <div className="relative aspect-[3/4] w-full overflow-hidden rounded-lg border border-dashed border-[#D5CFC2] bg-[#F7F5F0]">
                    {photo ? (
                      <img
                        src={photoPreviewUrl ?? photo.compressedDataUrl}
                        alt="Captured garment preview"
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center p-4 text-center">
                        <Camera className="h-8 w-8 text-[#5F5B53]" strokeWidth={1.5} aria-hidden="true" />
                        <span className="mt-2.5 text-sm font-medium text-[#222222]">
                          Add Garment Photo
                        </span>
                        <span className="mt-1 text-[11px] text-[#78736A]">
                          Optional — uses a clean icon otherwise
                        </span>
                        <div className="mt-4 flex w-full max-w-[220px] flex-col gap-2">
                          <button
                            type="button"
                            onClick={() => cameraInputRef.current?.click()}
                            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#222222] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#3A3732] cursor-pointer md:min-h-[38px]"
                          >
                            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                            Take Photo
                          </button>
                          <button
                            type="button"
                            onClick={() => galleryInputRef.current?.click()}
                            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#D5CFC2] bg-white px-3 py-2 text-xs font-medium text-[#222222] transition-colors hover:border-[#222222] cursor-pointer md:min-h-[38px]"
                          >
                            <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                            Upload from Gallery
                          </button>
                          <button
                            type="button"
                            disabled={searchingPhoto || demoMode}
                            title={demoMode ? 'Not available in Demo Mode' : undefined}
                            onClick={() => void handleSearchWebPhoto()}
                            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#D5CFC2] bg-white px-3 py-2 text-xs font-medium text-[#1E4E79] transition-colors hover:border-[#1E4E79] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer md:min-h-[38px]"
                          >
                            <Search className="h-3.5 w-3.5" aria-hidden="true" />
                            Search Web Photo
                          </button>
                        </div>
                      </div>
                    )}

                    {(compressing || extracting || searchingPhoto) && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#F7F5F0]/88 px-4 text-center backdrop-blur-[1px]">
                        <Loader2 className="h-5 w-5 animate-spin text-[#1E4E79]" aria-hidden="true" />
                        <span className="mt-2 text-xs font-medium text-[#222222]">
                          {searchingPhoto
                            ? 'Searching product photo...'
                            : compressing
                              ? 'Compressing photo...'
                              : 'Reading garment details...'}
                        </span>
                      </div>
                    )}
                  </div>

                  {photo && (
                    <div className="mt-2.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-mono-tabular text-[#78736A]">
                          {photoSource === 'lookup' ? 'Web photo · ' : ''}
                          {formatKilobytes(photo.compressedBytes)} WebP
                        </span>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <button
                            type="button"
                            onClick={clearPhotoState}
                            className="inline-flex min-h-[44px] items-center gap-1 px-1.5 text-xs font-medium text-[#5F5B53] hover:text-[#B42318] cursor-pointer md:min-h-0 md:px-0"
                            title="Clear photo and use clean icon"
                          >
                            <Trash2 className="h-3.5 w-3.5 md:h-3 md:w-3" aria-hidden="true" />
                            Clear
                          </button>
                          <button
                            type="button"
                            onClick={() => cameraInputRef.current?.click()}
                            className="inline-flex min-h-[44px] items-center gap-1 px-1.5 text-xs font-medium text-[#1E4E79] hover:underline cursor-pointer md:min-h-0 md:px-0"
                          >
                            <Camera className="h-3.5 w-3.5 md:h-3 md:w-3" aria-hidden="true" />
                            Take Photo
                          </button>
                          <button
                            type="button"
                            onClick={() => galleryInputRef.current?.click()}
                            className="inline-flex min-h-[44px] items-center gap-1 px-1.5 text-xs font-medium text-[#1E4E79] hover:underline cursor-pointer md:min-h-0 md:px-0"
                          >
                            <ImagePlus className="h-3.5 w-3.5 md:h-3 md:w-3" aria-hidden="true" />
                            Gallery
                          </button>
                        </div>
                      </div>

                      <ThumbnailStudioControls
                        sourceDataUrl={photo.compressedDataUrl}
                        onPreviewChange={setPhotoPreviewUrl}
                        onOptionsChange={setRecolorOptions}
                        resetKey={recolorResetKey}
                        onCommit={(res) => {
                          setPhoto((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  compressedDataUrl: res.dataUrl,
                                  compressedBytes: res.bytes,
                                  width: res.width,
                                  height: res.height,
                                }
                              : prev
                          );
                          setRecolorOptions(DEFAULT_RECOLOR_OPTIONS);
                          setRecolorResetKey((k) => k + 1);
                        }}
                        disabled={saving || compressing || extracting}
                      />
                    </div>
                  )}

                  {extractDone && (
                    <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-[#1E4E79]">
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      Fields pre-filled — review &amp; save
                    </p>
                  )}

                  {extractError && (
                    <p className="mt-2 rounded-lg bg-[#FEF3F2] px-3 py-2 text-xs text-[#B42318]">
                      {extractError}
                    </p>
                  )}
                </div>

                {/* Form Fields */}
                <div className="space-y-4 sm:col-span-7">
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className="block text-xs font-medium text-[#222222]">
                        Category <span className="text-[#B42318]">*</span>
                      </span>
                      <select
                        required
                        value={category}
                        onChange={(e) => handleCategoryChange(e.target.value as Category)}
                        className="mt-1 w-full rounded-lg border border-[#E5E1D8] bg-white px-3 py-2 text-sm text-[#222222] outline-none focus:border-[#1E4E79]"
                      >
                        {CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {CATEGORY_LABELS[c]}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block">
                      <span className="block text-xs font-medium text-[#222222]">
                        Subcategory <span className="text-[#B42318]">*</span>
                      </span>
                      <select
                        required
                        value={subcategory}
                        onChange={(e) => {
                          manualEditRef.current = true;
                          setSubcategory(e.target.value);
                        }}
                        className="mt-1 w-full rounded-lg border border-[#E5E1D8] bg-white px-3 py-2 text-sm text-[#222222] capitalize outline-none focus:border-[#1E4E79]"
                      >
                        {hasCustomSubType && <option value={subcategory}>{subcategory}</option>}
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
                      <span className="block text-xs font-medium text-[#5F5B53]">Brand</span>
                      <input
                        type="text"
                        value={brand}
                        onChange={(e) => {
                          manualEditRef.current = true;
                          setBrand(e.target.value);
                        }}
                        placeholder="e.g. Uniqlo"
                        className="mt-1 w-full rounded-lg border border-[#E5E1D8] bg-white px-3 py-2 text-sm text-[#222222] outline-none focus:border-[#1E4E79]"
                      />
                    </label>

                    <label className="block">
                      <span className="block text-xs font-medium text-[#5F5B53]">Color Family</span>
                      <select
                        value={colorFamily}
                        onChange={(e) => {
                          manualEditRef.current = true;
                          setColorFamily(e.target.value as ColorFamily);
                        }}
                        className="mt-1 w-full rounded-lg border border-[#E5E1D8] bg-white px-3 py-2 text-sm text-[#222222] capitalize outline-none focus:border-[#1E4E79]"
                      >
                        {COLOR_FAMILIES.map((cf) => (
                          <option key={cf} value={cf}>
                            {cf}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className="block text-xs font-medium text-[#5F5B53]">Tag Size</span>
                      <input
                        type="text"
                        value={tagSize}
                        onChange={(e) => setTagSize(e.target.value)}
                        placeholder="e.g. M or 34x32"
                        className="mt-1 w-full rounded-lg border border-[#E5E1D8] bg-white px-3 py-2 text-sm text-[#222222] font-mono-tabular outline-none focus:border-[#1E4E79]"
                      />
                    </label>

                    <label className="block">
                      <span className="block text-xs font-medium text-[#5F5B53]">Quantity</span>
                      <input
                        type="number"
                        min={1}
                        step={1}
                        inputMode="numeric"
                        value={quantity === '' ? '' : quantity}
                        onChange={(e) => {
                          const val = e.target.value;
                          setQuantity(val === '' ? '' : Number(val));
                        }}
                        className="mt-1 w-full rounded-lg border border-[#E5E1D8] bg-white px-3 py-2 text-sm text-[#222222] font-mono-tabular outline-none focus:border-[#1E4E79]"
                      />
                    </label>
                  </div>

                  <label className="block">
                    <span className="block text-xs font-medium text-[#5F5B53]">Color Note</span>
                    <input
                      type="text"
                      value={colorNote}
                      onChange={(e) => setColorNote(e.target.value)}
                      placeholder="e.g. washed military olive"
                      className="mt-1 w-full rounded-lg border border-[#E5E1D8] bg-white px-3 py-2 text-sm text-[#222222] outline-none focus:border-[#1E4E79]"
                    />
                  </label>

                  {/* Materials Editor */}
                  <div className="border-t border-[#EFEBE3] pt-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#222222]">Materials</span>
                      <button
                        type="button"
                        onClick={() => setMaterials((prev) => [...prev, { fiber: '', pct: '' }])}
                        className="inline-flex min-h-[44px] items-center text-xs font-medium text-[#1E4E79] hover:underline cursor-pointer md:min-h-0"
                      >
                        + Add fiber
                      </button>
                    </div>
                    {materials.length > 0 && (
                      <div className="mt-2 space-y-2">
                        {materials.map((m, idx) => (
                          <div key={idx} className="flex items-center gap-2">
                            <input
                              type="text"
                              value={m.fiber}
                              onChange={(e) => updateMaterial(idx, { fiber: e.target.value })}
                              placeholder="cotton"
                              className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-[#E5E1D8] bg-white px-2.5 py-2 text-sm text-[#222222] outline-none focus:border-[#1E4E79] md:min-h-0 md:py-1.5"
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
                                className="min-h-[44px] w-16 rounded-lg border border-[#E5E1D8] bg-white px-2 py-2 text-sm text-[#222222] font-mono-tabular outline-none focus:border-[#1E4E79] md:min-h-0 md:py-1.5"
                              />
                              <span className="text-xs text-[#5F5B53]">%</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setMaterials((prev) => prev.filter((_, i) => i !== idx))}
                              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#78736A] hover:bg-[#F1EDE5] hover:text-[#B42318] cursor-pointer md:h-8 md:w-8"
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
                  <label className="block border-t border-[#EFEBE3] pt-3.5">
                    <span className="block text-xs font-semibold text-[#222222]">Additional Notes</span>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Optional details (e.g. zip-off convertible legs, hang dry only)"
                      className="mt-1.5 w-full resize-none rounded-lg border border-[#E5E1D8] bg-white px-3 py-2 text-sm text-[#222222] placeholder:text-[#8F897F] outline-none focus:border-[#1E4E79]"
                    />
                  </label>

                  {/* Collapsible Optional Measurements (in) */}
                  <div className="border-t border-[#EFEBE3] pt-3.5">
                    <button
                      type="button"
                      onClick={() => setShowMeasurements((s) => !s)}
                      className="flex min-h-[44px] w-full items-center justify-between text-left text-xs font-semibold text-[#222222] cursor-pointer md:min-h-0"
                      aria-expanded={showMeasurements}
                    >
                      <span>Optional Measurements (in)</span>
                      <ChevronDown
                        className={`h-4 w-4 text-[#5F5B53] transition-transform ${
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
                            <span className="block text-[11px] text-[#5F5B53]">{label}</span>
                            <input
                              type="number"
                              step="0.25"
                              inputMode="decimal"
                              value={measurements[key] ?? ''}
                              onChange={(e) =>
                                setMeasurements((prev) => ({
                                  ...prev,
                                  [key]: parseOptionalNumber(e.target.value),
                                }))
                              }
                              className="mt-1 w-full rounded-lg border border-[#E5E1D8] bg-white px-2 py-1.5 text-sm text-[#222222] font-mono-tabular outline-none focus:border-[#1E4E79]"
                            />
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </form>
          )}
        </div>

        {saveError && (
          <div
            role="alert"
            className="flex items-start gap-2 border-t border-[#FECDCA] bg-[#FEF3F2] px-5 py-2.5 text-xs text-[#B42318]"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">{saveError}</span>
          </div>
        )}

        {/* Footer */}
        <div className="pb-modal-safe flex items-center justify-end gap-3 border-t border-[#E5E1D8] bg-[#FAF9F6] px-5 pt-3.5 sm:pb-3.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-lg px-4 py-2 text-sm font-medium text-[#5F5B53] transition-colors hover:bg-[#EFECE5] hover:text-[#222222] cursor-pointer md:min-h-[42px]"
          >
            Cancel
          </button>
          {variants.length > 1 ? (
            <button
              type="button"
              disabled={saving || selectedVariantCount === 0}
              onClick={() => void handleSaveSelectedVariants()}
              className="min-h-[44px] rounded-lg bg-[#1E4E79] px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-[#173E61] disabled:bg-[#C8C3B8] cursor-pointer md:min-h-[42px]"
            >
              {saving ? 'Saving...' : `Add Selected (${selectedVariantCount})`}
            </button>
          ) : (
            <button
              type="submit"
              form="add-item-form"
              disabled={saving || compressing}
              className="min-h-[44px] rounded-lg bg-[#1E4E79] px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-[#173E61] disabled:bg-[#C8C3B8] cursor-pointer md:min-h-[42px]"
            >
              {saving ? 'Saving...' : saveError ? 'Retry Save' : 'Save to Closet'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
