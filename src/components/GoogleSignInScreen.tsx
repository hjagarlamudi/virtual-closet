import { useState } from 'react';
import { Eye, FolderLock, Loader2, Lock, ShieldCheck, Shirt } from 'lucide-react';

interface GoogleSignInScreenProps {
  onUnlock: (passcode: string) => void;
  onTryDemo?: () => void;
  isSigningIn: boolean;
  notice: string | null;
}

export function GoogleSignInScreen({
  onUnlock,
  onTryDemo,
  isSigningIn,
  notice,
}: GoogleSignInScreenProps) {
  const [passcode, setPasscode] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = passcode;
    if (!trimmed || isSigningIn) return;
    onUnlock(trimmed);
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F7F5F0] px-4 py-10 text-[#222222]">
      <div className="w-full max-w-md rounded-2xl border border-[#E5E1D8] bg-white p-8 shadow-[0_8px_32px_rgba(34,34,34,0.06)]">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F1EDE5] text-[#1E4E79]">
            <Shirt className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-[#222222]">
              Virtual Closet
            </h1>
            <p className="text-xs text-[#5F5B53]">Personal wardrobe &amp; outfit studio</p>
          </div>
        </div>

        <p className="mt-5 text-sm leading-relaxed text-[#4E4A43]">
          Enter your owner passcode to unlock your private{' '}
          <span className="font-mono-tabular text-xs text-[#222222]">VirtualCloset/</span>{' '}
          wardrobe on this device, or explore the sample closet in Demo Mode.
        </p>

        <ul className="mt-5 space-y-2.5 border-y border-[#EFEBE3] py-4 text-xs text-[#5F5B53]">
          <li className="flex items-start gap-2.5">
            <FolderLock className="mt-0.5 h-4 w-4 shrink-0 text-[#1E4E79]" aria-hidden="true" />
            <span>
              Syncs <span className="font-mono-tabular text-[#222222]">profile.json</span>,{' '}
              <span className="font-mono-tabular text-[#222222]">wardrobe.json</span>, and compressed garment photos with your Google Drive.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#1E4E79]" aria-hidden="true" />
            <span>
              Unlock once per device — your session stays signed in via a secure cookie.
            </span>
          </li>
        </ul>

        {notice && (
          <p className="mt-4 rounded-lg bg-[#FEF3F2] px-3 py-2 text-xs text-[#B42318]" role="alert">
            {notice}
          </p>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-3">
          <div>
            <label htmlFor="owner-passcode" className="sr-only">
              Owner passcode
            </label>
            <input
              id="owner-passcode"
              type="password"
              autoComplete="current-password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="Enter owner passcode"
              disabled={isSigningIn}
              className="h-11 w-full rounded-lg border border-[#D5CFC2] bg-[#FAF9F6] px-3.5 text-sm text-[#222222] placeholder:text-[#8F897F] outline-none transition-colors focus:border-[#1E4E79] focus:bg-white disabled:opacity-60"
            />
          </div>

          <button
            type="submit"
            disabled={isSigningIn || !passcode}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#1E4E79] px-4 text-sm font-medium text-white transition-colors hover:bg-[#173E61] disabled:cursor-not-allowed disabled:bg-[#C8C3B8] cursor-pointer"
          >
            {isSigningIn ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Unlocking closet...
              </>
            ) : (
              <>
                <Lock className="h-4 w-4" aria-hidden="true" />
                <span>Unlock My Closet</span>
              </>
            )}
          </button>
        </form>

        {onTryDemo && (
          <button
            type="button"
            onClick={onTryDemo}
            disabled={isSigningIn}
            className="mt-2.5 flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-[#D5CFC2] bg-[#FAF9F6] px-4 text-sm font-medium text-[#222222] transition-colors hover:border-[#1E4E79] hover:text-[#1E4E79] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
          >
            <Eye className="h-4 w-4" aria-hidden="true" />
            <span>Try Demo</span>
          </button>
        )}
      </div>
    </div>
  );
}
