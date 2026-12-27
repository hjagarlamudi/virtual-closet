import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Camera,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ImagePlus,
  Loader2,
  RefreshCw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { isLikelyImageFile, processCapturedPhoto } from '../lib/imagePipeline';
import {
  CATEGORIES,
  CATEGORY_LABELS,
  COLOR_SWATCHES,
  formatCategoryPath,
  type BuyCheckVerdict,
  type Category,
  type DiscoveryMessage,
  type DiscoveryRecommendation,
  type ProfileData,
  type WardrobeSummary,
  type WishlistItem,
} from '../types/closet';
import { GarmentThumbnail } from './GarmentThumbnail';

export interface DiscoverImageAttachment {
  base64: string;
  mimeType: 'image/webp' | 'image/jpeg';
  dataUrl: string;
}

const VERDICT_STYLES: Record<BuyCheckVerdict['verdict'], { badge: string; border: string }> = {
  Buy: {
    badge: 'bg-[#ECFDF3] text-[#067647] border-[#ABEFC6]',
    border: 'border-[#ABEFC6]',
  },
  Maybe: {
    badge: 'bg-[#FFFAEB] text-[#B54708] border-[#FEDF89]',
    border: 'border-[#FEDF89]',
  },
  Skip: {
    badge: 'bg-[#FEF3F2] text-[#B42318] border-[#FECDCA]',
    border: 'border-[#FECDCA]',
  },
};

export interface DiscoverTabProps {
  profile: ProfileData;
  wardrobeRecs: DiscoveryRecommendation[];
  wardrobeSummary: WardrobeSummary | null;
  promptRecs: DiscoveryRecommendation[];
  recCount: number;
  onRecCountChange: (n: number) => void;
  minPrice: string;
  maxPrice: string;
  onMinPriceChange: (v: string) => void;
  onMaxPriceChange: (v: string) => void;
  categoryFilter: 'all' | Category;
  onCategoryFilterChange: (c: 'all' | Category) => void;
  hideInWishlist: boolean;
  onHideInWishlistChange: (v: boolean) => void;
  refreshingWardrobe: boolean;
  onRefreshWardrobe: () => void;
  onClearWardrobeRecs: () => void;
  onClearPromptRecs: () => void;
  onDismissPromptRec: (id: string) => void;
  messages: DiscoveryMessage[];
  onClearChat: () => void;
  query: string;
  onQueryChange: (val: string) => void;
  loading: boolean;
  errorMsg: string | null;
  onSendQuery: (trimmed: string, attachment?: DiscoverImageAttachment | null) => void;
  onSaveProfile: (next: ProfileData) => void;
  demoMode?: boolean;
}

interface DiscoverPromptFormProps {
  initialQuery: string;
  messagesCount: number;
  chatOpen: boolean;
  loading: boolean;
  onToggleChat: () => void;
  onClearChat: () => void;
  onQuerySync: (val: string) => void;
  onSubmitQuery: (trimmed: string, attachment?: DiscoverImageAttachment | null) => void;
}

