import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  GripVertical,
  Loader2,
  MapPin,
  MessageSquareText,
  Pencil,
  Send,
  Shuffle,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  ALL_OPTIONAL_CONSTRAINTS,
  CATEGORY_LABELS,
  CATEGORIES,
  formatItemLabel,
  type Category,
  type ConstraintState,
  type GeneratedOutfit,
  type ProfileData,
  type SavedOutfit,
  type StylingPreview,
  type WardrobeData,
  type WardrobeItem,
  type WeatherOption,
} from '../types/closet';
import type { LocalWeatherData } from '../lib/weather';
import { GarmentThumbnail } from './GarmentThumbnail';
import { ManualOutfitModal, type ManualOutfitDraft } from './ManualOutfitModal';
import { PinButton } from './PinButton';
import { PrepareGeminiTryOn } from './PrepareGeminiTryOn';

export type SituationOption = 'casual' | 'office' | 'formal' | 'gym';

export interface OutfitBuilderTabProps {
  profile: ProfileData;
  wardrobe: WardrobeData;
  images: Record<string, string>;
  imageVersions?: Record<string, number>;
  imageCacheBustVersion?: number;
  prompt: string;
  onPromptChange: (val: string) => void;
  situation: SituationOption;
  onSituationChange: (s: SituationOption) => void;
  weather: WeatherOption;
  onWeatherChange: (w: WeatherOption) => void;
  useLocalWeather: boolean;
  onUseLocalWeatherChange: (enabled: boolean) => void;
  localWeather: LocalWeatherData | null;
  weatherLoading: boolean;
  weatherNotice: string | null;
  hasSavedLocation: boolean;
  constraints: Record<Category, ConstraintState>;
  onConstraintsChange: (next: Record<Category, ConstraintState>) => void;
  selectedIds: number[];
  pinnedItemIds: string[];
  onTogglePinItem: (itemId: number) => void;
  onClearPins: () => void;
  onSelectedIdsChange: (next: number[]) => void;
  generatedMeta: GeneratedOutfit | null;
  stylePreview: StylingPreview | null;
  generatingOutfit: boolean;
  generatingTryOn: boolean;
  errorMsg: string | null;
  onRunGenerate: (
    requestPrompt: string,
    activeConstraints: Record<Category, ConstraintState>,
    activeWeather: WeatherOption,
    activeSituation: SituationOption,
    mode: 'preset' | 'prompt',
    includeUnavailable: boolean
  ) => void;
  onCancelGenerate: () => void;
  onRandomOutfit: (includeUnavailable: boolean) => void;
  onClearOutfit: () => void;
  onGenerateTryOn: () => void;
  savedOutfits: SavedOutfit[];
  onCreateSavedOutfit: (draft: ManualOutfitDraft) => void;
  onUpdateSavedOutfit: (outfitId: string, draft: ManualOutfitDraft) => void;
  onDeleteSavedOutfit: (outfitId: string) => void;
  onReorderSavedOutfits: (orderedIds: string[]) => void;
  onLoadSavedOutfit: (outfit: SavedOutfit) => void;
  builtFeedback: string | null;
  builtFeedbackLoading: boolean;
  builtFeedbackError: string | null;
  onAskBuiltFeedback: () => void;
  onClearBuiltFeedback: () => void;
  onAskSavedOutfitFeedback: (outfitId: string) => Promise<void>;
  onClearSavedOutfitFeedback: (outfitId: string) => void;
  demoMode?: boolean;
}

function WeatherConditionIcon({ code, className }: { code: number; className?: string }) {
  if (code === 0 || code === 1) return <Sun className={className} aria-hidden="true" />;
  if (code === 2) return <CloudSun className={className} aria-hidden="true" />;
  if (code === 3) return <Cloud className={className} aria-hidden="true" />;
  if (code === 45 || code === 48) return <CloudFog className={className} aria-hidden="true" />;
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return <CloudSnow className={className} aria-hidden="true" />;
  }
  if (code >= 95) return <CloudLightning className={className} aria-hidden="true" />;
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return <CloudRain className={className} aria-hidden="true" />;
  }
  return <CloudSun className={className} aria-hidden="true" />;
}

const SITUATION_OPTIONS: Array<{ id: SituationOption; label: string }> = [
  { id: 'casual', label: 'Casual' },
  { id: 'office', label: 'Office' },
  { id: 'formal', label: 'Formal' },
  { id: 'gym', label: 'Gym' },
];

const WEATHER_OPTIONS: Array<{ id: WeatherOption; label: string }> = [
  { id: 'hot', label: 'Hot' },
  { id: 'mild', label: 'Mild' },
  { id: 'cold', label: 'Cold' },
  { id: 'rainy', label: 'Rainy' },
];

const LAYER_ORDER: Category[] = [
  'headwear',
  'outerwear',
  'mid_layers',
  'tops',
  'bottoms',
  'footwear',
  'accessories',
  'essentials',
];

interface OutfitPromptFormProps {
  initialPrompt: string;
  generatingOutfit: boolean;
  onDraftChange: (val: string) => void;
  onSubmitPrompt: (val: string) => void;
  onCancelGenerate: () => void;
  demoMode?: boolean;
}

const OutfitPromptForm = memo(function OutfitPromptForm({
  initialPrompt,
  generatingOutfit,
  onDraftChange,
  onSubmitPrompt,
  onCancelGenerate,
  demoMode = false,
}: OutfitPromptFormProps) {
  const [draftPrompt, setDraftPrompt] = useState(initialPrompt);
  const draftRef = useRef(initialPrompt);
  const hasPromptText = draftPrompt.trim().length > 0;

  useEffect(() => {
    if (initialPrompt !== draftRef.current) {
      draftRef.current = initialPrompt;
      setDraftPrompt(initialPrompt);
    }
  }, [initialPrompt]);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!draftRef.current.trim()) return;
        onSubmitPrompt(draftRef.current);
      }}
      className="shrink-0 rounded-xl border border-subtle bg-surface p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="outfit-prompt" className="block text-sm font-semibold text-primary">
          Describe the outfit or occasion
        </label>
        {demoMode && (
          <span className="text-[11px] font-medium text-muted">
            Sample preview (Demo Mode)
          </span>
        )}
      </div>
      <textarea
        id="outfit-prompt"
        rows={3}
        value={draftPrompt}
        onChange={(e) => {
          const val = e.target.value;
          draftRef.current = val;
          setDraftPrompt(val);
          onDraftChange(val);
        }}
        placeholder='e.g. "Build around my brown chinos for a casual dinner"'
        className="mt-2.5 w-full resize-none rounded-lg border border-subtle bg-recessed px-3.5 py-2.5 text-sm text-primary placeholder:text-muted outline-none transition-colors focus:border-accent focus:bg-surface"
      />
      <div className="mt-3 flex items-center gap-2">
        <button
          type="submit"
          disabled={generatingOutfit || !hasPromptText}
          title={!hasPromptText ? 'Enter a description to generate from text' : undefined}
          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-btn-primary px-4 py-2 text-sm font-medium text-btn-primary-text transition-colors hover:bg-btn-primary-hover disabled:cursor-not-allowed disabled:opacity-55 cursor-pointer md:min-h-[42px]"
        >
          {generatingOutfit ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Generating...
            </>
          ) : (
            <>
              <Send className="h-4 w-4" aria-hidden="true" />
              Generate Outfit
            </>
          )}
        </button>
        {generatingOutfit && (
          <button
            type="button"
            onClick={onCancelGenerate}
            className="min-h-[44px] rounded-lg border border-danger/40 bg-surface px-4 py-2 text-sm font-medium text-danger-text hover:bg-danger-bg cursor-pointer md:min-h-[42px]"
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
});

