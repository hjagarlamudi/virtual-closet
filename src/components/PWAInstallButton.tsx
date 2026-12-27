import { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'inline';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          variant === 'header'
            ? 'inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#D5CFC2] bg-white px-3 py-1.5 text-xs font-medium text-[#222222] transition-colors hover:border-[#222222] whitespace-nowrap shrink-0 cursor-pointer md:min-h-0'
            : 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#1E4E79] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#173E61] whitespace-nowrap cursor-pointer'
        }
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'header'
              ? 'inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#D5CFC2] bg-white px-3 py-1.5 text-xs font-medium text-[#222222] transition-colors hover:border-[#222222] whitespace-nowrap shrink-0 cursor-pointer md:min-h-0'
              : 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#D5CFC2] bg-white px-4 py-2.5 text-sm font-medium text-[#222222] transition-colors hover:border-[#222222] whitespace-nowrap cursor-pointer'
          }
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Install on iOS
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#222222]/40 p-4 pb-modal-safe backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="max-h-[85dvh] w-full max-w-sm overflow-y-auto rounded-xl border border-[#E5E1D8] bg-white p-6 shadow-lg">
              <div className="flex items-start justify-between gap-4">
                <h3 id="ios-install-title" className="font-display text-lg font-medium text-[#222222]">
                  Add to Home Screen
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#5F5B53] hover:bg-[#F1EDE5] hover:text-[#222222] cursor-pointer md:h-8 md:w-8"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#5F5B53]">
                1. Tap the <strong className="text-[#222222]">Share</strong> button in Safari&apos;s toolbar.
                <br />
                2. Scroll down and tap <strong className="text-[#222222]">Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-lg bg-[#222222] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#383838] cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
