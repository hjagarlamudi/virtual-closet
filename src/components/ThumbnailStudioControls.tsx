import { useEffect, useState } from 'react';
import { ChevronDown, Eraser, Loader2, Palette, RotateCcw } from 'lucide-react';
import { COLOR_FAMILIES, COLOR_SWATCHES } from '../types/closet';
import {
  DEFAULT_RECOLOR_OPTIONS,
  hasRecolorChanges,
  removePhotoBackground,
  renderRecolorPreviewUrl,
  type BgFillColor,
  type CompressedThumbnail,
  type RecolorOptions,
} from '../lib/thumbnailTools';

function parseCustomColorToHex(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Hex: #abc, abc, #aabbcc, aabbcc
  const hexMatch = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(trimmed);
  if (hexMatch) {
    const code = hexMatch[1];
    const full =
      code.length === 3
        ? code
            .split('')
            .map((c) => c + c)
            .join('')
        : code;
    return `#${full.toUpperCase()}`;
  }

  // RGB: rgb(44, 75, 122), 44, 75, 122, or 44 75 122
  const rgbMatch = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*[\d.]+)?\s*\)$/i.exec(
    trimmed
  );
  const plainRgb = /^(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})$/.exec(trimmed);
  const match = rgbMatch ?? plainRgb;
  if (match) {
    const nums = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (nums.every((n) => Number.isFinite(n) && n >= 0 && n <= 255)) {
      return (
        '#' +
        nums
          .map((n) => Math.round(n).toString(16).padStart(2, '0'))
          .join('')
          .toUpperCase()
      );
    }
  }

  return null;
}