export const OutfitBuilderTab = memo(function OutfitBuilderTab({
  profile,
  wardrobe,
  images,
  imageVersions = {},
  imageCacheBustVersion = 0,
  prompt,
  onPromptChange,
  situation,
  onSituationChange,
  weather,
  onWeatherChange,
  useLocalWeather,
  onUseLocalWeatherChange,
  localWeather,
  weatherLoading,
  weatherNotice,
  hasSavedLocation,
  constraints,
  onConstraintsChange,
  selectedIds,
  pinnedItemIds,
  onTogglePinItem,
  onClearPins,
  onSelectedIdsChange,
  generatedMeta,
  stylePreview,
  generatingOutfit,
  generatingTryOn,
  errorMsg,
  onRunGenerate,
  onCancelGenerate,
  onRandomOutfit,
  onClearOutfit,
  onGenerateTryOn,
  savedOutfits,
  onCreateSavedOutfit,
  onUpdateSavedOutfit,
  onDeleteSavedOutfit,
  onReorderSavedOutfits,
  onLoadSavedOutfit,
  builtFeedback,
  builtFeedbackLoading,
  builtFeedbackError,
  onAskBuiltFeedback,
  onClearBuiltFeedback,
  onAskSavedOutfitFeedback,
  onClearSavedOutfitFeedback,
  demoMode = false,
}: OutfitBuilderTabProps) {
  // 3-page left column: 0 = Make an Outfit, 1 = Styling Preview, 2 = Saved Outfits
  const [page, setPage] = useState<0 | 1 | 2>(0);
  const draftPromptRef = useRef(prompt);
  const onPromptChangeRef = useRef(onPromptChange);

  // Manual outfit modal state
  const [manualModalState, setManualModalState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    outfit: SavedOutfit | null;
    initialItemIds: number[];
    initialName: string;
  }>({
    open: false,
    mode: 'create',
    outfit: null,
    initialItemIds: [],
    initialName: '',
  });

  // Saved outfits UI state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedbackLoadingId, setFeedbackLoadingId] = useState<string | null>(null);
  const [feedbackErrorById, setFeedbackErrorById] = useState<Record<string, string>>({});
  // Desktop-only drag state (armed strictly from non-touch grip handle)
  const [dragArmedId, setDragArmedId] = useState<string | null>(null);
  const [dragSourceId, setDragSourceId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  // Weather summary popover state
  const [weatherPopoverOpen, setWeatherPopoverOpen] = useState(false);
  const weatherPopoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!useLocalWeather || !localWeather) {
      setWeatherPopoverOpen(false);
    }
  }, [useLocalWeather, localWeather]);

  useEffect(() => {
    if (!weatherPopoverOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (weatherPopoverRef.current && !weatherPopoverRef.current.contains(e.target as Node)) {
        setWeatherPopoverOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setWeatherPopoverOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [weatherPopoverOpen]);

  useEffect(() => {
    onPromptChangeRef.current = onPromptChange;
  }, [onPromptChange]);

  useEffect(() => {
    draftPromptRef.current = prompt;
  }, [prompt]);

  useEffect(() => {
    return () => {
      onPromptChangeRef.current(draftPromptRef.current);
    };
  }, []);

  const handleDraftPromptChange = useCallback((val: string) => {
    draftPromptRef.current = val;
  }, []);

  const flushPromptIfNeeded = useCallback(
    (nextPage: 0 | 1 | 2) => {
      if (nextPage !== 0 && draftPromptRef.current !== prompt) {
        onPromptChange(draftPromptRef.current);
      }
      setPage(nextPage);
    },
    [onPromptChange, prompt]
  );

  const [includeUnavailable, setIncludeUnavailable] = useState(false);

  const handleGenerateFromPresets = useCallback(() => {
    setPage(0);
    onRunGenerate('', constraints, weather, situation, 'preset', includeUnavailable);
  }, [onRunGenerate, constraints, weather, situation, includeUnavailable]);

  const handleSubmitPrompt = useCallback(
    (val: string) => {
      const trimmed = val.trim();
      draftPromptRef.current = val;
      if (val !== prompt) onPromptChange(val);
      if (!trimmed) return;
      setPage(0);
      onRunGenerate(trimmed, constraints, weather, situation, 'prompt', includeUnavailable);
    },
    [prompt, onPromptChange, onRunGenerate, constraints, weather, situation, includeUnavailable]
  );

  const categoryCounts = useMemo(() => {
    const counts = {} as Record<Category, number>;
    for (const cat of CATEGORIES) counts[cat] = 0;
    for (const item of wardrobe.items) {
      counts[item.category] = (counts[item.category] ?? 0) + 1;
    }
    return counts;
  }, [wardrobe.items]);

  const wardrobeById = useMemo(
    () => new Map(wardrobe.items.map((it) => [it.item_id, it])),
    [wardrobe.items]
  );

  const selectedItems = useMemo(() => {
    return selectedIds
      .map((id) => wardrobeById.get(id))
      .filter((it): it is WardrobeItem => Boolean(it))
      .sort((a, b) => LAYER_ORDER.indexOf(a.category) - LAYER_ORDER.indexOf(b.category));
  }, [selectedIds, wardrobeById]);

  const setConstraint = (cat: Category, state: ConstraintState) => {
    onConstraintsChange({ ...constraints, [cat]: state });
  };

  const cyclePrevPage = () => flushPromptIfNeeded(((page + 2) % 3) as 0 | 1 | 2);
  const cycleNextPage = () => flushPromptIfNeeded(((page + 1) % 3) as 0 | 1 | 2);
  const frontRefImg = profile.reference_images.front_file_id
    ? images[profile.reference_images.front_file_id] ?? null
    : null;

  const openBuildManualModal = useCallback(() => {
    setManualModalState({
      open: true,
      mode: 'create',
      outfit: null,
      initialItemIds: [],
      initialName: '',
    });
  }, []);

  const openSaveCurrentModal = useCallback(() => {
    setManualModalState({
      open: true,
      mode: 'create',
      outfit: null,
      initialItemIds: selectedIds,
      initialName: generatedMeta?.title || '',
    });
  }, [selectedIds, generatedMeta?.title]);

  const openEditSavedModal = useCallback((outfit: SavedOutfit) => {
    setManualModalState({
      open: true,
      mode: 'edit',
      outfit,
      initialItemIds: outfit.itemIds,
      initialName: outfit.name,
    });
  }, []);

  const closeManualModal = useCallback(() => {
    setManualModalState((prev) => ({ ...prev, open: false }));
  }, []);

  const handleSaveManualModal = useCallback(
    (draft: ManualOutfitDraft) => {
      if (manualModalState.mode === 'edit' && manualModalState.outfit) {
        onUpdateSavedOutfit(manualModalState.outfit.id, draft);
      } else {
        onCreateSavedOutfit(draft);
        setPage(2);
      }
      closeManualModal();
    },
    [manualModalState.mode, manualModalState.outfit, onUpdateSavedOutfit, onCreateSavedOutfit, closeManualModal]
  );

  const handleDeleteFromModal = useCallback(
    (outfitId: string) => {
      onDeleteSavedOutfit(outfitId);
      setConfirmDeleteId(null);
      closeManualModal();
    },
    [onDeleteSavedOutfit, closeManualModal]
  );

  const moveSavedOutfit = useCallback(
    (index: number, direction: -1 | 1) => {
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= savedOutfits.length) return;
      const ordered = savedOutfits.map((o) => o.id);
      const [moved] = ordered.splice(index, 1);
      ordered.splice(targetIndex, 0, moved);
      onReorderSavedOutfits(ordered);
    },
    [savedOutfits, onReorderSavedOutfits]
  );

  const reorderByIds = useCallback(
    (sourceId: string, targetId: string) => {
      if (!sourceId || !targetId || sourceId === targetId) return;
      const ordered = savedOutfits.map((o) => o.id);
      const fromIdx = ordered.indexOf(sourceId);
      const toIdx = ordered.indexOf(targetId);
      if (fromIdx === -1 || toIdx === -1) return;
      const [moved] = ordered.splice(fromIdx, 1);
      ordered.splice(toIdx, 0, moved);
      onReorderSavedOutfits(ordered);
    },
    [savedOutfits, onReorderSavedOutfits]
  );

  const triggerSavedFeedback = useCallback(
    async (outfitId: string) => {
      setFeedbackLoadingId(outfitId);
      setFeedbackErrorById((prev) => {
        if (!prev[outfitId]) return prev;
        const copy = { ...prev };
        delete copy[outfitId];
        return copy;
      });
      try {
        await onAskSavedOutfitFeedback(outfitId);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not load AI feedback.';
        setFeedbackErrorById((prev) => ({ ...prev, [outfitId]: msg }));
      } finally {
        setFeedbackLoadingId((curr) => (curr === outfitId ? null : curr));
      }
    },
    [onAskSavedOutfitFeedback]
  );

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col px-4 py-5 sm:px-6 lg:min-h-0 lg:flex-1 lg:overflow-hidden lg:px-8 lg:py-6">
      <div className="grid flex-1 grid-cols-1 gap-6 lg:min-h-0 lg:grid-cols-12 lg:items-stretch">
        {/* Left Column: 3-Page Deck with Left / Right Arrows */}
        <section className="flex min-h-[540px] flex-col overflow-hidden rounded-xl border border-subtle bg-surface lg:col-span-7 lg:min-h-0">
          {/* Centered Tab Bar with Left / Right Arrows and Vertical Pipes */}
          <div className="flex shrink-0 items-center justify-between gap-1.5 border-b border-subtle bg-recessed px-2.5 py-2 sm:gap-3 sm:px-4 sm:py-2.5">
            <button
              type="button"
              onClick={cyclePrevPage}
              aria-label="Previous view"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-strong bg-surface text-primary transition-colors hover:border-primary cursor-pointer md:h-8 md:w-8"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <div
              role="tablist"
              aria-label="Outfit builder view"
              className="flex min-w-0 items-center gap-1 overflow-x-auto no-scrollbar sm:gap-2"
            >
              <button
                type="button"
                role="tab"
                aria-selected={page === 0}
                onClick={() => flushPromptIfNeeded(0)}
                className={`min-h-[38px] whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors sm:px-3 sm:text-sm md:min-h-0 cursor-pointer ${
                  page === 0
                    ? 'bg-active text-primary'
                    : 'text-secondary hover:bg-surface-hover hover:text-primary'
                }`}
              >
                <span className="sm:hidden">Outfit</span>
                <span className="hidden sm:inline">Make an Outfit</span>
              </button>
              <span aria-hidden="true" className="h-4 w-px shrink-0 bg-strong" />
              <button
                type="button"
                role="tab"
                aria-selected={page === 1}
                onClick={() => flushPromptIfNeeded(1)}
                className={`min-h-[38px] whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors sm:px-3 sm:text-sm md:min-h-0 cursor-pointer ${
                  page === 1
                    ? 'bg-active text-primary'
                    : 'text-secondary hover:bg-surface-hover hover:text-primary'
                }`}
              >
                <span className="sm:hidden">Preview</span>
                <span className="hidden sm:inline">Styling Preview</span>
              </button>
              <span aria-hidden="true" className="h-4 w-px shrink-0 bg-strong" />
              <button
                type="button"
                role="tab"
                aria-selected={page === 2}
                onClick={() => flushPromptIfNeeded(2)}
                className={`min-h-[38px] whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors sm:px-3 sm:text-sm md:min-h-0 cursor-pointer ${
                  page === 2
                    ? 'bg-active text-primary'
                    : 'text-secondary hover:bg-surface-hover hover:text-primary'
                }`}
              >
                <span className="sm:hidden">Saved ({savedOutfits.length})</span>
                <span className="hidden sm:inline">Saved Outfits ({savedOutfits.length})</span>
              </button>
            </div>

            <button
              type="button"
              onClick={cycleNextPage}
              aria-label="Next view"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-strong bg-surface text-primary transition-colors hover:border-primary cursor-pointer md:h-8 md:w-8"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {page === 0 ? (
            /* PAGE 1: Presets + Generate + Random at TOP, Selected Wardrobe BELOW */
            <div className="flex flex-1 flex-col overflow-hidden p-3.5 sm:p-5">
              {/* Presets + Actions Row (Row 1) & Local Weather Toggle (Row 2) */}
              <div className="flex shrink-0 flex-wrap items-center gap-1.5 pb-3 border-b border-subtle sm:pb-3.5">
                <div
                  role="group"
                  aria-label="Situation preset"
                  className="grid w-full grid-cols-4 rounded-lg bg-track p-0.5 sm:inline-flex sm:min-h-[34px] sm:w-auto sm:items-center sm:shrink-0"
                >
                  {SITUATION_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onSituationChange(opt.id)}
                      className={`min-h-[32px] rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer md:min-h-[28px] ${
                        situation === opt.id
                          ? 'bg-surface text-primary shadow-sm'
                          : 'text-secondary hover:text-primary'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div
                  role="group"
                  aria-label="Weather condition"
                  className={`grid w-full grid-cols-4 rounded-lg bg-track p-0.5 transition-opacity sm:inline-flex sm:min-h-[34px] sm:w-auto sm:items-center sm:shrink-0 ${
                    useLocalWeather && localWeather ? 'opacity-60 hover:opacity-100' : ''
                  }`}
                >
                  {WEATHER_OPTIONS.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => {
                        if (useLocalWeather) onUseLocalWeatherChange(false);
                        onWeatherChange(w.id);
                      }}
                      className={`min-h-[32px] rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer md:min-h-[28px] ${
                        !(useLocalWeather && localWeather) && weather === w.id
                          ? 'bg-surface text-primary shadow-sm'
                          : 'text-secondary hover:text-primary'
                      }`}
                    >
                      {w.label}
                    </button>
                  ))}
                </div>

                <div className="flex w-full items-center gap-1.5 sm:ml-auto sm:w-auto">
                  {generatingOutfit ? (
                    <button
                      type="button"
                      onClick={onCancelGenerate}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-lg border border-danger/40 bg-surface px-2.5 text-xs font-medium text-danger-text hover:bg-danger-bg whitespace-nowrap sm:flex-none sm:shrink-0 md:min-h-[34px] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      Cancel
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleGenerateFromPresets}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-btn-primary px-3 text-xs font-medium text-btn-primary-text hover:bg-btn-primary-hover whitespace-nowrap sm:flex-none sm:shrink-0 md:min-h-[34px] cursor-pointer"
                    >
                      Generate
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={openBuildManualModal}
                    title="Build outfit manually"
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-lg border border-strong bg-surface px-2.5 text-xs font-medium text-primary hover:border-primary hover:bg-recessed whitespace-nowrap sm:flex-none sm:shrink-0 md:min-h-[34px] cursor-pointer"
                  >
                    <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Manual</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onRandomOutfit(includeUnavailable)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-lg border border-strong bg-surface px-2.5 text-xs font-medium text-primary hover:border-primary hover:bg-recessed whitespace-nowrap sm:flex-none sm:shrink-0 md:min-h-[34px] cursor-pointer"
                  >
                    <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                    Random
                  </button>
                </div>

                {/* Local Weather Toggle, Include Unavailable Checkbox & Compact Badge */}
                <div className="relative flex w-full flex-wrap items-center justify-between gap-3 pt-1.5">
                  <div className="flex flex-wrap items-center gap-4">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={useLocalWeather}
                      disabled={!hasSavedLocation}
                      onClick={() => onUseLocalWeatherChange(!useLocalWeather)}
                      className={`inline-flex min-h-[32px] items-center gap-2 text-xs font-medium transition-colors ${
                        hasSavedLocation
                          ? 'text-secondary hover:text-primary cursor-pointer'
                          : 'text-muted cursor-not-allowed'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full border transition-colors ${
                          useLocalWeather && hasSavedLocation
                            ? 'border-accent bg-accent'
                            : 'border-strong bg-surface-hover'
                        }`}
                      >
                        <span
                          className={`inline-block h-2.5 w-2.5 rounded-full transition-transform ${
                            useLocalWeather && hasSavedLocation
                              ? 'translate-x-3.5 bg-accent-text'
                              : 'translate-x-0.5 bg-muted'
                          }`}
                        />
                      </span>
                      <span>Use local weather</span>
                    </button>

                    <label className="inline-flex min-h-[32px] items-center gap-2 text-xs font-medium text-secondary cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeUnavailable}
                        onChange={(e) => setIncludeUnavailable(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-strong text-accent focus:ring-accent"
                      />
                      <span>Include unavailable items</span>
                    </label>
                  </div>

                  {!hasSavedLocation ? (
                    <span className="text-[11px] text-muted">
                      Add city &amp; state in Profile
                    </span>
                  ) : useLocalWeather && weatherLoading ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-subtle bg-recessed px-2.5 py-0.5 text-[11px] font-medium text-secondary">
                      <Loader2 className="h-3 w-3 animate-spin text-accent" aria-hidden="true" />
                      Checking weather...
                    </span>
                  ) : useLocalWeather && localWeather ? (
                    <div ref={weatherPopoverRef} className="inline-flex max-w-full shrink-0 sm:relative">
                      <button
                        type="button"
                        onClick={() => setWeatherPopoverOpen((prev) => !prev)}
                        aria-expanded={weatherPopoverOpen}
                        aria-haspopup="dialog"
                        title="Tap for full rest-of-day weather summary"
                        className="inline-flex h-6 max-w-full items-center gap-1 rounded-full border border-subtle bg-recessed px-2.5 text-[11px] font-medium whitespace-nowrap text-primary transition-colors hover:border-strong hover:bg-surface-hover cursor-pointer"
                      >
                        <WeatherConditionIcon
                          code={localWeather.weatherCode}
                          className="h-3.5 w-3.5 shrink-0 text-accent"
                        />
                        {localWeather.precipitationLikely ? (
                          <>
                            <span className="font-mono-tabular font-semibold">
                              {localWeather.temperatureF}°
                            </span>
                            <span className="font-mono-tabular text-secondary">
                              ({localWeather.highF}°/{localWeather.lowF}°)
                            </span>
                            <span className="truncate text-accent">
                              ·{' '}
                              {localWeather.peakPrecipProbability > 0
                                ? `${localWeather.peakPrecipProbability}% `
                                : ''}
                              {(localWeather.laterWetCondition || localWeather.condition)
                                .toLowerCase()
                                .includes('snow')
                                ? 'snow'
                                : 'rain'}
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="font-mono-tabular font-semibold">
                              {localWeather.temperatureF}°
                            </span>
                            <span className="truncate text-secondary">
                              {localWeather.condition}
                            </span>
                            <span className="font-mono-tabular shrink-0 text-muted">
                              · {localWeather.highF}°/{localWeather.lowF}°
                            </span>
                          </>
                        )}
                      </button>

                      {weatherPopoverOpen && (
                        <div
                          role="dialog"
                          aria-label="Rest-of-day local weather summary"
                          className="animate-fade-settle absolute inset-x-0 top-full z-30 mt-1.5 rounded-xl border border-subtle bg-surface p-3.5 text-left shadow-lg sm:inset-x-auto sm:right-0 sm:w-72"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-primary">
                              <MapPin className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                              <span className="truncate">{localWeather.resolvedName}</span>
                              {localWeather.isDemo && (
                                <span className="shrink-0 text-[10px] font-medium text-muted">
                                  (Demo)
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => setWeatherPopoverOpen(false)}
                              aria-label="Close weather summary"
                              className="rounded p-0.5 text-muted hover:text-primary cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-subtle bg-recessed px-2.5 py-2">
                            <div className="flex items-center gap-2">
                              <WeatherConditionIcon
                                code={localWeather.weatherCode}
                                className="h-4 w-4 shrink-0 text-accent"
                              />
                              <div>
                                <div className="text-xs font-semibold text-primary">
                                  <span className="font-mono-tabular">{localWeather.temperatureF}°F</span>{' '}
                                  <span className="font-normal text-secondary">
                                    · {localWeather.condition}
                                  </span>
                                </div>
                                <div className="text-[11px] text-muted">Rest of today</div>
                              </div>
                            </div>
                            <div className="text-right font-mono-tabular text-xs">
                              <div className="font-semibold text-primary">
                                H {localWeather.highF}°
                              </div>
                              <div className="text-secondary">L {localWeather.lowF}°</div>
                            </div>
                          </div>

                          <div className="mt-2 space-y-1 text-[11px] leading-relaxed text-secondary">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-muted">Peak rain chance</span>
                              <span className="font-medium text-primary">
                                {localWeather.peakPrecipProbability > 0
                                  ? `${localWeather.peakPrecipProbability}%${
                                      localWeather.peakPrecipTimeLabel
                                        ? ` around ${localWeather.peakPrecipTimeLabel}`
                                        : ''
                                    }`
                                  : 'Low through midnight'}
                              </span>
                            </div>
                            {localWeather.precipitationIn > 0 && (
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-muted">Expected total</span>
                                <span className="font-mono-tabular font-medium text-primary">
                                  {localWeather.precipitationIn}&quot;
                                </span>
                              </div>
                            )}
                            {localWeather.forecastLaterWet && (
                              <p className="mt-1 rounded-md border border-accent/25 bg-accent-soft px-2 py-1 text-[11px] text-accent">
                                {localWeather.laterWetCondition ?? 'Precipitation'} forecast later today
                                {localWeather.peakPrecipTimeLabel
                                  ? ` (${localWeather.peakPrecipTimeLabel})`
                                  : ''}
                                .
                              </p>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : useLocalWeather && weatherNotice ? (
                    <span className="text-[11px] text-muted">{weatherNotice}</span>
                  ) : null}
                </div>
              </div>

              {/* Unified Scrollable Outfit Results Area */}
              <div className="mt-3.5 flex-1 overflow-y-auto pr-1">
                {errorMsg && (
                  <p className="mb-3 rounded-lg bg-danger-bg px-3 py-2 text-xs text-danger-text">
                    {errorMsg}
                  </p>
                )}

                {/* Selected Items Title + Actions Row, then Full-Width Rationale */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="min-w-0 flex-1 text-base font-semibold text-primary">
                    {generatedMeta?.title || 'Selected Items'}
                  </h2>
                  {selectedItems.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={openSaveCurrentModal}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-strong bg-surface px-2.5 py-1 text-xs font-medium text-primary transition-colors hover:border-accent hover:text-accent cursor-pointer md:min-h-[32px]"
                      >
                        <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Save Outfit</span>
                      </button>
                      <button
                        type="button"
                        onClick={onAskBuiltFeedback}
                        disabled={builtFeedbackLoading}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-accent/40 bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent transition-colors hover:border-accent disabled:opacity-60 cursor-pointer md:min-h-[32px]"
                      >
                        {builtFeedbackLoading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{builtFeedbackLoading ? 'Reviewing...' : 'Ask AI for feedback'}</span>
                      </button>
                      {pinnedItemIds.length > 0 && (
                        <button
                          type="button"
                          onClick={onClearPins}
                          className="inline-flex min-h-[38px] items-center px-2 text-xs font-medium text-accent hover:underline whitespace-nowrap cursor-pointer md:min-h-[32px]"
                        >
                          Clear pins ({pinnedItemIds.length})
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onClearOutfit}
                        className="inline-flex min-h-[38px] items-center px-2 text-xs font-medium text-muted hover:text-primary whitespace-nowrap cursor-pointer md:min-h-[32px]"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>

                {generatedMeta?.rationale && (
                  <p className="mt-1.5 text-xs leading-relaxed text-secondary">
                    {generatedMeta.rationale}
                  </p>
                )}

                {builtFeedbackError && (
                  <p className="mt-2.5 rounded-lg bg-danger-bg px-3 py-2 text-xs text-danger-text">
                    {builtFeedbackError}
                  </p>
                )}

                {builtFeedback && (
                  <div className="mt-3 rounded-xl border border-accent/30 bg-accent-soft px-3.5 py-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-accent">
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>AI Outfit Feedback</span>
                      </div>
                      <button
                        type="button"
                        onClick={onClearBuiltFeedback}
                        aria-label="Dismiss AI feedback"
                        className="rounded p-0.5 text-muted hover:text-primary cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-primary">{builtFeedback}</p>
                  </div>
                )}

                {/* Selected Wardrobe Grid */}
                <div className="mt-3">
                  {selectedItems.length === 0 ? (
                    <div className="flex h-full min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed border-strong bg-recessed px-6 py-10 text-center">
                      <p className="text-sm font-medium text-primary">
                        {wardrobe.items.length === 0
                          ? 'Your closet is empty'
                          : generatingOutfit
                            ? 'Picking matching pieces from your closet...'
                            : 'No outfit selected yet'}
                      </p>
                      <p className="mt-1 max-w-[36ch] text-xs text-muted">
                        {wardrobe.items.length === 0
                          ? 'Add a few pieces in Closet first to build outfits and styling previews.'
                          : 'Generate with AI, pick pieces with Manual, or press Random.'}
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {selectedItems.map((item) => {
                        const isPinned = pinnedItemIds.includes(String(item.item_id));
                        return (
                          <div
                            key={item.item_id}
                            className={`group relative flex flex-col overflow-hidden rounded-lg border transition-colors ${
                              isPinned
                                ? 'border-accent bg-accent-soft/25 ring-1 ring-accent/40'
                                : 'border-subtle bg-recessed'
                            }`}
                          >
                            <PinButton
                              pinned={isPinned}
                              onToggle={() => onTogglePinItem(item.item_id)}
                              label={formatItemLabel(item)}
                              size="card"
                              className="absolute top-1 left-1 z-10 md:top-1.5 md:left-1.5"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                onSelectedIdsChange(selectedIds.filter((id) => id !== item.item_id))
                              }
                              aria-label={`Remove ${formatItemLabel(item)}`}
                              className="absolute top-1 right-1 z-10 flex h-10 w-10 items-center justify-center rounded-md bg-surface/90 text-secondary opacity-90 shadow-sm transition-colors hover:bg-surface hover:text-danger-text cursor-pointer md:top-1.5 md:right-1.5 md:h-7 md:w-7"
                            >
                              <X className="h-4 w-4 md:h-3.5 md:w-3.5" />
                            </button>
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
                            />
                            <div className="px-2.5 py-2">
                              <span className="line-clamp-2 text-xs font-medium leading-snug text-primary">
                                {formatItemLabel(item)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {generatedMeta?.missing_note && (
                    <p className="mt-3 text-xs text-muted">Note: {generatedMeta.missing_note}</p>
                  )}
                </div>
              </div>
            </div>
          ) : page === 1 ? (
            /* PAGE 2: Styling Preview + Tall Portrait Board */
            <div className="flex flex-1 flex-col overflow-hidden p-5">
              <div className="flex shrink-0 flex-col gap-1.5">
                <button
                  type="button"
                  onClick={onGenerateTryOn}
                  disabled={selectedItems.length === 0 || generatingTryOn}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-accent px-5 py-2 text-sm font-medium text-accent-text transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:bg-disabled cursor-pointer"
                >
                  {generatingTryOn ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Building Styling Preview...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                      Generate Styling Preview
                    </>
                  )}
                </button>
                {demoMode && (
                  <p className="text-center text-[11px] text-muted">
                    Live Gemini calls not available in Demo Mode · shows a sample preview
                  </p>
                )}
              </div>

              {errorMsg && (
                <p className="mt-2.5 shrink-0 rounded-lg bg-danger-bg px-3 py-2 text-xs text-danger-text">
                  {errorMsg}
                </p>
              )}

              {/* Scrollable Page 2 Body: Styling Preview + Prepare for Gemini Try-On */}
              <div className="mt-3 flex-1 overflow-y-auto pr-0.5">
                <div className="flex flex-col rounded-xl border border-subtle bg-surface-hover p-4">
                  {generatingTryOn ? (
                    <div className="flex min-h-[220px] flex-col items-center justify-center gap-2.5 px-6 text-center">
                      <Loader2 className="h-6 w-6 animate-spin text-accent" aria-hidden="true" />
                      <p className="text-sm font-medium text-primary">
                        Analyzing drape, layering, and proportions...
                      </p>
                    </div>
                  ) : stylePreview ? (
                    <div className="flex flex-col gap-4">
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                        {frontRefImg && (
                          <div className="sm:col-span-5">
                            <img
                              src={frontRefImg}
                              alt="Your front reference photo"
                              className="aspect-[3/4] w-full rounded-lg border border-surface object-cover shadow-sm"
                            />
                          </div>
                        )}
                        <div
                          className={`flex flex-col gap-2.5 ${frontRefImg ? 'sm:col-span-7' : 'sm:col-span-12'}`}
                        >
                          <h3 className="font-display text-lg font-semibold leading-snug text-primary">
                            {stylePreview.headline}
                          </h3>
                          <div className="flex flex-wrap gap-2">
                            {selectedItems.slice(0, 6).map((item) => (
                              <div
                                key={item.item_id}
                                className="h-16 w-12 overflow-hidden rounded-md border border-surface bg-surface shadow-sm"
                                title={formatItemLabel(item)}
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
                            ))}
                          </div>
                          <div className="rounded-lg border border-subtle bg-surface p-3">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                              Proportion &amp; Fit
                            </p>
                            <p className="mt-1 text-xs leading-relaxed text-primary">
                              {stylePreview.proportion_note}
                            </p>
                          </div>
                          <div className="rounded-lg border border-subtle bg-surface p-3">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                              Color Harmony
                            </p>
                            <p className="mt-1 text-xs leading-relaxed text-primary">
                              {stylePreview.color_harmony}
                            </p>
                          </div>
                        </div>
                      </div>

                      {stylePreview.layering_steps.length > 0 && (
                        <div className="rounded-lg border border-subtle bg-surface p-3.5">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                            Layering Order
                          </p>
                          <ol className="mt-2 space-y-1.5 text-xs leading-relaxed text-primary">
                            {stylePreview.layering_steps.map((step, idx) => (
                              <li key={idx} className="flex gap-2">
                                <span className="font-mono-tabular font-semibold text-accent">
                                  {idx + 1}.
                                </span>
                                <span>{step}</span>
                              </li>
                            ))}
                          </ol>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex min-h-[190px] flex-col items-center justify-center gap-4 px-6 py-6 text-center">
                      {frontRefImg ? (
                        <img
                          src={frontRefImg}
                          alt="Your front reference photo"
                          className="max-h-[210px] rounded-lg border border-surface object-cover shadow-sm"
                        />
                      ) : (
                        <div className="max-w-[34ch]">
                          <p className="font-display text-xl text-primary">Outfit Preview</p>
                          <p className="mt-2 text-sm leading-relaxed text-secondary">
                            Add a front photo in Profile to view it alongside your selected pieces and styling breakdown.
                          </p>
                        </div>
                      )}

                      {selectedItems.length > 0 && (
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          {selectedItems.slice(0, 6).map((item) => (
                            <div
                              key={item.item_id}
                              className="h-14 w-11 overflow-hidden rounded-md border border-surface bg-surface shadow-sm"
                              title={formatItemLabel(item)}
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
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <PrepareGeminiTryOn
                  key={`${selectedIds.join('|')}::${profile.reference_images.front_file_id ?? 'none'}::${situation}::${weather}`}
                  frontRefImg={frontRefImg}
                  selectedItems={selectedItems}
                  images={images}
                  profile={profile}
                  situation={situation}
                  weather={weather}
                  customPrompt={prompt}
                  stylePreview={stylePreview}
                />
              </div>
            </div>
          ) : (
            /* PAGE 3: Saved Outfits List with Up/Down Reorder, Desktop Drag, Edit, Delete, & AI Feedback */
            <div className="flex flex-1 flex-col overflow-hidden p-4 sm:p-5">
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-subtle pb-3">
                <h2 className="text-base font-semibold text-primary">Saved Outfits</h2>
                <button
                  type="button"
                  onClick={openBuildManualModal}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-btn-primary px-3.5 py-1.5 text-xs font-medium text-btn-primary-text transition-colors hover:bg-btn-primary-hover cursor-pointer md:min-h-[34px]"
                >
                  <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Build Outfit</span>
                </button>
              </div>

              <div className="mt-3 flex-1 space-y-3 overflow-y-auto pr-1">
                {savedOutfits.length === 0 ? (
                  <div className="flex min-h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-strong bg-recessed px-6 py-10 text-center">
                    <Bookmark className="h-7 w-7 text-muted" aria-hidden="true" />
                    <p className="mt-2.5 text-sm font-medium text-primary">No saved outfits yet</p>
                    <p className="mt-1 max-w-[36ch] text-xs text-muted">
                      Pick items manually from your closet or save a generated outfit to build your go-to rotation.
                    </p>
                    <button
                      type="button"
                      onClick={openBuildManualModal}
                      className="mt-4 inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-btn-primary px-4 py-2 text-xs font-medium text-btn-primary-text hover:bg-btn-primary-hover cursor-pointer md:min-h-[36px]"
                    >
                      <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                      Build Your First Outfit
                    </button>
                  </div>
                ) : (
                  savedOutfits.map((outfit, index) => {
                    const resolvedItems = outfit.itemIds
                      .map((id) => wardrobeById.get(id))
                      .filter((it): it is WardrobeItem => Boolean(it));
                    const isFirst = index === 0;
                    const isLast = index === savedOutfits.length - 1;
                    const isFeedbackLoading = feedbackLoadingId === outfit.id;
                    const cardError = feedbackErrorById[outfit.id];
                    const isConfirmingDelete = confirmDeleteId === outfit.id;
                    const isDragTarget =
                      dragOverId === outfit.id && dragSourceId && dragSourceId !== outfit.id;

                    return (
                      <article
                        key={outfit.id}
                        draggable={dragArmedId === outfit.id}
                        onDragStart={(e) => {
                          setDragSourceId(outfit.id);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', outfit.id);
                        }}
                        onDragOver={(e) => {
                          if (!dragSourceId || dragSourceId === outfit.id) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          if (dragOverId !== outfit.id) setDragOverId(outfit.id);
                        }}
                        onDragLeave={() => {
                          if (dragOverId === outfit.id) setDragOverId(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const source = dragSourceId || e.dataTransfer.getData('text/plain');
                          if (source && source !== outfit.id) {
                            reorderByIds(source, outfit.id);
                          }
                          setDragArmedId(null);
                          setDragSourceId(null);
                          setDragOverId(null);
                        }}
                        onDragEnd={() => {
                          setDragArmedId(null);
                          setDragSourceId(null);
                          setDragOverId(null);
                        }}
                        className={`rounded-xl border bg-recessed p-3.5 transition-colors sm:p-4 ${
                          isDragTarget
                            ? 'border-accent ring-1 ring-accent'
                            : 'border-subtle hover:border-strong'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 flex-1 items-start gap-2">
                            {/* Desktop-only drag handle */}
                            <button
                              type="button"
                              title="Drag to reorder"
                              aria-label={`Drag to reorder ${outfit.name}`}
                              onPointerDown={(e) => {
                                if (e.pointerType !== 'touch') {
                                  setDragArmedId(outfit.id);
                                }
                              }}
                              onPointerUp={() => setDragArmedId(null)}
                              onPointerCancel={() => setDragArmedId(null)}
                              className="mt-0.5 hidden h-7 w-6 shrink-0 cursor-grab items-center justify-center rounded text-muted hover:bg-surface-hover hover:text-primary active:cursor-grabbing md:inline-flex"
                            >
                              <GripVertical className="h-4 w-4" aria-hidden="true" />
                            </button>

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="truncate text-sm font-semibold text-primary">
                                  {outfit.name}
                                </h3>
                                <span className="font-mono-tabular text-[11px] text-muted">
                                  {resolvedItems.length}{' '}
                                  {resolvedItems.length === 1 ? 'piece' : 'pieces'}
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Mobile-friendly Up / Down Reorder Arrows */}
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              disabled={isFirst}
                              onClick={() => moveSavedOutfit(index, -1)}
                              aria-label={`Move ${outfit.name} up`}
                              className="flex h-10 w-10 items-center justify-center rounded-lg border border-subtle bg-surface text-secondary transition-colors hover:border-strong hover:text-primary disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer md:h-7 md:w-7"
                            >
                              <ArrowUp className="h-4 w-4 md:h-3.5 md:w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isLast}
                              onClick={() => moveSavedOutfit(index, 1)}
                              aria-label={`Move ${outfit.name} down`}
                              className="flex h-10 w-10 items-center justify-center rounded-lg border border-subtle bg-surface text-secondary transition-colors hover:border-strong hover:text-primary disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer md:h-7 md:w-7"
                            >
                              <ArrowDown className="h-4 w-4 md:h-3.5 md:w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Item Thumbnails Strip */}
                        {resolvedItems.length > 0 ? (
                          <div className="mt-3 flex flex-wrap gap-2">
                            {resolvedItems.map((item) => (
                              <div
                                key={item.item_id}
                                title={formatItemLabel(item)}
                                className="flex w-16 flex-col overflow-hidden rounded-lg border border-subtle bg-surface"
                              >
                                <GarmentThumbnail
                                  src={
                                    item.image_file_id ? images[item.image_file_id] ?? null : null
                                  }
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
                                <span className="truncate px-1 py-0.5 text-[10px] font-medium text-primary">
                                  {formatItemLabel(item)}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="mt-2.5 text-xs text-muted">
                            No matching closet items currently present. Edit to update pieces.
                          </p>
                        )}

                        {cardError && (
                          <p className="mt-2.5 rounded-lg bg-danger-bg px-3 py-2 text-xs text-danger-text">
                            {cardError}
                          </p>
                        )}

                        {outfit.aiFeedback && (
                          <div className="mt-3 rounded-lg border border-accent/30 bg-accent-soft px-3 py-2">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-accent">
                                <Sparkles className="h-3 w-3" aria-hidden="true" />
                                <span>AI Feedback</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => onClearSavedOutfitFeedback(outfit.id)}
                                aria-label={`Clear AI feedback for ${outfit.name}`}
                                className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[11px] font-medium text-muted hover:text-primary cursor-pointer"
                              >
                                <X className="h-3 w-3" aria-hidden="true" />
                                <span>Clear</span>
                              </button>
                            </div>
                            <p className="mt-1 text-xs leading-relaxed text-primary">
                              {outfit.aiFeedback}
                            </p>
                          </div>
                        )}

                        {/* Card Actions */}
                        {isConfirmingDelete ? (
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-danger-border bg-danger-bg px-3 py-2">
                            <span className="text-xs font-medium text-danger-text">
                              Delete &ldquo;{outfit.name}&rdquo;?
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteSavedOutfit(outfit.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="min-h-[36px] rounded-md bg-danger px-3 py-1 text-xs font-medium text-white hover:bg-danger-hover cursor-pointer md:min-h-[30px]"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[36px] rounded-md border border-strong bg-surface px-3 py-1 text-xs font-medium text-primary hover:bg-surface-hover cursor-pointer md:min-h-[30px]"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-subtle pt-2.5">
                            <button
                              type="button"
                              onClick={() => {
                                onLoadSavedOutfit(outfit);
                                setPage(0);
                              }}
                              disabled={resolvedItems.length === 0}
                              className="inline-flex min-h-[38px] items-center rounded-lg bg-btn-primary px-3 py-1 text-xs font-medium text-btn-primary-text transition-colors hover:bg-btn-primary-hover disabled:cursor-not-allowed disabled:bg-disabled cursor-pointer md:min-h-[30px]"
                            >
                              Load
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditSavedModal(outfit)}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-strong bg-surface px-2.5 py-1 text-xs font-medium text-primary transition-colors hover:border-primary cursor-pointer md:min-h-[30px]"
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void triggerSavedFeedback(outfit.id)}
                              disabled={isFeedbackLoading || resolvedItems.length === 0}
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-accent/40 bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent transition-colors hover:border-accent disabled:cursor-not-allowed disabled:opacity-55 cursor-pointer md:min-h-[30px]"
                            >
                              {isFeedbackLoading ? (
                                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                              ) : (
                                <MessageSquareText className="h-3 w-3" aria-hidden="true" />
                              )}
                              <span>
                                {isFeedbackLoading
                                  ? 'Reviewing...'
                                  : outfit.aiFeedback
                                    ? 'Refresh AI feedback'
                                    : 'Ask AI for feedback'}
                              </span>
                            </button>
                            {outfit.aiFeedback && !isFeedbackLoading && (
                              <button
                                type="button"
                                onClick={() => onClearSavedOutfitFeedback(outfit.id)}
                                className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-subtle bg-surface px-2.5 py-1 text-xs font-medium text-secondary transition-colors hover:border-strong hover:text-primary cursor-pointer md:min-h-[30px]"
                              >
                                <X className="h-3 w-3" aria-hidden="true" />
                                <span>Clear feedback</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(outfit.id)}
                              aria-label={`Delete ${outfit.name}`}
                              className="ml-auto inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-subtle bg-surface px-2.5 py-1 text-xs font-medium text-danger-text transition-colors hover:border-danger-border hover:bg-danger-bg cursor-pointer md:min-h-[30px]"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                              <span className="hidden sm:inline">Delete</span>
                            </button>
                          </div>
                        )}
                      </article>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </section>

        {/* Right Column: Prompt + Category Rules (equal height!) */}
        <aside className="flex flex-col gap-5 lg:col-span-5 lg:min-h-0">
          <OutfitPromptForm
            initialPrompt={prompt}
            generatingOutfit={generatingOutfit}
            onDraftChange={handleDraftPromptChange}
            onSubmitPrompt={handleSubmitPrompt}
            onCancelGenerate={onCancelGenerate}
            demoMode={demoMode}
          />

          {/* 8-Category 3-State Constraint Matrix */}
          <div className="flex flex-1 flex-col overflow-hidden rounded-xl border border-subtle bg-surface p-5">
            <div className="flex shrink-0 items-center justify-between">
              <h2 className="text-sm font-semibold text-primary">Category Rules</h2>
              <button
                type="button"
                onClick={() => onConstraintsChange({ ...ALL_OPTIONAL_CONSTRAINTS })}
                className="inline-flex min-h-[44px] items-center text-xs font-medium text-accent hover:underline cursor-pointer md:min-h-0"
              >
                Reset
              </button>
            </div>

            <div className="mt-2.5 flex-1 overflow-y-auto divide-y divide-subtle">
              {CATEGORIES.map((cat) => {
                const count = categoryCounts[cat] ?? 0;
                const current = constraints[cat];
                return (
                  <div
                    key={cat}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                  >
                    <div className="min-w-0">
                      <span className="text-sm font-medium text-primary">
                        {CATEGORY_LABELS[cat]}
                      </span>
                      <span className="ml-1.5 text-xs font-mono-tabular text-muted">
                        ({count})
                      </span>
                    </div>

                    <div
                      role="group"
                      aria-label={`${CATEGORY_LABELS[cat]} rule`}
                      className="grid w-full grid-cols-3 rounded-lg bg-surface-hover p-0.5 sm:inline-flex sm:w-auto"
                    >
                      {(
                        [
                          ['required', 'Required'],
                          ['optional', 'Optional'],
                          ['disabled', 'Disabled'],
                        ] as const
                      ).map(([state, label]) => {
                        const active = current === state;
                        const activeClass =
                          state === 'required'
                            ? 'bg-accent text-accent-text'
                            : state === 'disabled'
                              ? 'bg-btn-primary text-btn-primary-text'
                              : 'bg-surface text-primary shadow-sm';
                        return (
                          <button
                            key={state}
                            type="button"
                            onClick={() => setConstraint(cat, state)}
                            className={`min-h-[44px] rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer md:min-h-[28px] ${
                              active ? activeClass : 'text-secondary hover:text-primary'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </aside>
      </div>

      <ManualOutfitModal
        open={manualModalState.open}
        mode={manualModalState.mode}
        initialOutfit={manualModalState.outfit}
        initialItemIds={manualModalState.initialItemIds}
        initialName={manualModalState.initialName}
        wardrobeItems={wardrobe.items}
        images={images}
        imageVersions={imageVersions}
        imageCacheBustVersion={imageCacheBustVersion}
        existingOutfits={savedOutfits}
        onClose={closeManualModal}
        onSave={handleSaveManualModal}
        onDelete={handleDeleteFromModal}
      />
    </div>
  );
});
