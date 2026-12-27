import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  ImagePlus,
  Loader2,
  UserRound,
} from 'lucide-react';
import {
  buildGeminiTryOnPrompt,
  imageUrlToPngBlob,
  stitchTryOnCanvas,
  type StitchedSheetResult,
} from '../lib/tryOnCanvas';
import type {
  ProfileData,
  StylingPreview,
  WardrobeItem,
  WeatherOption,
} from '../types/closet';

export interface PrepareGeminiTryOnProps {
  frontRefImg: string | null;
  selectedItems: WardrobeItem[];
  images: Record<string, string>;
  profile: ProfileData;
  situation: string;
  weather: WeatherOption;
  customPrompt: string;
  stylePreview: StylingPreview | null;
}

type SheetMode = 'combined' | 'separate';

function copyTextFallback(text: string): boolean {
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    document.body.appendChild(area);
    area.focus();
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export function PrepareGeminiTryOn({
  frontRefImg,
  selectedItems,
  images,
  profile,
  situation,
  weather,
  customPrompt,
  stylePreview,
}: PrepareGeminiTryOnProps) {
  const [mode, setMode] = useState<SheetMode>('combined');
  const [stitching, setStitching] = useState(false);
  const [sheet, setSheet] = useState<StitchedSheetResult | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [imageCopied, setImageCopied] = useState(false);
  const [personCopied, setPersonCopied] = useState(false);
  const [copyingPerson, setCopyingPerson] = useState(false);
  const [promptCopied, setPromptCopied] = useState(false);

  const effectiveMode: SheetMode = frontRefImg ? mode : 'combined';
  const separatePersonImage = effectiveMode === 'separate' && Boolean(frontRefImg);

  const geminiPrompt = useMemo(
    () =>
      buildGeminiTryOnPrompt({
        items: selectedItems,
        profile,
        situation,
        weather,
        customPrompt,
        stylePreview,
        separatePersonImage,
      }),
    [selectedItems, profile, situation, weather, customPrompt, stylePreview, separatePersonImage]
  );

  const hasItems = selectedItems.length > 0;

  const handleModeChange = (nextMode: SheetMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setSheet(null);
    setStatusMsg(null);
    setErrorMsg(null);
    setImageCopied(false);
    setPersonCopied(false);
  };

  const handleBuildSheet = async () => {
    if (!hasItems) return;
    setStitching(true);
    setErrorMsg(null);
    setStatusMsg(null);
    setImageCopied(false);
    try {
      const result = await stitchTryOnCanvas({
        personImageUrl: frontRefImg,
        items: selectedItems,
        images,
        situation,
        weather,
        includePerson: !separatePersonImage,
      });
      setSheet(result);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not stitch reference sheet.');
    } finally {
      setStitching(false);
    }
  };

  const writeBlobToClipboard = async (blob: Blob, successMessage: string, onSuccess: () => void) => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      if (
        typeof ClipboardItem !== 'undefined' &&
        navigator.clipboard &&
        typeof navigator.clipboard.write === 'function'
      ) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        onSuccess();
        setStatusMsg(successMessage);
        return;
      }
      setStatusMsg('Image copy is not supported on this browser. Tap Download instead.');
    } catch {
      setStatusMsg('Clipboard blocked image copy. Tap Download to save the image.');
    }
  };

  const handleCopyImage = async () => {
    if (!sheet) return;
    await writeBlobToClipboard(
      sheet.blob,
      separatePersonImage
        ? 'Garments sheet copied. Paste it into Gemini as image 2.'
        : 'Reference sheet copied. Paste it into Gemini.',
      () => {
        setImageCopied(true);
        window.setTimeout(() => setImageCopied(false), 2400);
      }
    );
  };

  const handleDownloadImage = () => {
    if (!sheet) return;
    const link = document.createElement('a');
    link.href = sheet.dataUrl;
    link.download = separatePersonImage
      ? `virtual-closet-garments-${Date.now()}.png`
      : `virtual-closet-try-on-${Date.now()}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setStatusMsg(
      separatePersonImage ? 'Downloaded garments reference sheet PNG.' : 'Downloaded reference sheet PNG.'
    );
  };

  const handleCopyPersonPhoto = async () => {
    if (!frontRefImg) return;
    setCopyingPerson(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const converted = await imageUrlToPngBlob(frontRefImg);
      await writeBlobToClipboard(
        converted.blob,
        `Full-res personal photo (${converted.width}×${converted.height}px) copied. Paste it into Gemini as image 1.`,
        () => {
          setPersonCopied(true);
          window.setTimeout(() => setPersonCopied(false), 2400);
        }
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not copy personal photo.');
    } finally {
      setCopyingPerson(false);
    }
  };

  const handleDownloadPersonPhoto = async () => {
    if (!frontRefImg) return;
    setErrorMsg(null);
    try {
      const converted = await imageUrlToPngBlob(frontRefImg);
      const link = document.createElement('a');
      link.href = converted.dataUrl;
      link.download = `personal-reference-photo-${Date.now()}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setStatusMsg(`Downloaded full-res personal photo (${converted.width}×${converted.height}px PNG).`);
    } catch {
      const fallback = document.createElement('a');
      fallback.href = frontRefImg;
      fallback.download = `personal-reference-photo-${Date.now()}`;
      document.body.appendChild(fallback);
      fallback.click();
      document.body.removeChild(fallback);
      setStatusMsg('Downloaded personal reference photo.');
    }
  };

  const handleCopyPromptOnOpen = () => {
    setErrorMsg(null);
    let copiedSync = false;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      void navigator.clipboard.writeText(geminiPrompt).catch(() => {
        copyTextFallback(geminiPrompt);
      });
      copiedSync = true;
    } else {
      copiedSync = copyTextFallback(geminiPrompt);
    }

    if (copiedSync) {
      setPromptCopied(true);
      setStatusMsg('Prompt copied to clipboard. Opening Gemini in a new tab.');
      window.setTimeout(() => setPromptCopied(false), 2600);
    } else {
      setErrorMsg('Could not copy automatically. Copy the prompt text manually below.');
    }
  };

  return (
    <section
      aria-labelledby="gemini-tryon-heading"
      className="mt-4 rounded-xl border border-[#E5E1D8] bg-white px-3.5 py-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="gemini-tryon-heading" className="text-sm font-semibold text-[#222222] sm:whitespace-nowrap">
          Prepare for Gemini Try-On
        </h3>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleBuildSheet()}
            disabled={!hasItems || stitching}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#222222] px-3 text-xs font-medium text-white transition-colors hover:bg-[#3A3A3A] disabled:cursor-not-allowed disabled:bg-[#C8C3B8] whitespace-nowrap cursor-pointer md:min-h-[32px] md:px-2.5"
          >
            {stitching ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Stitching...
              </>
            ) : (
              <>
                <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                {separatePersonImage
                  ? sheet
                    ? 'Rebuild Garments Sheet'
                    : 'Create Garments Sheet'
                  : sheet
                    ? 'Rebuild Reference Sheet'
                    : 'Create Reference Sheet'}
              </>
            )}
          </button>

          {hasItems ? (
            <a
              href="https://gemini.google.com/app"
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleCopyPromptOnOpen}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#1E4E79] px-3 text-xs font-medium text-white transition-colors hover:bg-[#173E61] whitespace-nowrap md:min-h-[32px] md:px-2.5"
            >
              {promptCopied ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Copied! Opening Gemini
                </>
              ) : (
                <>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy Prompt &amp; Open Gemini
                </>
              )}
            </a>
          ) : (
            <button
              type="button"
              disabled
              className="inline-flex min-h-[44px] cursor-not-allowed items-center justify-center gap-1.5 rounded-lg bg-[#C8C3B8] px-3 text-xs font-medium text-white whitespace-nowrap md:min-h-[32px] md:px-2.5"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              Copy Prompt &amp; Open Gemini
            </button>
          )}
        </div>
      </div>

      {/* Reference format switch: combined high-res left-hero sheet or separate full-res photo */}
      {frontRefImg && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Reference image format"
            className="inline-flex rounded-lg bg-[#F1EDE5] p-0.5"
          >
            {(
              [
                ['combined', 'Combined Sheet'],
                ['separate', 'Separate Full-Res Photo'],
              ] as const
            ).map(([option, label]) => {
              const active = effectiveMode === option;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => handleModeChange(option)}
                  aria-pressed={active}
                  className={`min-h-[36px] rounded-md px-2.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap md:min-h-[28px] ${
                    active
                      ? 'bg-white text-[#222222] shadow-xs'
                      : 'text-[#5F5B53] hover:text-[#222222]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <span className="text-[11px] text-[#78736A]">
            {separatePersonImage
              ? 'Attach Image 1 (photo) + Image 2 (garments) for best likeness'
              : 'Large left portrait panel + clean garment grid on right'}
          </span>
        </div>
      )}

      {/* Separate Full-Resolution Personal Photo Actions */}
      {separatePersonImage && frontRefImg && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#1E4E79]/25 bg-[#F4F7FA] p-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="h-14 w-11 shrink-0 overflow-hidden rounded-md border border-[#1E4E79]/30 bg-white">
              <img
                src={frontRefImg}
                alt="Full-resolution personal reference photo"
                className="h-full w-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <p className="flex items-center gap-1 text-xs font-semibold text-[#1E4E79]">
                <UserRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Image 1: Personal Reference Photo
              </p>
              <p className="text-[11px] text-[#5F5B53]">
                Full native resolution — no downscaling or collage cropping
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyPersonPhoto()}
              disabled={copyingPerson}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#1E4E79]/40 bg-white px-3 text-xs font-medium text-[#1E4E79] transition-colors hover:border-[#1E4E79] disabled:opacity-60 cursor-pointer md:min-h-[34px]"
            >
              {copyingPerson ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  Preparing...
                </>
              ) : personCopied ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Copied Photo
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy Photo
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadPersonPhoto()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#1E4E79]/40 bg-white px-3 text-xs font-medium text-[#1E4E79] transition-colors hover:border-[#1E4E79] cursor-pointer md:min-h-[34px]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Download Photo
            </button>
          </div>
        </div>
      )}

      {/* Stitched Canvas Preview + Copy Image / Download Fallback */}
      {sheet && (
        <div className="mt-3.5 rounded-lg border border-[#EFEBE3] bg-[#FAF9F6] p-3">
          {separatePersonImage && (
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#5F5B53]">
              Image 2: Garments Reference Sheet
            </p>
          )}
          <div className="overflow-hidden rounded-md border border-[#E5E1D8] bg-[#F7F5F0]">
            <img
              src={sheet.dataUrl}
              alt={
                separatePersonImage
                  ? 'Selected garments reference sheet'
                  : 'Stitched virtual try-on reference sheet with large left portrait photo and selected garments on the right'
              }
              className="w-full h-auto object-contain"
            />
          </div>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-mono-tabular text-[#78736A]">
              {sheet.width} × {sheet.height}px PNG
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyImage()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#D5CFC2] bg-white px-3 text-xs font-medium text-[#222222] transition-colors hover:border-[#222222] cursor-pointer md:min-h-[34px]"
              >
                {imageCopied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#1E4E79]" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    {separatePersonImage ? 'Copy Garments' : 'Copy Image'}
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDownloadImage}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#D5CFC2] bg-white px-3 text-xs font-medium text-[#222222] transition-colors hover:border-[#222222] cursor-pointer md:min-h-[34px]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {separatePersonImage ? 'Download Garments' : 'Download'}
              </button>
            </div>
          </div>
        </div>
      )}

      {statusMsg && (
        <p className="mt-2.5 text-xs font-medium text-[#1E4E79]" role="status">
          {statusMsg}
        </p>
      )}
      {errorMsg && (
        <p className="mt-2.5 rounded-lg bg-[#FEF3F2] px-3 py-2 text-xs text-[#B42318]">
          {errorMsg}
        </p>
      )}

      {/* Collapsible prompt preview so users can inspect or manually copy */}
      {hasItems && (
        <details className="mt-3 border-t border-[#EFEBE3] pt-2.5">
          <summary className="cursor-pointer text-xs font-medium text-[#5F5B53] hover:text-[#222222]">
            View generated Gemini prompt
          </summary>
          <pre className="mt-2 max-h-44 overflow-y-auto whitespace-pre-wrap rounded-lg border border-[#E5E1D8] bg-[#FAF9F6] p-3 font-sans text-xs leading-relaxed text-[#222222]">
            {geminiPrompt}
          </pre>
        </details>
      )}
    </section>
  );
}