function hexToRgbLabel(hex: string): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = Number.parseInt(full, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgb(${r}, ${g}, ${b})`;
}

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

interface PercentControlProps {
  label: string;
  value: number;
  min: number;
  max: number;
  disabled?: boolean;
  onChange: (next: number) => void;
}

function PercentControl({ label, value, min, max, disabled, onChange }: PercentControlProps) {
  const [textValue, setTextValue] = useState(String(value));

  useEffect(() => {
    setTextValue(String(value));
  }, [value]);

  const commit = (raw: string) => {
    if (!raw.trim()) {
      setTextValue(String(value));
      return;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      setTextValue(String(value));
      return;
    }
    const clamped = clampNumber(parsed, min, max);
    setTextValue(String(clamped));
    onChange(clamped);
  };

  return (
    <div className="block">
      <div className="flex items-center justify-between gap-2 text-[11px] text-[#5F5B53]">
        <span>{label}</span>
        <div className="flex items-center gap-0.5">
          <input
            type="number"
            min={min}
            max={max}
            step={1}
            inputMode="numeric"
            disabled={disabled}
            aria-label={`${label} percentage`}
            value={textValue}
            onChange={(e) => {
              const raw = e.target.value;
              setTextValue(raw);
              const parsed = Number(raw);
              if (raw.trim() !== '' && Number.isFinite(parsed) && parsed >= min && parsed <= max) {
                onChange(Math.round(parsed));
              }
            }}
            onBlur={(e) => commit(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commit((e.target as HTMLInputElement).value);
              }
            }}
            className="min-h-[36px] w-14 rounded border border-[#E5E1D8] bg-white px-2 py-1 text-right text-xs font-mono-tabular text-[#222222] outline-none focus:border-[#1E4E79] disabled:opacity-60 md:min-h-0 md:w-12 md:px-1.5 md:py-0.5 md:text-[11px]"
          />
          <span className="text-[10px] font-mono-tabular text-[#78736A]">%</span>
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        disabled={disabled}
        aria-label={`${label} slider`}
        onChange={(e) => onChange(clampNumber(Number(e.target.value), min, max))}
        className="mt-1.5 h-6 w-full accent-[#1E4E79] cursor-pointer md:mt-1 md:h-auto"
      />
    </div>
  );
}

interface ThumbnailStudioControlsProps {
  /** Base photo data URL currently stored/selected */
  sourceDataUrl: string;
  /** Called when Remove Background produces a new 800px WebP */
  onCommit: (result: CompressedThumbnail) => Promise<void> | void;
  /** Live preview data URL while tweaking Tint / Recolor controls (null = show source) */
  onPreviewChange?: (previewUrl: string | null) => void;
  /** Reports pending tint/recolor options so the parent's Save button commits them */
  onOptionsChange?: (options: RecolorOptions) => void;
  /** Increment to reset pending tint/recolor controls after parent save */
  resetKey?: number;
  /** Whether to show the Tint / Recolor controls */
  showRecolor?: boolean;
  /** Keep Tint / Recolor open by default */
  defaultRecolorOpen?: boolean;
  disabled?: boolean;
}

export function ThumbnailStudioControls({
  sourceDataUrl,
  onCommit,
  onPreviewChange,
  onOptionsChange,
  resetKey = 0,
  showRecolor = true,
  defaultRecolorOpen = false,
  disabled = false,
}: ThumbnailStudioControlsProps) {
  const [bgFill, setBgFill] = useState<BgFillColor>('#FFFFFF');
  const [removingBg, setRemovingBg] = useState(false);
  const [bgProgress, setBgProgress] = useState<string | null>(null);
  const [toolError, setToolError] = useState<string | null>(null);

  const [recolorOpen, setRecolorOpen] = useState(defaultRecolorOpen);
  const [options, setOptions] = useState<RecolorOptions>(DEFAULT_RECOLOR_OPTIONS);
  const [customColorText, setCustomColorText] = useState('');

  const updateOptions = (
    updater: RecolorOptions | ((prev: RecolorOptions) => RecolorOptions)
  ) => {
    setOptions((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      onOptionsChange?.(next);
      return next;
    });
  };

  // Reset pending recolor tweaks whenever the underlying source image changes or parent saves
  useEffect(() => {
    setOptions(DEFAULT_RECOLOR_OPTIONS);
    setCustomColorText('');
    onOptionsChange?.(DEFAULT_RECOLOR_OPTIONS);
    onPreviewChange?.(null);
    setToolError(null);
  }, [sourceDataUrl, resetKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Generate lightweight live preview when Tint / Recolor controls change
  useEffect(() => {
    if (!showRecolor || !onPreviewChange) return;
    if (!hasRecolorChanges(options)) {
      onPreviewChange(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void renderRecolorPreviewUrl(sourceDataUrl, options)
        .then((url) => {
          if (!cancelled) onPreviewChange(url);
        })
        .catch(() => {
          if (!cancelled) onPreviewChange(null);
        });
    }, 60);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [sourceDataUrl, options, showRecolor, onPreviewChange]);

  const handleRemoveBg = async () => {
    setRemovingBg(true);
    setToolError(null);
    setBgProgress('Preparing model...');
    try {
      const result = await removePhotoBackground(sourceDataUrl, bgFill, (label) => {
        setBgProgress(label);
      });
      await onCommit(result);
      updateOptions(DEFAULT_RECOLOR_OPTIONS);
      setCustomColorText('');
      onPreviewChange?.(null);
    } catch (err) {
      setToolError(
        err instanceof Error
          ? err.message
          : 'Could not remove background in this browser.'
      );
    } finally {
      setRemovingBg(false);
      setBgProgress(null);
    }
  };

  const handleResetRecolor = () => {
    updateOptions(DEFAULT_RECOLOR_OPTIONS);
    setCustomColorText('');
    onPreviewChange?.(null);
    setToolError(null);
  };

  const isBusy = disabled || removingBg;
  const dirty = hasRecolorChanges(options);

  return (
    <div className="w-full space-y-2">
      {/* 1. In-Browser Remove Background */}
      <div className="rounded-lg border border-[#E5E1D8] bg-[#FAF9F6] p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5" role="group" aria-label="Background fill color">
            <span className="text-[11px] font-medium text-[#5F5B53]">BG</span>
            {(
              [
                ['#FFFFFF', 'White'],
                ['#F7F5F0', 'Cream'],
              ] as const
            ).map(([hex, label]) => (
              <button
                key={hex}
                type="button"
                disabled={isBusy}
                title={`${label} background (${hex})`}
                aria-label={`${label} background`}
                aria-pressed={bgFill === hex}
                onClick={() => setBgFill(hex)}
                className="flex min-h-[44px] min-w-[40px] items-center justify-center rounded-md cursor-pointer md:min-h-0 md:min-w-0"
              >
                <span
                  className={`h-7 w-7 rounded border transition-all md:h-5 md:w-5 ${
                    bgFill === hex
                      ? 'border-[#1E4E79] ring-2 ring-[#1E4E79]/30'
                      : 'border-[#C8C3B8] hover:border-[#222222]'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleRemoveBg()}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-[#D5CFC2] bg-white px-3 py-1.5 text-xs font-medium text-[#222222] transition-colors hover:border-[#1E4E79] hover:text-[#1E4E79] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer whitespace-nowrap md:min-h-[30px] md:px-2.5 md:py-1 md:text-[11px]"
          >
            {removingBg ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin text-[#1E4E79]" aria-hidden="true" />
                Working...
              </>
            ) : (
              <>
                <Eraser className="h-3 w-3" aria-hidden="true" />
                Remove Background
              </>
            )}
          </button>
        </div>

        {bgProgress && (
          <div className="flex items-center gap-1.5 text-[11px] text-[#1E4E79]" role="status">
            <Loader2 className="h-3 w-3 shrink-0 animate-spin" aria-hidden="true" />
            <span className="truncate">{bgProgress}</span>
          </div>
        )}
      </div>

      {/* 2. Collapsible Client-Side Canvas Tint / Recolor */}
      {showRecolor && (
        <div className="rounded-lg border border-[#E5E1D8] bg-[#FAF9F6] overflow-hidden">
          <button
            type="button"
            onClick={() => setRecolorOpen((open) => !open)}
            aria-expanded={recolorOpen}
            className="flex min-h-[44px] w-full items-center justify-between px-2.5 py-2 text-xs font-medium text-[#222222] hover:bg-[#F1EDE5] transition-colors cursor-pointer md:min-h-0 md:text-[11px]"
          >
            <span className="inline-flex items-center gap-1.5">
              <Palette className="h-3.5 w-3.5 text-[#1E4E79]" aria-hidden="true" />
              Tint / Recolor Thumbnail
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 text-[#5F5B53] transition-transform ${
                recolorOpen ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {recolorOpen && (
            <div className="space-y-2.5 border-t border-[#E5E1D8] p-2.5">
              {/* Top row: Color Tint label + Reset button in top right */}
              <div>
                <div className="flex items-center justify-between mb-1.5 gap-2">
                  <div className="min-w-0 flex items-center gap-1.5">
                    <span className="text-[11px] font-medium text-[#5F5B53] shrink-0">
                      Color Tint
                    </span>
                    {options.tintColor && (
                      <span className="text-[10px] font-mono-tabular text-[#78736A] truncate">
                        {options.tintFamily ? `${options.tintFamily} · ` : ''}
                        {hexToRgbLabel(options.tintColor)}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={isBusy || !dirty}
                    onClick={handleResetRecolor}
                    className={`inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors md:min-h-0 md:px-2 md:py-0.5 md:text-[11px] ${
                      dirty && !isBusy
                        ? 'bg-[#1E4E79]/10 text-[#1E4E79] hover:bg-[#1E4E79]/20 cursor-pointer'
                        : 'text-[#8F897F] cursor-not-allowed opacity-50'
                    }`}
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    Reset
                  </button>
                </div>

                <div className="flex flex-wrap gap-1 md:gap-1.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    title="No tint"
                    aria-label="No color tint"
                    aria-pressed={!options.tintColor}
                    onClick={() => {
                      setCustomColorText('');
                      updateOptions((prev) => ({
                        ...prev,
                        tintColor: null,
                        tintFamily: null,
                      }));
                    }}
                    className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full cursor-pointer md:min-h-0 md:min-w-0"
                  >
                    <span
                      className={`flex h-7 w-7 items-center justify-center rounded-full border text-xs font-bold md:h-5 md:w-5 md:text-[9px] ${
                        !options.tintColor
                          ? 'border-[#1E4E79] bg-white ring-2 ring-[#1E4E79]/30 text-[#1E4E79]'
                          : 'border-[#C8C3B8] bg-white text-[#78736A]'
                      }`}
                    >
                      ×
                    </span>
                  </button>
                  {COLOR_FAMILIES.map((cf) => {
                    const hex = COLOR_SWATCHES[cf];
                    const active = options.tintFamily === cf;
                    return (
                      <button
                        key={cf}
                        type="button"
                        disabled={isBusy}
                        title={cf}
                        aria-label={`Tint ${cf}`}
                        aria-pressed={active}
                        onClick={() => {
                          setCustomColorText(hex.toUpperCase());
                          updateOptions((prev) => ({
                            ...prev,
                            tintColor: hex,
                            tintFamily: cf,
                            tintStrength: prev.tintStrength > 0 ? prev.tintStrength : 0.6,
                          }));
                        }}
                        className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full cursor-pointer md:min-h-0 md:min-w-0"
                      >
                        <span
                          className={`h-7 w-7 rounded-full border capitalize transition-transform md:h-5 md:w-5 ${
                            active
                              ? 'scale-110 border-[#1E4E79] ring-2 ring-[#1E4E79]/35'
                              : 'border-black/15 hover:scale-105'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      </button>
                    );
                  })}
                </div>

                <div className="mt-2 flex items-center gap-2">
                  <label
                    className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md border border-[#C8C3B8] bg-white cursor-pointer hover:border-[#1E4E79] md:h-7 md:w-7"
                    title="Pick custom color (eyedropper / color picker)"
                  >
                    <input
                      type="color"
                      disabled={isBusy}
                      value={options.tintColor ?? '#1E4E79'}
                      aria-label="Pick custom tint color"
                      onChange={(e) => {
                        const hex = e.target.value.toUpperCase();
                        setCustomColorText(hex);
                        updateOptions((prev) => ({
                          ...prev,
                          tintColor: hex,
                          tintFamily: null,
                          tintStrength: prev.tintStrength > 0 ? prev.tintStrength : 0.6,
                        }));
                      }}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                    <span
                      className="h-7 w-7 rounded-sm border border-black/10 md:h-5 md:w-5"
                      style={{ backgroundColor: options.tintColor ?? '#FFFFFF' }}
                      aria-hidden="true"
                    />
                  </label>
                  <input
                    type="text"
                    disabled={isBusy}
                    value={customColorText}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomColorText(val);
                      if (!val.trim()) {
                        updateOptions((prev) => ({ ...prev, tintColor: null, tintFamily: null }));
                        return;
                      }
                      const parsed = parseCustomColorToHex(val);
                      if (parsed) {
                        updateOptions((prev) => ({
                          ...prev,
                          tintColor: parsed,
                          tintFamily: null,
                          tintStrength: prev.tintStrength > 0 ? prev.tintStrength : 0.6,
                        }));
                      }
                    }}
                    placeholder="Hex (#2C4B7A) or RGB (44, 75, 122)"
                    aria-label="Custom hex or RGB tint color"
                    className="min-h-[44px] min-w-0 flex-1 rounded-md border border-[#E5E1D8] bg-white px-2.5 py-2 text-xs font-mono-tabular text-[#222222] placeholder:text-[#8F897F] outline-none focus:border-[#1E4E79] md:min-h-0 md:px-2 md:py-1 md:text-[11px]"
                  />
                </div>
              </div>

              {options.tintColor && (
                <PercentControl
                  label="Tint Strength"
                  value={Math.round(options.tintStrength * 100)}
                  min={0}
                  max={100}
                  disabled={isBusy}
                  onChange={(pct) =>
                    updateOptions((prev) => ({
                      ...prev,
                      tintStrength: pct / 100,
                    }))
                  }
                />
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <PercentControl
                  label="Brightness"
                  value={options.brightness}
                  min={50}
                  max={180}
                  disabled={isBusy}
                  onChange={(pct) =>
                    updateOptions((prev) => ({
                      ...prev,
                      brightness: pct,
                    }))
                  }
                />

                <PercentControl
                  label="Contrast"
                  value={options.contrast}
                  min={50}
                  max={180}
                  disabled={isBusy}
                  onChange={(pct) =>
                    updateOptions((prev) => ({
                      ...prev,
                      contrast: pct,
                    }))
                  }
                />
              </div>
            </div>
          )}
        </div>
      )}

      {toolError && (
        <p className="rounded-lg bg-[#FEF3F2] px-2.5 py-1.5 text-[11px] text-[#B42318]">
          {toolError}
        </p>
      )}
    </div>
  );
}
