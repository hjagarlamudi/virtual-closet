import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  Send,
  Shuffle,
  Sparkles,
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
  type StylingPreview,
  type WardrobeData,
  type WardrobeItem,
  type WeatherOption,
} from '../types/closet';
import { GarmentThumbnail } from './GarmentThumbnail';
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
  constraints: Record<Category, ConstraintState>;
  onConstraintsChange: (next: Record<Category, ConstraintState>) => void;
  selectedIds: number[];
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
    activeSituation: SituationOption
  ) => void;
  onCancelGenerate: () => void;
  onRandomOutfit: () => void;
  onClearOutfit: () => void;
  onGenerateTryOn: () => void;
  demoMode?: boolean;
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
        onSubmitPrompt(draftRef.current);
      }}
      className="shrink-0 rounded-xl border border-[#E5E1D8] bg-white p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="outfit-prompt" className="block text-sm font-semibold text-[#222222]">
          Describe the outfit or occasion
        </label>
        {demoMode && (
          <span className="text-[11px] font-medium text-[#78736A]">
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
        className="mt-2.5 w-full resize-none rounded-lg border border-[#E5E1D8] bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#222222] placeholder:text-[#8F897F] outline-none transition-colors focus:border-[#1E4E79] focus:bg-white"
      />
      <div className="mt-3 flex items-center gap-2">
        <button
          type="submit"
          disabled={generatingOutfit}
          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-[#222222] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#3A3A3A] disabled:opacity-60 cursor-pointer md:min-h-[42px]"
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
            className="min-h-[44px] rounded-lg border border-[#B42318]/40 bg-white px-4 py-2 text-sm font-medium text-[#B42318] hover:bg-[#FEF3F2] cursor-pointer md:min-h-[42px]"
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
  constraints,
  onConstraintsChange,
  selectedIds,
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
  demoMode = false,
}: OutfitBuilderTabProps) {
  // 2-page left column: 0 = Presets + Selected Wardrobe, 1 = Tall Try-On Preview
  const [page, setPage] = useState<0 | 1>(0);
  const draftPromptRef = useRef(prompt);
  const onPromptChangeRef = useRef(onPromptChange);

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
    (nextPage: 0 | 1) => {
      if (nextPage === 1 && draftPromptRef.current !== prompt) {
        onPromptChange(draftPromptRef.current);
      }
      setPage(nextPage);
    },
    [onPromptChange, prompt]
  );

  const handleSubmitPrompt = useCallback(
    (val: string) => {
      draftPromptRef.current = val;
      if (val !== prompt) onPromptChange(val);
      setPage(0);
      onRunGenerate(val, constraints, weather, situation);
    },
    [prompt, onPromptChange, onRunGenerate, constraints, weather, situation]
  );

  const categoryCounts = useMemo(() => {
    const counts = {} as Record<Category, number>;
    for (const cat of CATEGORIES) counts[cat] = 0;
    for (const item of wardrobe.items) {
      counts[item.category] = (counts[item.category] ?? 0) + 1;
    }
    return counts;
  }, [wardrobe.items]);

  const selectedItems = useMemo(() => {
    const byId = new Map(wardrobe.items.map((it) => [it.item_id, it]));
    return selectedIds
      .map((id) => byId.get(id))
      .filter((it): it is WardrobeItem => Boolean(it))
      .sort((a, b) => LAYER_ORDER.indexOf(a.category) - LAYER_ORDER.indexOf(b.category));
  }, [selectedIds, wardrobe.items]);

  const setConstraint = (cat: Category, state: ConstraintState) => {
    onConstraintsChange({ ...constraints, [cat]: state });
  };

  const togglePage = () => flushPromptIfNeeded(page === 0 ? 1 : 0);
  const frontRefImg = profile.reference_images.front_file_id
    ? images[profile.reference_images.front_file_id] ?? null
    : null;

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col px-4 py-5 sm:px-6 lg:h-[calc(100vh-64px)] lg:overflow-hidden lg:px-8 lg:py-6">
      <div className="grid flex-1 grid-cols-1 gap-6 lg:min-h-0 lg:grid-cols-12 lg:items-stretch">
        {/* Left Column: 2-Page Deck with Left / Right Arrows */}
        <section className="flex min-h-[540px] flex-col overflow-hidden rounded-xl border border-[#E5E1D8] bg-white lg:col-span-7 lg:min-h-0">
          {/* Centered Tab Bar with Left / Right Arrows and Vertical Pipe */}
          <div className="flex shrink-0 items-center justify-between gap-1.5 border-b border-[#E5E1D8] bg-[#FAF9F6] px-2.5 py-2 sm:gap-3 sm:px-4 sm:py-2.5">
            <button
              type="button"
              onClick={togglePage}
              aria-label="Previous view"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#D5CFC2] bg-white text-[#222222] transition-colors hover:border-[#222222] cursor-pointer md:h-8 md:w-8"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <div
              role="tablist"
              aria-label="Outfit builder view"
              className="flex min-w-0 items-center gap-1 sm:gap-2"
            >
              <button
                type="button"
                role="tab"
                aria-selected={page === 0}
                onClick={() => flushPromptIfNeeded(0)}
                className={`min-h-[38px] whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors sm:px-3.5 sm:text-sm md:min-h-0 cursor-pointer ${
                  page === 0
                    ? 'bg-[#E5DFD3] text-[#222222]'
                    : 'text-[#5F5B53] hover:bg-[#EFEBE2] hover:text-[#222222]'
                }`}
              >
                <span className="sm:hidden">Outfit</span>
                <span className="hidden sm:inline">Make an Outfit</span>
              </button>
              <span aria-hidden="true" className="h-4 w-px shrink-0 bg-[#D5CFC2]" />
              <button
                type="button"
                role="tab"
                aria-selected={page === 1}
                onClick={() => flushPromptIfNeeded(1)}
                className={`min-h-[38px] whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors sm:px-3.5 sm:text-sm md:min-h-0 cursor-pointer ${
                  page === 1
                    ? 'bg-[#E5DFD3] text-[#222222]'
                    : 'text-[#5F5B53] hover:bg-[#EFEBE2] hover:text-[#222222]'
                }`}
              >
                <span className="sm:hidden">Preview</span>
                <span className="hidden sm:inline">Styling Preview</span>
              </button>
            </div>

            <button
              type="button"
              onClick={togglePage}
              aria-label="Next view"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#D5CFC2] bg-white text-[#222222] transition-colors hover:border-[#222222] cursor-pointer md:h-8 md:w-8"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {page === 0 ? (
            /* PAGE 1: Presets + Generate + Random at TOP, Selected Wardrobe BELOW */
            <div className="flex flex-1 flex-col overflow-hidden p-3.5 sm:p-5">
              {/* Presets Row */}
              <div className="flex shrink-0 flex-wrap items-center gap-1.5 pb-3 border-b border-[#EFEBE3] sm:gap-2 sm:pb-4">
                <div
                  role="group"
                  aria-label="Situation preset"
                  className="grid w-full grid-cols-4 rounded-lg bg-[#ECE7DD] p-0.5 sm:inline-flex sm:min-h-[36px] sm:w-auto sm:items-center sm:shrink-0"
                >
                  {SITUATION_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onSituationChange(opt.id)}
                      className={`min-h-[32px] rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer sm:px-2.5 md:min-h-[30px] ${
                        situation === opt.id
                          ? 'bg-white text-[#222222] shadow-sm'
                          : 'text-[#5F5B53] hover:text-[#222222]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div
                  role="group"
                  aria-label="Weather condition"
                  className="grid w-full grid-cols-4 rounded-lg bg-[#ECE7DD] p-0.5 sm:inline-flex sm:min-h-[36px] sm:w-auto sm:items-center sm:shrink-0"
                >
                  {WEATHER_OPTIONS.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => onWeatherChange(w.id)}
                      className={`min-h-[32px] rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer sm:px-2.5 md:min-h-[30px] ${
                        weather === w.id
                          ? 'bg-white text-[#222222] shadow-sm'
                          : 'text-[#5F5B53] hover:text-[#222222]'
                      }`}
                    >
                      {w.label}
                    </button>
                  ))}
                </div>

                <div className="flex w-full items-center gap-2 sm:w-auto sm:flex-1">
                  {generatingOutfit ? (
                    <button
                      type="button"
                      onClick={onCancelGenerate}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-lg border border-[#B42318]/40 bg-white px-3 text-xs font-medium text-[#B42318] hover:bg-[#FEF3F2] whitespace-nowrap sm:flex-none sm:shrink-0 md:min-h-[36px] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      Cancel
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSubmitPrompt(draftPromptRef.current)}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-[#222222] px-3.5 text-xs font-medium text-white hover:bg-[#3A3A3A] whitespace-nowrap sm:flex-none sm:shrink-0 md:min-h-[36px] cursor-pointer"
                    >
                      Generate
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onRandomOutfit}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#D5CFC2] bg-white px-3 text-xs font-medium text-[#222222] hover:border-[#222222] hover:bg-[#FAF9F6] whitespace-nowrap sm:ml-auto sm:flex-none sm:shrink-0 md:min-h-[36px] cursor-pointer"
                  >
                    <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                    Random
                  </button>
                </div>
              </div>

              {errorMsg && (
                <p className="mt-3 shrink-0 rounded-lg bg-[#FEF3F2] px-3 py-2 text-xs text-[#B42318]">
                  {errorMsg}
                </p>
              )}

              {/* Selected Items Header */}
              <div className="mt-4 flex shrink-0 items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-[#222222]">
                    {generatedMeta?.title || 'Selected Items'}
                  </h2>
                  {generatedMeta?.rationale && (
                    <p className="mt-0.5 text-xs leading-relaxed text-[#5F5B53]">
                      {generatedMeta.rationale}
                    </p>
                  )}
                </div>
                {selectedItems.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearOutfit}
                    className="inline-flex min-h-[44px] items-center px-1 text-xs font-medium text-[#78736A] hover:text-[#222222] whitespace-nowrap cursor-pointer md:min-h-0"
                  >
                    Clear
                  </button>
                )}
              </div>

              {/* Scrollable Selected Wardrobe Grid */}
              <div className="mt-3 flex-1 overflow-y-auto pr-1">
                {selectedItems.length === 0 ? (
                  <div className="flex h-full min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed border-[#D5CFC2] bg-[#FAF9F6] px-6 py-10 text-center">
                    <p className="text-sm font-medium text-[#222222]">
                      {wardrobe.items.length === 0
                        ? 'Your closet is empty'
                        : generatingOutfit
                          ? 'Picking matching pieces from your closet...'
                          : 'No outfit selected yet'}
                    </p>
                    <p className="mt-1 max-w-[34ch] text-xs text-[#78736A]">
                      {wardrobe.items.length === 0
                        ? 'Add a few pieces in Closet first to build outfits and styling previews.'
                        : 'Choose a situation and weather above and click Generate, or press Random.'}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {selectedItems.map((item) => (
                      <div
                        key={item.item_id}
                        className="group relative flex flex-col overflow-hidden rounded-lg border border-[#EFEBE3] bg-[#FAF9F6]"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            onSelectedIdsChange(selectedIds.filter((id) => id !== item.item_id))
                          }
                          aria-label={`Remove ${formatItemLabel(item)}`}
                          className="absolute top-1 right-1 z-10 flex h-10 w-10 items-center justify-center rounded-md bg-white/90 text-[#5F5B53] opacity-90 shadow-sm transition-colors hover:bg-white hover:text-[#B42318] cursor-pointer md:top-1.5 md:right-1.5 md:h-7 md:w-7"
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
                          <span className="line-clamp-2 text-xs font-medium leading-snug text-[#222222]">
                            {formatItemLabel(item)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {generatedMeta?.missing_note && (
                  <p className="mt-3 text-xs text-[#78736A]">Note: {generatedMeta.missing_note}</p>
                )}
              </div>
            </div>
          ) : (
            /* PAGE 2: Styling Preview + Tall Portrait Board */
            <div className="flex flex-1 flex-col overflow-hidden p-5">
              <div className="flex shrink-0 flex-col gap-1.5">
                <button
                  type="button"
                  onClick={onGenerateTryOn}
                  disabled={selectedItems.length === 0 || generatingTryOn}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#1E4E79] px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-[#173E61] disabled:cursor-not-allowed disabled:bg-[#C8C3B8] cursor-pointer"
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
                  <p className="text-center text-[11px] text-[#78736A]">
                    Live Gemini calls not available in Demo Mode · shows a sample preview
                  </p>
                )}
              </div>

              {errorMsg && (
                <p className="mt-2.5 shrink-0 rounded-lg bg-[#FEF3F2] px-3 py-2 text-xs text-[#B42318]">
                  {errorMsg}
                </p>
              )}

              {/* Scrollable Page 2 Body: Styling Preview + Prepare for Gemini Try-On */}
              <div className="mt-3 flex-1 overflow-y-auto pr-0.5">
                <div className="flex flex-col rounded-xl border border-[#E5E1D8] bg-[#F3F0EA] p-4">
                  {generatingTryOn ? (
                    <div className="flex min-h-[220px] flex-col items-center justify-center gap-2.5 px-6 text-center">
                      <Loader2 className="h-6 w-6 animate-spin text-[#1E4E79]" aria-hidden="true" />
                      <p className="text-sm font-medium text-[#222222]">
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
                              className="aspect-[3/4] w-full rounded-lg border border-white object-cover shadow-sm"
                            />
                          </div>
                        )}
                        <div
                          className={`flex flex-col gap-2.5 ${frontRefImg ? 'sm:col-span-7' : 'sm:col-span-12'}`}
                        >
                          <h3 className="font-display text-lg font-semibold leading-snug text-[#222222]">
                            {stylePreview.headline}
                          </h3>
                          <div className="flex flex-wrap gap-2">
                            {selectedItems.slice(0, 6).map((item) => (
                              <div
                                key={item.item_id}
                                className="h-16 w-12 overflow-hidden rounded-md border border-white bg-white shadow-sm"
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
                          <div className="rounded-lg border border-[#E5E1D8] bg-white p-3">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#78736A]">
                              Proportion &amp; Fit
                            </p>
                            <p className="mt-1 text-xs leading-relaxed text-[#222222]">
                              {stylePreview.proportion_note}
                            </p>
                          </div>
                          <div className="rounded-lg border border-[#E5E1D8] bg-white p-3">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#78736A]">
                              Color Harmony
                            </p>
                            <p className="mt-1 text-xs leading-relaxed text-[#222222]">
                              {stylePreview.color_harmony}
                            </p>
                          </div>
                        </div>
                      </div>

                      {stylePreview.layering_steps.length > 0 && (
                        <div className="rounded-lg border border-[#E5E1D8] bg-white p-3.5">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#78736A]">
                            Layering Order
                          </p>
                          <ol className="mt-2 space-y-1.5 text-xs leading-relaxed text-[#222222]">
                            {stylePreview.layering_steps.map((step, idx) => (
                              <li key={idx} className="flex gap-2">
                                <span className="font-mono-tabular font-semibold text-[#1E4E79]">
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
                          className="max-h-[210px] rounded-lg border border-white object-cover shadow-sm"
                        />
                      ) : (
                        <div className="max-w-[34ch]">
                          <p className="font-display text-xl text-[#222222]">Outfit Preview</p>
                          <p className="mt-2 text-sm leading-relaxed text-[#5F5B53]">
                            Add a front photo in Profile to view it alongside your selected pieces and styling breakdown.
                          </p>
                        </div>
                      )}

                      {selectedItems.length > 0 && (
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          {selectedItems.slice(0, 6).map((item) => (
                            <div
                              key={item.item_id}
                              className="h-14 w-11 overflow-hidden rounded-md border border-white bg-white shadow-sm"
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
          <div className="flex flex-1 flex-col overflow-hidden rounded-xl border border-[#E5E1D8] bg-white p-5">
            <div className="flex shrink-0 items-center justify-between">
              <h2 className="text-sm font-semibold text-[#222222]">Category Rules</h2>
              <button
                type="button"
                onClick={() => onConstraintsChange({ ...ALL_OPTIONAL_CONSTRAINTS })}
                className="inline-flex min-h-[44px] items-center text-xs font-medium text-[#1E4E79] hover:underline cursor-pointer md:min-h-0"
              >
                Reset
              </button>
            </div>

            <div className="mt-2.5 flex-1 overflow-y-auto divide-y divide-[#EFEBE3]">
              {CATEGORIES.map((cat) => {
                const count = categoryCounts[cat] ?? 0;
                const current = constraints[cat];
                return (
                  <div
                    key={cat}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                  >
                    <div className="min-w-0">
                      <span className="text-sm font-medium text-[#222222]">
                        {CATEGORY_LABELS[cat]}
                      </span>
                      <span className="ml-1.5 text-xs font-mono-tabular text-[#78736A]">
                        ({count})
                      </span>
                    </div>

                    <div
                      role="group"
                      aria-label={`${CATEGORY_LABELS[cat]} rule`}
                      className="grid w-full grid-cols-3 rounded-lg bg-[#F1EDE5] p-0.5 sm:inline-flex sm:w-auto"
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
                            ? 'bg-[#1E4E79] text-white'
                            : state === 'disabled'
                              ? 'bg-[#222222] text-white'
                              : 'bg-white text-[#222222] shadow-sm';
                        return (
                          <button
                            key={state}
                            type="button"
                            onClick={() => setConstraint(cat, state)}
                            className={`min-h-[44px] rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer md:min-h-[28px] ${
                              active ? activeClass : 'text-[#5F5B53] hover:text-[#222222]'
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
    </div>
  );
});
