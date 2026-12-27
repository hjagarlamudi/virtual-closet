import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Palette } from 'lucide-react';
import {
  DARK_THEMES,
  getThemeMeta,
  LIGHT_THEMES,
  type ThemeId,
  type ThemeOption,
} from '../lib/theme';

interface ThemeDropdownProps {
  theme: ThemeId;
  onSelectTheme: (next: ThemeId) => void;
}

export function ThemeDropdown({ theme, onSelectTheme }: ThemeDropdownProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const activeMeta = getThemeMeta(theme);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const renderGroup = (label: string, items: ThemeOption[]) => (
    <div>
      <p className="px-2.5 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
        {label}
      </p>
      <div className="space-y-0.5">
        {items.map((opt) => {
          const selected = opt.id === theme;
          return (
            <button
              key={opt.id}
              type="button"
              role="menuitemradio"
              aria-checked={selected}
              onClick={() => {
                onSelectTheme(opt.id);
                setOpen(false);
              }}
              className={`flex min-h-[40px] w-full items-center justify-between gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition-colors cursor-pointer md:min-h-[34px] ${
                selected
                  ? 'bg-active text-primary'
                  : 'text-secondary hover:bg-surface-hover hover:text-primary'
              }`}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-strong"
                  style={{ backgroundColor: opt.swatchBg }}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: opt.swatch }}
                  />
                </span>
                <span className="truncate">{opt.name}</span>
              </span>
              {selected && <Check className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Theme: ${activeMeta.name}. Change theme`}
        title={`Theme: ${activeMeta.name}`}
        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-strong bg-surface px-2 py-1.5 text-xs font-medium text-primary transition-colors hover:border-primary hover:bg-surface-hover whitespace-nowrap shrink-0 cursor-pointer md:min-h-[34px] md:px-2.5"
      >
        <span
          aria-hidden="true"
          className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-strong"
          style={{ backgroundColor: activeMeta.swatchBg }}
        >
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: activeMeta.swatch }}
          />
        </span>
        <Palette className="h-3.5 w-3.5 text-secondary sm:hidden" aria-hidden="true" />
        <span className="hidden lg:inline">{activeMeta.name}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-secondary transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Color theme"
          className="animate-fade-settle absolute right-0 z-50 mt-2 max-h-[75dvh] w-52 overflow-y-auto rounded-xl border border-subtle bg-surface p-1.5 shadow-xl"
        >
          {renderGroup('Light', LIGHT_THEMES)}
          <div className="my-1.5 border-t border-subtle" />
          {renderGroup('Dark', DARK_THEMES)}
        </div>
      )}
    </div>
  );
}
