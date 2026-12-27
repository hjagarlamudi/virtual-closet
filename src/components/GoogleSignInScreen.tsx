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
    <div className="flex min-h-screen flex-col items-center justify-center bg-app px-4 py-10 text-primary">
      <div className="w-full max-w-md rounded-2xl border border-subtle bg-surface p-8 shadow-[0_8px_32px_rgba(0,0,0,0.12)]">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-surface-hover text-accent">
            <Shirt className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-primary">
              Virtual Closet
            </h1>
            <p className="text-xs text-secondary">Personal wardrobe &amp; outfit studio</p>
          </div>
        </div>

        <p className="mt-5 text-sm leading-relaxed text-secondary">
          Enter your owner passcode to unlock your private{' '}
          <span className="font-mono-tabular text-xs text-primary">VirtualCloset/</span>{' '}
          wardrobe on this device, or explore the sample closet in Demo Mode.
        </p>

        <ul className="mt-5 space-y-2.5 border-y border-subtle py-4 text-xs text-secondary">
          <li className="flex items-start gap-2.5">
            <FolderLock className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            <span>
              Syncs <span className="font-mono-tabular text-primary">profile.json</span>,{' '}
              <span className="font-mono-tabular text-primary">wardrobe.json</span>, and compressed garment photos with your Google Drive.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            <span>
              Unlock once per device — your session stays signed in via a secure cookie.
            </span>
          </li>
        </ul>

        {notice && (
          <p className="mt-4 rounded-lg bg-danger-bg px-3 py-2 text-xs text-danger-text" role="alert">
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
              className="h-11 w-full rounded-lg border border-strong bg-recessed px-3.5 text-sm text-primary placeholder:text-muted outline-none transition-colors focus:border-accent focus:bg-surface disabled:opacity-60"
            />
          </div>

          <button
            type="submit"
            disabled={isSigningIn || !passcode}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-accent-text transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:bg-disabled cursor-pointer"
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
            className="mt-2.5 flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-strong bg-recessed px-4 text-sm font-medium text-primary transition-colors hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
          >
            <Eye className="h-4 w-4" aria-hidden="true" />
            <span>Try Demo</span>
          </button>
        )}
      </div>
    </div>
  );
}