const DiscoverPromptForm = memo(function DiscoverPromptForm({
  initialQuery,
  messagesCount,
  chatOpen,
  loading,
  onToggleChat,
  onClearChat,
  onQuerySync,
  onSubmitQuery,
}: DiscoverPromptFormProps) {
  const [draftQuery, setDraftQuery] = useState(initialQuery);
  const [attachment, setAttachment] = useState<DiscoverImageAttachment | null>(null);
  const [attaching, setAttaching] = useState(false);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [photoMenuOpen, setPhotoMenuOpen] = useState(false);
  const draftRef = useRef(initialQuery);
  const syncRef = useRef(onQuerySync);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const photoMenuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    syncRef.current = onQuerySync;
  }, [onQuerySync]);

  useEffect(() => {
    if (!photoMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        photoMenuContainerRef.current &&
        !photoMenuContainerRef.current.contains(event.target as Node)
      ) {
        setPhotoMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPhotoMenuOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [photoMenuOpen]);

  useEffect(() => {
    if (initialQuery !== draftRef.current) {
      draftRef.current = initialQuery;
      setDraftQuery(initialQuery);
    }
  }, [initialQuery]);

  useEffect(() => {
    return () => {
      syncRef.current(draftRef.current);
    };
  }, []);

  const attachFile = useCallback(async (file: File) => {
    if (!isLikelyImageFile(file)) {
      setAttachError('Please attach an image file.');
      return;
    }
    setAttaching(true);
    setAttachError(null);
    try {
      const processed = await processCapturedPhoto(file);
      setAttachment({
        base64: processed.extractionBase64,
        mimeType: processed.extractionMimeType,
        dataUrl: processed.compressedDataUrl,
      });
    } catch (err) {
      setAttachError(err instanceof Error ? err.message : 'Could not load that image.');
    } finally {
      setAttaching(false);
    }
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      void attachFile(file);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          void attachFile(file);
          return;
        }
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftQuery.trim();
    if (!trimmed && !attachment) return;
    const currentAttachment = attachment;
    draftRef.current = '';
    setDraftQuery('');
    setAttachment(null);
    setAttachError(null);
    onSubmitQuery(trimmed, currentAttachment);
  };

  return (
    <form onSubmit={handleSubmit} className="p-2">
      {(attachment || attachError) && (
        <div className="mb-1.5 flex items-center gap-2 px-1">
          {attachment && (
            <div className="inline-flex items-center gap-2 rounded-lg border border-[#E5E1D8] bg-[#FAF9F6] p-1 pr-2">
              <img
                src={attachment.dataUrl}
                alt="Attached item to check"
                className="h-9 w-9 rounded-md object-cover"
              />
              <span className="text-xs font-medium text-[#4E4A43]">Photo attached</span>
              <button
                type="button"
                onClick={() => {
                  setAttachment(null);
                  setAttachError(null);
                }}
                aria-label="Remove attached photo"
                className="flex h-6 w-6 items-center justify-center rounded-md text-[#78736A] hover:bg-[#EAE5DC] hover:text-[#222222] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {attachError && <p className="text-xs text-[#B42318]">{attachError}</p>}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5 sm:flex-nowrap sm:gap-2">
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFileChange}
          className="hidden"
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
        />
        <div ref={photoMenuContainerRef} className="relative shrink-0">
          <button
            type="button"
            disabled={loading || attaching}
            onClick={() => setPhotoMenuOpen((open) => !open)}
            title="Take a photo or upload from gallery"
            aria-label="Take a photo or upload from gallery"
            aria-expanded={photoMenuOpen}
            aria-haspopup="menu"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[#E5E1D8] bg-[#FAF9F6] text-[#5F5B53] transition-colors hover:border-[#222222] hover:text-[#222222] disabled:opacity-50 cursor-pointer md:min-h-[36px] md:min-w-[36px]"
          >
            {attaching ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Camera className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          {photoMenuOpen && (
            <div
              role="menu"
              aria-label="Photo upload options"
              className="absolute bottom-full left-0 z-30 mb-2 w-48 overflow-hidden rounded-xl border border-[#E5E1D8] bg-white p-1.5 shadow-lg"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setPhotoMenuOpen(false);
                  cameraInputRef.current?.click();
                }}
                className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#222222] transition-colors hover:bg-[#F7F5F0] cursor-pointer md:min-h-[36px]"
              >
                <Camera className="h-4 w-4 shrink-0 text-[#5F5B53]" aria-hidden="true" />
                Take Photo
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setPhotoMenuOpen(false);
                  galleryInputRef.current?.click();
                }}
                className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#222222] transition-colors hover:bg-[#F7F5F0] cursor-pointer md:min-h-[36px]"
              >
                <ImagePlus className="h-4 w-4 shrink-0 text-[#5F5B53]" aria-hidden="true" />
                Upload from Gallery
              </button>
            </div>
          )}
        </div>

        <input
          type="text"
          value={draftQuery}
          onChange={(e) => {
            const val = e.target.value;
            draftRef.current = val;
            setDraftQuery(val);
          }}
          onPaste={handlePaste}
          placeholder={
            attachment
              ? 'Optional note: "worth $40?" or "find cheaper alternatives"'
              : 'Ask for ideas, or snap/paste a photo to check before buying'
          }
          className="min-h-[44px] min-w-[140px] flex-1 rounded-lg bg-transparent px-2 text-sm text-[#222222] placeholder:text-[#8F897F] outline-none md:min-h-[38px]"
        />
        {messagesCount > 0 && (
          <div className="order-3 flex w-full items-center justify-end gap-2 border-t border-[#EFEBE3] pt-1.5 sm:order-none sm:w-auto sm:border-t-0 sm:pt-0">
            <button
              type="button"
              onClick={onClearChat}
              className="inline-flex min-h-[44px] shrink-0 items-center px-2 text-xs font-medium text-[#1E4E79] hover:underline whitespace-nowrap cursor-pointer md:min-h-0"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={onToggleChat}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-medium text-[#5F5B53] hover:bg-[#F1EDE5] hover:text-[#222222] cursor-pointer md:min-h-[36px]"
              aria-expanded={chatOpen}
            >
              {chatOpen ? (
                <>
                  Hide
                  <ChevronUp className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  Chat ({messagesCount})
                  <ChevronDown className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>
        )}
        <button
          type="submit"
          disabled={loading || attaching || (!draftQuery.trim() && !attachment)}
          className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg bg-[#222222] px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#3A3A3A] disabled:bg-[#C8C3B8] whitespace-nowrap cursor-pointer md:min-h-[38px]"
        >
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {attachment ? 'Check' : 'Ask'}
        </button>
      </div>
    </form>
  );
});

interface RecommendationCardProps {
  rec: DiscoveryRecommendation;
  source: 'wardrobe' | 'prompt';
  saved: boolean;
  onToggleWishlist: (rec: DiscoveryRecommendation) => void;
  onDismiss: (rec: DiscoveryRecommendation, source: 'wardrobe' | 'prompt') => void;
}

const RecommendationCard = memo(function RecommendationCard({
  rec,
  source,
  saved,
  onToggleWishlist,
  onDismiss,
}: RecommendationCardProps) {
  const [expanded, setExpanded] = useState(false);
  const googleShopUrl = `https://www.google.com/search?tbm=shop&q=${encodeURIComponent(rec.search_query)}`;
  const amazonUrl = `https://www.amazon.com/s?k=${encodeURIComponent(rec.search_query)}`;

  return (
    <article className="flex flex-col rounded-xl border border-[#E5E1D8] bg-white p-3 md:p-4">
      <div className="flex items-start gap-3 md:gap-3.5">
        <div
          onClick={() => setExpanded((e) => !e)}
          className={`shrink-0 overflow-hidden rounded-lg border border-[#EAE5DC] transition-all md:h-24 md:w-20 md:cursor-auto cursor-pointer ${
            expanded ? 'h-20 w-16' : 'h-14 w-11'
          }`}
        >
          <GarmentThumbnail
            src={null}
            alt={rec.label}
            category={rec.category}
            subType={rec.sub_type}
            colorFamily={rec.color_family}
            className="h-full w-full"
            compact
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-1 md:gap-2">
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              className="min-w-0 flex-1 text-left cursor-pointer md:pointer-events-none"
            >
              <p className="flex flex-wrap items-center gap-1.5 text-xs text-[#5F5B53]">
                <span
                  className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-black/10"
                  style={{ backgroundColor: COLOR_SWATCHES[rec.color_family] }}
                  aria-hidden="true"
                />
                <span className="truncate">{formatCategoryPath(rec.category, rec.sub_type)}</span>
                {rec.est_budget && (
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{rec.est_budget}</span>
                  </span>
                )}
              </p>
              <h3
                className={`mt-0.5 font-display text-base font-medium leading-snug text-[#222222] md:mt-1 md:text-lg ${
                  expanded ? '' : 'line-clamp-1 md:line-clamp-none'
                }`}
              >
                {rec.label}
              </h3>
            </button>

            <div className="flex shrink-0 items-center">
              <button
                type="button"
                onClick={() => setExpanded((e) => !e)}
                aria-expanded={expanded}
                aria-label={expanded ? `Collapse details for ${rec.label}` : `Expand details for ${rec.label}`}
                className="flex h-11 w-10 items-center justify-center rounded-lg text-[#5F5B53] transition-colors hover:bg-[#F1EDE5] hover:text-[#222222] cursor-pointer md:hidden"
              >
                {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => onDismiss(rec, source)}
                title="Dismiss recommendation"
                aria-label={`Dismiss ${rec.label}`}
                className="flex h-11 w-10 items-center justify-center rounded-lg text-[#78736A] transition-colors hover:bg-[#F1EDE5] hover:text-[#222222] cursor-pointer md:h-8 md:w-8"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <p className={`mt-1.5 text-sm leading-relaxed text-[#4E4A43] ${expanded ? 'block' : 'hidden md:block'}`}>
            {rec.gap_reason}
          </p>
        </div>
      </div>

      <div className={expanded ? 'block' : 'hidden md:block'}>
        <dl className="mt-3.5 grid grid-cols-2 gap-3 border-t border-[#EFEBE3] pt-3 text-xs">
          <div>
            <dt className="text-[#78736A]">Recommended Size</dt>
            <dd className="mt-0.5 font-medium font-mono-tabular text-[#222222]">
              {rec.recommended_size}
            </dd>
          </div>
          <div>
            <dt className="text-[#78736A]">Target Material</dt>
            <dd className="mt-0.5 font-medium text-[#222222]">{rec.recommended_material}</dd>
          </div>
        </dl>

        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleWishlist(rec)}
            title={saved ? 'Click to remove from wishlist' : 'Save to wishlist'}
            className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer md:min-h-[38px] ${
              saved
                ? 'border border-[#D5CFC2] bg-[#EFECE5] text-[#222222] hover:border-[#B42318]/40 hover:bg-[#FEF3F2] hover:text-[#B42318]'
                : 'bg-[#1E4E79] text-white hover:bg-[#173E61]'
            }`}
          >
            <Bookmark
              className="h-3.5 w-3.5"
              fill={saved ? 'currentColor' : 'none'}
              aria-hidden="true"
            />
            {saved ? 'In Wishlist' : 'Save to Wishlist'}
          </button>

          <a
            href={googleShopUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-[#D5CFC2] bg-white px-3 py-1.5 text-xs font-medium text-[#222222] transition-colors hover:border-[#222222] whitespace-nowrap md:min-h-[38px]"
          >
            Google
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
          <a
            href={amazonUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-[#D5CFC2] bg-white px-3 py-1.5 text-xs font-medium text-[#222222] transition-colors hover:border-[#222222] whitespace-nowrap md:min-h-[38px]"
          >
            Amazon
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </div>
      </div>
    </article>
  );
});

interface WishlistCardProps {
  item: WishlistItem;
  idx: number;
  total: number;
  showRanking: boolean;
  onMove: (idx: number, direction: -1 | 1) => void;
  onRemove: (id: string) => void;
}

const WishlistCard = memo(function WishlistCard({
  item,
  idx,
  total,
  showRanking,
  onMove,
  onRemove,
}: WishlistCardProps) {
  const [expanded, setExpanded] = useState(false);
  const googleShopUrl = `https://www.google.com/search?tbm=shop&q=${encodeURIComponent(item.search_query)}`;
  const amazonUrl = `https://www.amazon.com/s?k=${encodeURIComponent(item.search_query)}`;

  return (
    <article className="flex flex-col gap-3 rounded-xl border border-[#E5E1D8] bg-white p-3 md:flex-row md:items-center md:gap-4 md:px-4 md:py-3">
      {/* Desktop Rank + Reorder */}
      <div className="hidden shrink-0 items-center gap-1.5 md:flex">
        {showRanking && (
          <span className="w-8 font-mono-tabular text-base font-medium text-[#1E4E79]">
            #{idx + 1}
          </span>
        )}
        <div className="flex flex-col items-center gap-0.5">
          <button
            type="button"
            disabled={idx === 0}
            onClick={() => onMove(idx, -1)}
            aria-label={`Move ${item.label} up`}
            className="flex h-6 w-6 items-center justify-center rounded text-[#5F5B53] hover:bg-[#F1EDE5] hover:text-[#222222] disabled:opacity-25 cursor-pointer disabled:cursor-default"
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={idx === total - 1}
            onClick={() => onMove(idx, 1)}
            aria-label={`Move ${item.label} down`}
            className="flex h-6 w-6 items-center justify-center rounded text-[#5F5B53] hover:bg-[#F1EDE5] hover:text-[#222222] disabled:opacity-25 cursor-pointer disabled:cursor-default"
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Main Summary Row (compact on mobile, inline on desktop) */}
      <div className="flex min-w-0 flex-1 items-start gap-3 md:items-center md:gap-4">
        <div
          onClick={() => setExpanded((e) => !e)}
          className={`shrink-0 overflow-hidden rounded-lg border border-[#EAE5DC] transition-all cursor-pointer md:h-16 md:w-13 md:rounded-md md:cursor-auto ${
            expanded ? 'h-20 w-16' : 'h-14 w-11'
          }`}
        >
          <GarmentThumbnail
            src={null}
            alt={item.label}
            category={item.category}
            subType={item.sub_type}
            colorFamily={item.color_family}
            className="h-full w-full"
            compact
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-1 md:block">
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              className="min-w-0 flex-1 text-left cursor-pointer md:pointer-events-none"
            >
              <p className="flex flex-wrap items-center gap-1.5 text-xs text-[#5F5B53] md:hidden">
                {showRanking && (
                  <span className="font-mono-tabular font-medium text-[#1E4E79]">
                    #{idx + 1}
                  </span>
                )}
                <span
                  className="inline-block h-2 w-2 shrink-0 rounded-full border border-black/10"
                  style={{ backgroundColor: COLOR_SWATCHES[item.color_family] }}
                  aria-hidden="true"
                />
                <span className="truncate">{formatCategoryPath(item.category, item.sub_type)}</span>
                {item.est_budget && (
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{item.est_budget}</span>
                  </span>
                )}
              </p>

              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <h2
                  className={`mt-0.5 font-display text-base font-medium leading-snug text-[#222222] md:mt-0 ${
                    expanded ? '' : 'line-clamp-1 md:line-clamp-none'
                  }`}
                >
                  {item.label}
                </h2>
                <span className="hidden items-center gap-1.5 text-xs text-[#5F5B53] md:inline-flex">
                  <span
                    className="inline-block h-2 w-2 rounded-full border border-black/10"
                    style={{ backgroundColor: COLOR_SWATCHES[item.color_family] }}
                    aria-hidden="true"
                  />
                  {formatCategoryPath(item.category, item.sub_type)}
                </span>
                {item.est_budget && (
                  <span className="hidden text-xs font-mono-tabular text-[#5F5B53] md:inline">
                    {item.est_budget}
                  </span>
                )}
              </div>
            </button>

            <div className="flex shrink-0 items-center md:hidden">
              <button
                type="button"
                onClick={() => setExpanded((e) => !e)}
                aria-expanded={expanded}
                aria-label={expanded ? `Collapse details for ${item.label}` : `Expand details for ${item.label}`}
                className="flex h-11 w-10 items-center justify-center rounded-lg text-[#5F5B53] transition-colors hover:bg-[#F1EDE5] hover:text-[#222222] cursor-pointer"
              >
                {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => onRemove(item.id)}
                title="Remove from wishlist"
                aria-label={`Remove ${item.label} from wishlist`}
                className="flex h-11 w-10 items-center justify-center rounded-lg text-[#78736A] hover:bg-[#FEF3F2] hover:text-[#B42318] cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className={expanded ? 'mt-1.5 block md:mt-0.5' : 'hidden md:mt-0.5 md:block'}>
            <p className="text-xs leading-relaxed text-[#4E4A43] md:truncate">{item.gap_reason}</p>
            <p className="mt-1 text-[11px] text-[#78736A] md:mt-0.5">
              Size <span className="font-mono-tabular text-[#222222]">{item.recommended_size}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              {item.recommended_material}
            </p>
          </div>
        </div>
      </div>

      {/* Actions (expanded on mobile, always inline on desktop) */}
      <div
        className={`shrink-0 items-center gap-1.5 border-t border-[#EFEBE3] pt-2.5 md:flex md:border-t-0 md:pt-0 ${
          expanded ? 'flex flex-wrap justify-between' : 'hidden md:flex'
        }`}
      >
        <div className="flex items-center gap-1 md:hidden">
          <button
            type="button"
            disabled={idx === 0}
            onClick={() => onMove(idx, -1)}
            aria-label={`Move ${item.label} up`}
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#E5E1D8] bg-[#FAF9F6] text-[#5F5B53] hover:bg-[#F1EDE5] hover:text-[#222222] disabled:opacity-30 cursor-pointer disabled:cursor-default"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={idx === total - 1}
            onClick={() => onMove(idx, 1)}
            aria-label={`Move ${item.label} down`}
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#E5E1D8] bg-[#FAF9F6] text-[#5F5B53] hover:bg-[#F1EDE5] hover:text-[#222222] disabled:opacity-30 cursor-pointer disabled:cursor-default"
          >
            <ArrowDown className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <a
            href={googleShopUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center gap-1 rounded-lg bg-[#222222] px-3 text-xs font-medium text-white hover:bg-[#3A3A3A] whitespace-nowrap md:min-h-[34px]"
          >
            Google
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
          <a
            href={amazonUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[#D5CFC2] bg-white px-3 text-xs font-medium text-[#222222] hover:border-[#222222] whitespace-nowrap md:min-h-[34px]"
          >
            Amazon
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
          <button
            type="button"
            onClick={() => onRemove(item.id)}
            title="Remove from wishlist"
            aria-label={`Remove ${item.label} from wishlist`}
            className="hidden h-[34px] w-[34px] items-center justify-center rounded-lg text-[#78736A] hover:bg-[#FEF3F2] hover:text-[#B42318] cursor-pointer md:flex"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
    </article>
  );
});

export const DiscoverTab = memo(function DiscoverTab({
  profile,
  wardrobeRecs,
  wardrobeSummary,
  promptRecs,
  recCount,
  onRecCountChange,
  minPrice,
  maxPrice,
  onMinPriceChange,
  onMaxPriceChange,
  categoryFilter,
  onCategoryFilterChange,
  hideInWishlist,
  onHideInWishlistChange,
  refreshingWardrobe,
  onRefreshWardrobe,
  onClearWardrobeRecs,
  onClearPromptRecs,
  onDismissPromptRec,
  messages,
  onClearChat,
  query,
  onQueryChange,
  loading,
  errorMsg,
  onSendQuery,
  onSaveProfile,
  demoMode = false,
}: DiscoverTabProps) {
  const [view, setView] = useState<'recommendations' | 'wishlist'>('recommendations');
  const [chatOpen, setChatOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(true);
  const [showRanking, setShowRanking] = useState(true);

  const activeFilterCount =
    (categoryFilter !== 'all' ? 1 : 0) +
    (minPrice.trim() ? 1 : 0) +
    (maxPrice.trim() ? 1 : 0) +
    (hideInWishlist ? 1 : 0);

  const dismissedLabels = useMemo(
    () => new Set(profile.dismissed_recommendations.map((d) => d.label.toLowerCase())),
    [profile.dismissed_recommendations]
  );

  const wishlistLabels = useMemo(
    () => new Set(profile.wishlist.map((w) => w.label.toLowerCase())),
    [profile.wishlist]
  );

  const passesFilters = (rec: DiscoveryRecommendation) => {
    const labelKey = rec.label.toLowerCase();
    if (dismissedLabels.has(labelKey)) return false;
    if (categoryFilter !== 'all' && rec.category !== categoryFilter) return false;
    if (hideInWishlist && wishlistLabels.has(labelKey)) return false;
    return true;
  };

  const visibleWardrobeRecs = useMemo(
    () => wardrobeRecs.filter(passesFilters),
    [wardrobeRecs, dismissedLabels, categoryFilter, hideInWishlist, wishlistLabels]
  );

  const visiblePromptRecs = useMemo(
    () => promptRecs.filter(passesFilters),
    [promptRecs, dismissedLabels, categoryFilter, hideInWishlist, wishlistLabels]
  );

  const totalVisibleRecs = visibleWardrobeRecs.length + visiblePromptRecs.length;

  const handleToggleChat = useCallback(() => {
    setChatOpen((o) => !o);
  }, []);

  const handleSubmitQuery = useCallback(
    (trimmed: string, attachment?: DiscoverImageAttachment | null) => {
      setView('recommendations');
      setChatOpen(true);
      onSendQuery(trimmed, attachment);
    },
    [onSendQuery]
  );

  const hasRichChatMessage = useMemo(
    () => messages.some((m) => Boolean(m.buy_check || m.image_data_url)),
    [messages]
  );
  const lastUserIsImage = messages[messages.length - 1]?.role === 'user' && Boolean(messages[messages.length - 1]?.image_data_url);

  const handleToggleWishlist = (rec: DiscoveryRecommendation) => {
    const key = rec.label.toLowerCase();
    if (wishlistLabels.has(key)) {
      const next = profile.wishlist
        .filter((w) => w.label.toLowerCase() !== key)
        .map((w, i) => ({ ...w, rank: i + 1 }));
      onSaveProfile({ ...profile, wishlist: next });
      return;
    }
    const entry: WishlistItem = {
      ...rec,
      saved_at: new Date().toISOString(),
      rank: profile.wishlist.length + 1,
    };
    onSaveProfile({ ...profile, wishlist: [...profile.wishlist, entry] });
  };

  const handleRemoveWishlist = (id: string) => {
    const next = profile.wishlist
      .filter((w) => w.id !== id)
      .map((w, i) => ({ ...w, rank: i + 1 }));
    onSaveProfile({ ...profile, wishlist: next });
  };

  const handleMoveWishlist = (idx: number, direction: -1 | 1) => {
    const target = idx + direction;
    if (target < 0 || target >= profile.wishlist.length) return;
    const next = [...profile.wishlist];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    onSaveProfile({
      ...profile,
      wishlist: next.map((w, i) => ({ ...w, rank: i + 1 })),
    });
  };

  const handleDismiss = (rec: DiscoveryRecommendation, source: 'wardrobe' | 'prompt') => {
    if (source === 'prompt') onDismissPromptRec(rec.id);
    onSaveProfile({
      ...profile,
      dismissed_recommendations: [
        {
          id: rec.id || `rec_${Date.now()}`,
          label: rec.label,
          reason: 'dismissed from Discover',
          dismissed_at: new Date().toISOString(),
        },
        ...profile.dismissed_recommendations,
      ],
    });
  };

  const renderRecCard = (rec: DiscoveryRecommendation, source: 'wardrobe' | 'prompt') => (
    <RecommendationCard
      key={rec.id}
      rec={rec}
      source={source}
      saved={wishlistLabels.has(rec.label.toLowerCase())}
      onToggleWishlist={handleToggleWishlist}
      onDismiss={handleDismiss}
    />
  );

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col px-4 py-4 sm:px-6 lg:h-[calc(100vh-64px)] lg:overflow-hidden lg:px-8 lg:py-5">
      {/* Pinned Top Controls (no repeated Discover title!) */}
      <div className="shrink-0 space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
          {/* Prompt Bar */}
          <div className="min-w-0 flex-1 rounded-xl border border-[#E5E1D8] bg-white">
            <DiscoverPromptForm
              initialQuery={query}
              messagesCount={messages.length}
              chatOpen={chatOpen}
              loading={loading}
              onToggleChat={handleToggleChat}
              onClearChat={onClearChat}
              onQuerySync={onQueryChange}
              onSubmitQuery={handleSubmitQuery}
            />
            {demoMode && (
              <div className="border-t border-[#EFEBE3] bg-[#FAF9F6] px-3 py-1.5 text-[11px] text-[#78736A]">
                Live AI stylist &amp; buy-checks not available in Demo Mode · submitting shows a sample preview
              </div>
            )}

            {chatOpen && (messages.length > 0 || errorMsg) && (
              <div
                className={`${
                  hasRichChatMessage ? 'max-h-80' : 'max-h-48'
                } space-y-2.5 overflow-y-auto rounded-b-xl border-t border-[#EFEBE3] bg-[#FAF9F6] px-4 py-3`}
              >
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`text-sm leading-relaxed ${
                      msg.role === 'user' ? 'font-medium text-[#222222]' : 'text-[#4E4A43]'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      {msg.image_data_url && (
                        <img
                          src={msg.image_data_url}
                          alt="Uploaded garment"
                          className="h-14 w-14 shrink-0 rounded-lg border border-[#E5E1D8] object-cover"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        {msg.buy_check ? (
                          <div
                            className={`rounded-lg border bg-white p-3 ${VERDICT_STYLES[msg.buy_check.verdict].border}`}
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${VERDICT_STYLES[msg.buy_check.verdict].badge}`}
                              >
                                {msg.buy_check.verdict}
                              </span>
                              {msg.buy_check.item_guess && (
                                <span className="text-xs font-semibold text-[#222222]">
                                  {msg.buy_check.item_guess}
                                </span>
                              )}
                            </div>
                            <p className="mt-1.5 text-sm font-medium text-[#222222]">
                              {msg.buy_check.summary}
                            </p>
                            <dl className="mt-2 space-y-1 border-t border-[#EFEBE3] pt-2 text-xs">
                              <div className="flex gap-1.5">
                                <dt className="shrink-0 font-semibold text-[#5F5B53]">Overlap:</dt>
                                <dd className="text-[#4E4A43]">{msg.buy_check.overlap}</dd>
                              </div>
                              <div className="flex gap-1.5">
                                <dt className="shrink-0 font-semibold text-[#5F5B53]">Gap fit:</dt>
                                <dd className="text-[#4E4A43]">{msg.buy_check.gap_fit}</dd>
                              </div>
                              {msg.buy_check.pairings.length > 0 && (
                                <div className="flex gap-1.5">
                                  <dt className="shrink-0 font-semibold text-[#5F5B53]">Pairs with:</dt>
                                  <dd className="text-[#4E4A43]">
                                    {msg.buy_check.pairings.join(' · ')}
                                  </dd>
                                </div>
                              )}
                            </dl>
                          </div>
                        ) : (
                          <>
                            <span className="mr-2 text-[11px] font-medium text-[#78736A]">
                              {msg.role === 'user' ? 'You' : 'Stylist'}
                            </span>
                            {msg.text}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
                {loading && (
                  <p className="text-xs text-[#78736A]">
                    {lastUserIsImage
                      ? 'Checking this piece against your closet...'
                      : 'Reviewing your wardrobe and sizing targets...'}
                  </p>
                )}
                {errorMsg && <p className="text-xs text-[#B42318]">{errorMsg}</p>}
              </div>
            )}
          </div>

          {/* Segmented Toggle pinned to top right alongside prompt bar */}
          <div
            role="tablist"
            aria-label="Discover view"
            className="inline-flex shrink-0 rounded-lg bg-[#ECE7DD] p-1 lg:mt-[5px]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={view === 'recommendations'}
              onClick={() => setView('recommendations')}
              className={`min-h-[44px] flex-1 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer md:min-h-[36px] ${
                view === 'recommendations'
                  ? 'bg-white text-[#222222] shadow-sm'
                  : 'text-[#5F5B53] hover:text-[#222222]'
              }`}
            >
              Recommendations ({totalVisibleRecs})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'wishlist'}
              onClick={() => setView('wishlist')}
              className={`min-h-[44px] flex-1 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer md:min-h-[36px] ${
                view === 'wishlist'
                  ? 'bg-white text-[#222222] shadow-sm'
                  : 'text-[#5F5B53] hover:text-[#222222]'
              }`}
            >
              Wishlist ({profile.wishlist.length})
            </button>
          </div>
        </div>

        {/* Compact Filter Bar (collapsible on mobile, always expanded on desktop) or Ranking Toggle (Wishlist) */}
        {view === 'recommendations' ? (
          <div className="border-b border-[#E5E1D8] pb-2 md:pb-3">
            <button
              type="button"
              onClick={() => setFiltersOpen((open) => !open)}
              aria-expanded={filtersOpen}
              className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-[#E5E1D8] bg-white px-3.5 py-2 text-xs font-medium text-[#222222] cursor-pointer md:hidden"
            >
              <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
              {filtersOpen ? (
                <ChevronUp className="h-4 w-4 text-[#5F5B53]" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4 text-[#5F5B53]" aria-hidden="true" />
              )}
            </button>

            <div
              className={`flex-wrap items-center gap-x-6 gap-y-2 pt-3 md:flex md:pt-0 ${
                filtersOpen ? 'flex' : 'hidden md:flex'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <label
                  htmlFor="rec-count-slider"
                  className="text-xs font-medium text-[#5F5B53] whitespace-nowrap"
                >
                Count: <span className="font-mono-tabular text-[#222222]">{recCount}</span>
              </label>
              <input
                id="rec-count-slider"
                type="range"
                min={1}
                max={10}
                step={1}
                value={recCount}
                onChange={(e) => onRecCountChange(Number(e.target.value))}
                className="h-6 w-28 accent-[#1E4E79] cursor-pointer md:h-auto"
              />
            </div>

            <div className="flex items-center gap-2">
              <label
                htmlFor="discover-category-filter"
                className="text-xs font-medium text-[#5F5B53] whitespace-nowrap"
              >
                Category
              </label>
              <select
                id="discover-category-filter"
                value={categoryFilter}
                onChange={(e) => onCategoryFilterChange(e.target.value as 'all' | Category)}
                className="min-h-[44px] rounded-lg border border-[#E5E1D8] bg-white px-2.5 py-1 text-xs font-medium text-[#222222] outline-none focus:border-[#1E4E79] cursor-pointer md:min-h-0"
              >
                <option value="all">All</option>
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-[#5F5B53] whitespace-nowrap">Price ($)</span>
              <input
                type="number"
                min={0}
                inputMode="numeric"
                value={minPrice}
                onChange={(e) => onMinPriceChange(e.target.value)}
                placeholder="Min"
                aria-label="Minimum price in dollars"
                className="min-h-[44px] w-20 rounded-lg border border-[#E5E1D8] bg-white px-2.5 py-1 text-xs font-mono-tabular text-[#222222] outline-none focus:border-[#1E4E79] md:min-h-0"
              />
              <span className="text-xs text-[#A7A196]">–</span>
              <input
                type="number"
                min={0}
                inputMode="numeric"
                value={maxPrice}
                onChange={(e) => onMaxPriceChange(e.target.value)}
                placeholder="Max"
                aria-label="Maximum price in dollars"
                className="min-h-[44px] w-20 rounded-lg border border-[#E5E1D8] bg-white px-2.5 py-1 text-xs font-mono-tabular text-[#222222] outline-none focus:border-[#1E4E79] md:min-h-0"
              />
            </div>

            <label className="inline-flex min-h-[44px] items-center gap-2 text-xs font-medium text-[#5F5B53] cursor-pointer select-none whitespace-nowrap md:min-h-0 md:gap-1.5">
              <input
                type="checkbox"
                checked={hideInWishlist}
                onChange={(e) => onHideInWishlistChange(e.target.checked)}
                className="h-4 w-4 rounded accent-[#1E4E79] cursor-pointer md:h-3.5 md:w-3.5"
              />
              Hide in Wishlist
            </label>
            </div>
          </div>
        ) : (
          profile.wishlist.length > 0 && (
            <div className="flex items-center justify-end border-b border-[#E5E1D8] pb-2.5">
              <label className="inline-flex min-h-[44px] items-center gap-2 text-xs font-medium text-[#5F5B53] cursor-pointer select-none md:min-h-0">
                <input
                  type="checkbox"
                  checked={showRanking}
                  onChange={(e) => setShowRanking(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#1E4E79] md:h-3.5 md:w-3.5"
                />
                Show numbered ranking
              </label>
            </div>
          )
        )}
      </div>

      {/* Read-only 2-column Wardrobe Summary (above recommendations, non-clickable plain text) */}
      {view === 'recommendations' && wardrobeSummary && (
        <div className="mt-3 shrink-0 rounded-xl border border-[#E5E1D8] bg-white">
          <button
            type="button"
            onClick={() => setSummaryOpen((open) => !open)}
            aria-expanded={summaryOpen}
            className="flex min-h-[44px] w-full items-center justify-between px-4 py-2 text-xs font-semibold text-[#222222] cursor-pointer md:hidden"
          >
            <span>Wardrobe Summary</span>
            {summaryOpen ? (
              <ChevronUp className="h-4 w-4 text-[#5F5B53]" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[#5F5B53]" aria-hidden="true" />
            )}
          </button>

          <div
            className={`grid-cols-1 divide-y divide-[#EFEBE3] md:grid md:grid-cols-2 md:divide-x md:divide-y-0 ${
              summaryOpen ? 'grid border-t border-[#EFEBE3]' : 'hidden md:grid'
            }`}
          >
            <div className="px-4 py-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#78736A]">
                What you have
              </p>
              <p className="mt-0.5 text-sm leading-snug text-[#222222]">{wardrobeSummary.have}</p>
            </div>
            <div className="px-4 py-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#78736A]">
                What&apos;s missing
              </p>
              <p className="mt-0.5 text-sm leading-snug text-[#222222]">
                {wardrobeSummary.missing}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Independently Scrolling Body */}
      {view === 'recommendations' ? (
        <div className="mt-4 grid flex-1 grid-cols-1 gap-6 lg:min-h-0 lg:grid-cols-2">
          {/* Left Column: Independent scroll */}
          <section className="flex flex-col lg:min-h-0">
            <div className="flex min-h-[38px] shrink-0 items-center justify-between gap-2 border-b border-[#E5E1D8] pb-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-[#222222]">
                  Recommendations ({visibleWardrobeRecs.length})
                </h2>
                {demoMode && (
                  <span className="text-[11px] font-medium text-[#78736A]">
                    · Sample preview (Demo Mode)
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2.5">
                {wardrobeRecs.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearWardrobeRecs}
                    className="inline-flex min-h-[44px] items-center px-1 text-xs font-medium text-[#1E4E79] hover:underline cursor-pointer md:min-h-0"
                  >
                    Reset
                  </button>
                )}
                <button
                  type="button"
                  disabled={refreshingWardrobe}
                  onClick={onRefreshWardrobe}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#D5CFC2] bg-white px-3 py-1 text-xs font-medium text-[#222222] transition-colors hover:border-[#222222] disabled:opacity-60 cursor-pointer md:min-h-[30px] md:px-2.5"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${refreshingWardrobe ? 'animate-spin text-[#1E4E79]' : ''}`}
                    aria-hidden="true"
                  />
                  {refreshingWardrobe ? 'Refreshing...' : 'Refresh'}
                </button>
              </div>
            </div>

            <div className="mt-3 flex-1 space-y-3.5 overflow-y-auto pr-1 pb-2">
              {refreshingWardrobe && visibleWardrobeRecs.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-xl border border-[#E5E1D8] bg-white px-6 py-12 text-center">
                  <Loader2 className="h-5 w-5 animate-spin text-[#1E4E79]" aria-hidden="true" />
                  <p className="mt-2.5 text-sm font-medium text-[#222222]">
                    Analyzing your wardrobe and building recommendations...
                  </p>
                </div>
              ) : visibleWardrobeRecs.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#D5CFC2] bg-white/60 px-6 py-12 text-center">
                  <p className="font-display text-lg text-[#222222]">No wardrobe suggestions shown</p>
                  <p className="mt-1 text-sm text-[#5F5B53]">
                    Click Refresh above to generate new picks based on your closet.
                  </p>
                </div>
              ) : (
                visibleWardrobeRecs.map((rec) => renderRecCard(rec, 'wardrobe'))
              )}
            </div>
          </section>

          {/* Right Column: Independent scroll */}
          <section className="flex flex-col lg:min-h-0">
            <div className="flex min-h-[38px] shrink-0 items-center justify-between gap-2 border-b border-[#E5E1D8] pb-2">
              <h2 className="text-sm font-semibold text-[#222222]">
                From Your Prompt ({visiblePromptRecs.length})
              </h2>
              <div className="flex items-center gap-2.5">
                {promptRecs.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearPromptRecs}
                    className="inline-flex min-h-[44px] items-center px-1 text-xs font-medium text-[#1E4E79] hover:underline cursor-pointer md:min-h-0"
                  >
                    Reset
                  </button>
                )}
                {(() => {
                  const lastPrompt =
                    [...messages].reverse().find((m) => m.role === 'user' && !m.image_data_url)
                      ?.text ?? '';
                  return (
                    <button
                      type="button"
                      disabled={loading || !lastPrompt}
                      onClick={() => {
                        if (lastPrompt) onSendQuery(lastPrompt);
                      }}
                      title={
                        lastPrompt
                          ? `Retry last prompt: "${lastPrompt}"`
                          : 'Run a prompt first to enable refresh'
                      }
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#D5CFC2] bg-white px-3 py-1 text-xs font-medium text-[#222222] transition-colors hover:border-[#222222] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer md:min-h-[30px] md:px-2.5"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${loading ? 'animate-spin text-[#1E4E79]' : ''}`}
                        aria-hidden="true"
                      />
                      {loading ? 'Refreshing...' : 'Refresh'}
                    </button>
                  );
                })()}
              </div>
            </div>

            <div className="mt-3 flex-1 space-y-3.5 overflow-y-auto pr-1 pb-2">
              {loading && visiblePromptRecs.length === 0 && (
                <div className="flex flex-col items-center justify-center rounded-xl border border-[#E5E1D8] bg-white px-6 py-12 text-center">
                  <Loader2 className="h-5 w-5 animate-spin text-[#1E4E79]" aria-hidden="true" />
                  <p className="mt-2.5 text-sm font-medium text-[#222222]">
                    Finding recommendations for your prompt...
                  </p>
                </div>
              )}

              {!loading && visiblePromptRecs.length === 0 && (
                <div className="rounded-xl border border-dashed border-[#D5CFC2] bg-white/60 px-6 py-12 text-center">
                  <p className="font-display text-lg text-[#222222]">Prompt Results</p>
                  <p className="mt-1 text-sm text-[#5F5B53]">
                    Ask a question above and tailored suggestions will appear here.
                  </p>
                </div>
              )}

              {visiblePromptRecs.map((rec) => renderRecCard(rec, 'prompt'))}
            </div>
          </section>
        </div>
      ) : profile.wishlist.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-[#D5CFC2] bg-white/60 px-6 py-16 text-center">
          <p className="font-display text-lg text-[#222222]">Your wishlist is empty</p>
          <p className="mt-1 text-sm text-[#5F5B53]">
            Save promising pieces from Recommendations to rank and shop them here.
          </p>
          <button
            type="button"
            onClick={() => setView('recommendations')}
            className="mt-4 min-h-[44px] rounded-lg border border-[#D5CFC2] bg-white px-4 py-2 text-xs font-medium text-[#222222] hover:border-[#222222] cursor-pointer md:min-h-[40px]"
          >
            Browse Recommendations
          </button>
        </div>
      ) : (
        /* Wide compact 1-column ranked Wishlist — ONLY the items scroll */
        <div className="mt-4 flex-1 space-y-2.5 overflow-y-auto pr-1 pb-3">
          {profile.wishlist.map((item, idx) => (
            <WishlistCard
              key={item.id}
              item={item}
              idx={idx}
              total={profile.wishlist.length}
              showRanking={showRanking}
              onMove={handleMoveWishlist}
              onRemove={handleRemoveWishlist}
            />
          ))}
        </div>
      )}
    </div>
  );
});
