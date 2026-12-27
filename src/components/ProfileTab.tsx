import { useEffect, useRef, useState } from 'react';
import { Camera, Check, Download, ImagePlus, LogOut, Trash2, User, X } from 'lucide-react';
import { formatKilobytes, processCapturedPhoto } from '../lib/imagePipeline';
import { cacheBustUrl } from '../lib/storage';
import type { ProfileData, WardrobeData } from '../types/closet';
import { PWAInstallButton } from './PWAInstallButton';

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

interface ProfileTabProps {
  profile: ProfileData;
  wardrobe: WardrobeData;
  images: Record<string, string>;
  imageVersions?: Record<string, number>;
  imageCacheBustVersion?: number;
  userEmail: string | null;
  syncStatus: SyncStatus;
  onSaveProfile: (next: ProfileData) => void;
  onUploadReferencePhoto: (slot: 'front' | 'side', dataUrl: string) => Promise<string>;
  onRemoveReferencePhoto: (slot: 'front' | 'side') => Promise<void>;
  onSignOut: () => void;
  onClearAllData: () => Promise<void>;
  demoMode?: boolean;
}

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

export function ProfileTab({
  profile,
  wardrobe,
  images,
  imageVersions = {},
  imageCacheBustVersion = 0,
  userEmail,
  syncStatus,
  onSaveProfile,
  onUploadReferencePhoto,
  onRemoveReferencePhoto,
  onSignOut,
  onClearAllData,
  demoMode = false,
}: ProfileTabProps) {
  const [draft, setDraft] = useState<ProfileData>(profile);
  const [dirty, setDirty] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [photoBusy, setPhotoBusy] = useState<'front' | 'side' | null>(null);
  const [photoBusyLabel, setPhotoBusyLabel] = useState<string>('Uploading...');
  const [photoMeta, setPhotoMeta] = useState<Record<'front' | 'side', string | null>>({
    front: null,
    side: null,
  });
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [pendingPhotoDelete, setPendingPhotoDelete] = useState<'front' | 'side' | null>(null);
  const [clearStep, setClearStep] = useState<0 | 1 | 2>(0);
  const [clearConfirmText, setClearConfirmText] = useState('');
  const [clearingAll, setClearingAll] = useState(false);
  const [clearError, setClearError] = useState<string | null>(null);
  const [dismissedOpen, setDismissedOpen] = useState(false);

  const frontCameraInputRef = useRef<HTMLInputElement>(null);
  const frontGalleryInputRef = useRef<HTMLInputElement>(null);
  const sideCameraInputRef = useRef<HTMLInputElement>(null);
  const sideGalleryInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(profile);
    setDirty(false);
  }, [profile]);

  const updateBodyField = (key: keyof ProfileData['body'], raw: string) => {
    setDraft((prev) => ({
      ...prev,
      body: { ...prev.body, [key]: parseOptionalNumber(raw) },
    }));
    setDirty(true);
    setSavedNotice(false);
  };

  const updateSizingField = (
    key: keyof ProfileData['sizing_targets'],
    raw: string,
    numeric = false
  ) => {
    setDraft((prev) => ({
      ...prev,
      sizing_targets: {
        ...prev.sizing_targets,
        [key]: numeric ? parseOptionalNumber(raw) : raw,
      },
    }));
    setDirty(true);
    setSavedNotice(false);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveProfile(draft);
    setDirty(false);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2400);
  };

  const handleReferencePhoto = async (slot: 'front' | 'side', file: File | undefined) => {
    if (!file) return;
    setPhotoBusy(slot);
    setPhotoBusyLabel('Saving to Drive...');
    setPhotoError(null);
    try {
      const processed = await processCapturedPhoto(file);
      await onUploadReferencePhoto(slot, processed.compressedDataUrl);
      setPhotoMeta((prev) => ({
        ...prev,
        [slot]: `body_${slot}.webp · ${formatKilobytes(processed.compressedBytes)}`,
      }));
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Unable to save photo to Google Drive.');
    } finally {
      setPhotoBusy(null);
    }
  };

  const confirmRemovePhoto = async () => {
    const slot = pendingPhotoDelete;
    if (!slot) return;
    setPendingPhotoDelete(null);
    setPhotoBusy(slot);
    setPhotoBusyLabel('Removing...');
    setPhotoError(null);
    try {
      await onRemoveReferencePhoto(slot);
      setPhotoMeta((prev) => ({ ...prev, [slot]: null }));
    } catch (err) {
      setPhotoError(
        err instanceof Error ? err.message : 'Unable to remove photo from Google Drive.'
      );
    } finally {
      setPhotoBusy(null);
    }
  };

  const handleExportJson = (filename: string, data: unknown) => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const frontFileId = draft.reference_images.front_file_id;
  const sideFileId = draft.reference_images.side_file_id;
  const frontVersion = frontFileId
    ? imageVersions[frontFileId] ?? imageCacheBustVersion
    : imageCacheBustVersion;
  const sideVersion = sideFileId
    ? imageVersions[sideFileId] ?? imageCacheBustVersion
    : imageCacheBustVersion;
  const frontSrc = frontFileId ? cacheBustUrl(images[frontFileId] ?? null, frontVersion) : null;
  const sideSrc = sideFileId ? cacheBustUrl(images[sideFileId] ?? null, sideVersion) : null;

  return (
    <form
      onSubmit={handleSave}
      className="mx-auto flex w-full max-w-6xl flex-col px-4 py-5 sm:px-6 lg:h-[calc(100vh-64px)] lg:overflow-hidden lg:px-8 lg:py-6"
    >
      <div className="grid flex-1 grid-cols-1 gap-6 lg:min-h-0 lg:grid-cols-12 lg:items-stretch">
        {/* Left: Measurements, Backup, and Save Changes */}
        <div className="flex flex-col justify-between gap-5 rounded-xl border border-[#E5E1D8] bg-white p-5 lg:col-span-7">
          <div className="space-y-5">
            <section>
              <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
                <h2 className="text-base font-semibold text-[#222222]">
                  Body Basics &amp; Sizing Targets
                </h2>
                <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
                  {savedNotice && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#1E4E79]">
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      {syncStatus === 'syncing'
                        ? 'Syncing...'
                        : syncStatus === 'synced'
                          ? 'Saved to Drive'
                          : 'Saved locally'}
                    </span>
                  )}
                  <button
                    type="submit"
                    disabled={!dirty}
                    className="min-h-[44px] rounded-lg bg-[#1E4E79] px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#173E61] disabled:cursor-not-allowed disabled:bg-[#C8C3B8] whitespace-nowrap cursor-pointer md:min-h-[38px]"
                  >
                    Save Changes
                  </button>
                </div>
              </div>

              <div className="mt-3.5 grid grid-cols-2 gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="block text-xs font-medium text-[#5F5B53]">Height (in)</span>
                  <input
                    type="number"
                    step="0.5"
                    inputMode="decimal"
                    value={draft.body.height_in ?? ''}
                    onChange={(e) => updateBodyField('height_in', e.target.value)}
                    placeholder="70"
                    className="mt-1 w-full rounded-lg border border-[#E5E1D8] bg-[#FAF9F6] px-3 py-2 text-sm text-[#222222] font-mono-tabular outline-none transition-colors focus:border-[#1E4E79] focus:bg-white"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-[#5F5B53]">Weight (lbs)</span>
                  <input
                    type="number"
                    step="1"
                    inputMode="numeric"
                    value={draft.body.weight_lbs ?? ''}
                    onChange={(e) => updateBodyField('weight_lbs', e.target.value)}
                    placeholder="168"
                    className="mt-1 w-full rounded-lg border border-[#E5E1D8] bg-[#FAF9F6] px-3 py-2 text-sm text-[#222222] font-mono-tabular outline-none transition-colors focus:border-[#1E4E79] focus:bg-white"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-[#5F5B53]">Top Size</span>
                  <select
                    value={draft.sizing_targets.top_size}
                    onChange={(e) => updateSizingField('top_size', e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E5E1D8] bg-[#FAF9F6] px-3 py-2 text-sm text-[#222222] outline-none transition-colors focus:border-[#1E4E79] focus:bg-white"
                  >
                    {['XS', 'S', 'M', 'L', 'XL', 'XXL'].map((sz) => (
                      <option key={sz} value={sz}>
                        {sz}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-[#5F5B53]">Bottom Waist</span>
                  <input
                    type="number"
                    step="1"
                    inputMode="numeric"
                    value={draft.sizing_targets.bottom_waist ?? ''}
                    onChange={(e) => updateSizingField('bottom_waist', e.target.value, true)}
                    placeholder="34"
                    className="mt-1 w-full rounded-lg border border-[#E5E1D8] bg-[#FAF9F6] px-3 py-2 text-sm text-[#222222] font-mono-tabular outline-none transition-colors focus:border-[#1E4E79] focus:bg-white"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-[#5F5B53]">Bottom Inseam</span>
                  <input
                    type="number"
                    step="1"
                    inputMode="numeric"
                    value={draft.sizing_targets.bottom_inseam ?? ''}
                    onChange={(e) => updateSizingField('bottom_inseam', e.target.value, true)}
                    placeholder="32"
                    className="mt-1 w-full rounded-lg border border-[#E5E1D8] bg-[#FAF9F6] px-3 py-2 text-sm text-[#222222] font-mono-tabular outline-none transition-colors focus:border-[#1E4E79] focus:bg-white"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-[#5F5B53]">Shoe Size</span>
                  <input
                    type="text"
                    value={draft.sizing_targets.shoe_size ?? ''}
                    onChange={(e) => updateSizingField('shoe_size', e.target.value)}
                    placeholder="10"
                    className="mt-1 w-full rounded-lg border border-[#E5E1D8] bg-[#FAF9F6] px-3 py-2 text-sm text-[#222222] font-mono-tabular outline-none transition-colors focus:border-[#1E4E79] focus:bg-white"
                  />
                </label>
              </div>
            </section>

            <section className="border-t border-[#EFEBE3] pt-4">
              <h2 className="text-base font-semibold text-[#222222]">Optional Tape Measurements</h2>

              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {(
                  [
                    ['chest_in', 'Chest (in)', '39.5'],
                    ['shoulders_in', 'Shoulders (in)', '17.75'],
                    ['natural_waist_in', 'Natural Waist (in)', '33'],
                    ['pant_waist_in', 'Pant Waist (in)', '34'],
                    ['hip_in', 'Hip (in)', '39'],
                    ['inseam_in', 'Inseam (in)', '32'],
                  ] as const
                ).map(([field, label, placeholder]) => (
                  <label key={field} className="block">
                    <span className="block text-xs font-medium text-[#5F5B53]">{label}</span>
                    <input
                      type="number"
                      step="0.25"
                      inputMode="decimal"
                      value={draft.body[field] ?? ''}
                      onChange={(e) => updateBodyField(field, e.target.value)}
                      placeholder={placeholder}
                      className="mt-1 w-full rounded-lg border border-[#E5E1D8] bg-[#FAF9F6] px-3 py-2 text-sm text-[#222222] font-mono-tabular outline-none transition-colors focus:border-[#1E4E79] focus:bg-white"
                    />
                  </label>
                ))}
              </div>
            </section>
          </div>

          <section className="border-t border-[#EFEBE3] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="max-w-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-semibold text-[#222222]">
                    Google Drive Sync &amp; Backup
                  </h2>
                  {demoMode && (
                    <span className="text-[11px] font-medium text-[#78736A]">
                      · Not available in Demo Mode
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-[#5F5B53]">
                  {demoMode
                    ? 'Edits stay in memory for this session and are never saved to Google Drive or browser storage. Export profile.json or wardrobe.json anytime.'
                    : 'Your profile and wardrobe sync directly to your VirtualCloset/ Google Drive folder with local caching for speed. Export profile.json or wardrobe.json anytime as optional backups.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleExportJson('profile.json', draft)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#D5CFC2] bg-white px-3 py-1.5 text-xs font-medium text-[#222222] transition-colors hover:border-[#222222] cursor-pointer md:min-h-[38px]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  profile.json
                </button>
                <button
                  type="button"
                  onClick={() => handleExportJson('wardrobe.json', wardrobe)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#D5CFC2] bg-white px-3 py-1.5 text-xs font-medium text-[#222222] transition-colors hover:border-[#222222] cursor-pointer md:min-h-[38px]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  wardrobe.json
                </button>
                <PWAInstallButton variant="inline" />
              </div>
            </div>
          </section>
        </div>

        {/* Right: Reference Photos (Front & Side) + Account + Pop-out Dismissed */}
        <aside className="flex flex-col justify-between rounded-xl border border-[#E5E1D8] bg-white p-5 lg:col-span-5">
          <div>
            <h2 className="text-base font-semibold text-[#222222]">Reference Photos</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#5F5B53]">
              Capture straight-on front and side photos in neutral lighting. Files are saved as compressed WebP images in your Google Drive (VirtualCloset/profile_images/).
            </p>

            {photoError && (
              <p className="mt-2.5 rounded-lg bg-[#FEF3F2] px-3 py-2 text-xs text-[#B42318]">
                {photoError}
              </p>
            )}

            <div className="mt-4 grid grid-cols-2 gap-3.5">
              {(
                [
                  {
                    slot: 'front' as const,
                    title: 'Front View',
                    filename: 'body_front.webp',
                    src: frontSrc,
                    version: frontVersion,
                    cameraRef: frontCameraInputRef,
                    galleryRef: frontGalleryInputRef,
                  },
                  {
                    slot: 'side' as const,
                    title: 'Side View',
                    filename: 'body_side.webp',
                    src: sideSrc,
                    version: sideVersion,
                    cameraRef: sideCameraInputRef,
                    galleryRef: sideGalleryInputRef,
                  },
                ]
              ).map(({ slot, title, filename, src, version, cameraRef, galleryRef }) => (
                <div key={slot} className="flex flex-col">
                  <div className="relative aspect-[3/4] max-h-[300px] w-full overflow-hidden rounded-lg border border-[#E5E1D8] bg-[#F1EDE5]">
                    {src ? (
                      <img
                        key={`${slot}_${src}_${version}`}
                        src={src}
                        alt={`${title} reference`}
                        className="h-full w-full object-cover object-top"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center p-4 text-center">
                        <User className="h-8 w-8 text-[#B5AFA4]" strokeWidth={1.5} aria-hidden="true" />
                        <span className="mt-2 text-xs font-medium text-[#5F5B53]">{title}</span>
                        <span className="mt-0.5 text-[11px] font-mono-tabular text-[#78736A]">
                          {filename}
                        </span>
                      </div>
                    )}
                    {photoBusy === slot && (
                      <div className="absolute inset-0 flex items-center justify-center bg-[#F7F5F0]/80 text-xs font-medium text-[#222222]">
                        {photoBusyLabel}
                      </div>
                    )}
                  </div>

                  <input
                    ref={cameraRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      void handleReferencePhoto(slot, f);
                    }}
                  />
                  <input
                    ref={galleryRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      void handleReferencePhoto(slot, f);
                    }}
                  />

                  <div className="mt-2 flex flex-col gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => cameraRef.current?.click()}
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#D5CFC2] bg-white px-2.5 py-1.5 text-xs font-medium text-[#222222] transition-colors hover:border-[#222222] cursor-pointer whitespace-nowrap md:min-h-[38px]"
                      >
                        <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                        Take Photo
                      </button>
                      <button
                        type="button"
                        onClick={() => galleryRef.current?.click()}
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#D5CFC2] bg-white px-2.5 py-1.5 text-xs font-medium text-[#222222] transition-colors hover:border-[#222222] cursor-pointer whitespace-nowrap md:min-h-[38px]"
                      >
                        <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                        Upload from Gallery
                      </button>
                    </div>
                    {src && (
                      <button
                        type="button"
                        onClick={() => setPendingPhotoDelete(slot)}
                        className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg px-2 text-xs font-medium text-[#B42318] transition-colors hover:bg-[#FEF3F2] cursor-pointer md:min-h-[34px]"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  {photoMeta[slot] && (
                    <span className="mt-1 text-[11px] font-mono-tabular text-[#78736A]">
                      {photoMeta[slot]}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4 space-y-3 border-t border-[#EFEBE3] pt-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-semibold text-[#222222]">Dismissed Recommendations</h3>
                <p className="mt-0.5 text-[11px] text-[#78736A]">
                  {draft.dismissed_recommendations.length}{' '}
                  {draft.dismissed_recommendations.length === 1 ? 'item' : 'items'} hidden from Discover.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDismissedOpen(true)}
                className="min-h-[44px] shrink-0 rounded-lg border border-[#D5CFC2] bg-white px-3 py-1.5 text-xs font-medium text-[#222222] transition-colors hover:border-[#222222] cursor-pointer whitespace-nowrap md:min-h-[38px]"
              >
                Manage ({draft.dismissed_recommendations.length})
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-[#EFEBE3] pt-3">
              <div className="min-w-0">
                <h3 className="text-xs font-semibold text-[#222222]">
                  {demoMode ? 'Demo Session' : 'Google Account'}
                </h3>
                <p className="mt-0.5 truncate text-[11px] text-[#78736A]">
                  {demoMode ? 'Local sandbox (no sign-in required)' : userEmail ?? 'Connected to Google Drive'}
                </p>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-[#D5CFC2] bg-white px-3 py-1 text-xs font-medium text-[#222222] transition-colors hover:border-[#222222] cursor-pointer whitespace-nowrap md:min-h-[34px]"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                {demoMode ? 'Exit Demo' : 'Sign out'}
              </button>
            </div>

            <div className="border-t border-[#EFEBE3] pt-3">
              <button
                type="button"
                disabled={demoMode}
                title={demoMode ? 'Not available in Demo Mode' : undefined}
                onClick={() => {
                  if (demoMode) return;
                  setClearError(null);
                  setClearConfirmText('');
                  setClearStep(1);
                }}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#B42318] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#912018] disabled:cursor-not-allowed disabled:bg-[#C8C3B8] cursor-pointer md:min-h-[38px]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Clear All Data
              </button>
              {demoMode && (
                <p className="mt-1 text-center text-[11px] text-[#78736A]">
                  Not available in Demo Mode
                </p>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Pop-out Dismissed Recommendations Modal */}
      {dismissedOpen && (
        <div
          className="pb-modal-safe fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#222222]/40 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dismissed-modal-title"
        >
          <div className="flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-xl border border-[#E5E1D8] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E5E1D8] px-5 py-4">
              <h2 id="dismissed-modal-title" className="font-display text-lg font-medium text-[#222222]">
                Dismissed Recommendations
              </h2>
              <button
                type="button"
                onClick={() => setDismissedOpen(false)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#5F5B53] hover:bg-[#F1EDE5] hover:text-[#222222] cursor-pointer md:h-9 md:w-9"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4">
              {draft.dismissed_recommendations.length === 0 ? (
                <p className="py-8 text-center text-sm text-[#78736A]">
                  No dismissed recommendations.
                </p>
              ) : (
                <ul className="divide-y divide-[#EFEBE3]">
                  {draft.dismissed_recommendations.map((rec) => (
                    <li
                      key={rec.id}
                      className="flex items-center justify-between gap-3 py-3 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-[#222222]">{rec.label}</p>
                        <p className="text-xs text-[#78736A]">{rec.reason}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const next: ProfileData = {
                            ...draft,
                            dismissed_recommendations: draft.dismissed_recommendations.filter(
                              (d) => d.id !== rec.id
                            ),
                          };
                          setDraft(next);
                          onSaveProfile(next);
                        }}
                        className="inline-flex min-h-[44px] shrink-0 items-center px-2 text-xs font-medium text-[#1E4E79] hover:underline cursor-pointer md:min-h-0 md:px-0"
                      >
                        Restore
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-[#E5E1D8] bg-[#FAF9F6] px-5 py-3">
              {draft.dismissed_recommendations.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    const next: ProfileData = { ...draft, dismissed_recommendations: [] };
                    setDraft(next);
                    onSaveProfile(next);
                  }}
                  className="inline-flex min-h-[44px] items-center text-xs font-medium text-[#B42318] hover:underline cursor-pointer md:min-h-0"
                >
                  Clear All
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setDismissedOpen(false)}
                className="min-h-[44px] rounded-lg bg-[#222222] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#3A3A3A] cursor-pointer md:min-h-[38px]"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Confirm Reference Photo Removal Modal */}
      {pendingPhotoDelete && (
        <div
          className="pb-modal-safe fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-[#222222]/45 p-4 backdrop-blur-[2px]"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="remove-photo-confirm-title"
        >
          <div className="max-h-[85dvh] w-full max-w-sm overflow-y-auto rounded-xl border border-[#E5E1D8] bg-white p-6 shadow-xl">
            <h3
              id="remove-photo-confirm-title"
              className="font-display text-lg font-medium text-[#222222]"
            >
              Remove {pendingPhotoDelete === 'front' ? 'Front' : 'Side'} View photo?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#5F5B53]">
              This permanently removes{' '}
              <span className="font-mono-tabular text-xs text-[#222222]">
                body_{pendingPhotoDelete}.webp
              </span>{' '}
              from your{' '}
              <span className="font-mono-tabular text-xs text-[#222222]">
                VirtualCloset/profile_images/
              </span>{' '}
              Google Drive folder and local cache.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingPhotoDelete(null)}
                className="min-h-[44px] rounded-lg px-4 py-2 text-sm font-medium text-[#5F5B53] hover:bg-[#F1EDE5] hover:text-[#222222] cursor-pointer md:min-h-[42px]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmRemovePhoto()}
                className="min-h-[44px] rounded-lg bg-[#B42318] px-4 py-2 text-sm font-medium text-white hover:bg-[#912018] cursor-pointer md:min-h-[42px]"
              >
                Remove Photo
              </button>
            </div>
          </div>
        </div>
      )}
      {/* 2-Step Clear All Data Confirmation Modal */}
      {clearStep > 0 && (
        <div
          className="pb-modal-safe fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-[#222222]/50 p-4 backdrop-blur-[2px]"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="clear-all-confirm-title"
        >
          <div className="max-h-[85dvh] w-full max-w-sm overflow-y-auto rounded-xl border border-[#E5E1D8] bg-white p-6 shadow-xl">
            {clearStep === 1 ? (
              <>
                <h3
                  id="clear-all-confirm-title"
                  className="font-display text-lg font-medium text-[#222222]"
                >
                  Clear all Virtual Closet data?
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#5F5B53]">
                  This will permanently delete all {wardrobe.items.length} wardrobe{' '}
                  {wardrobe.items.length === 1 ? 'item' : 'items'}, your reference photos, body measurements, wishlist, and dismissed recommendations from your{' '}
                  <span className="font-mono-tabular text-xs text-[#222222]">VirtualCloset/</span>{' '}
                  Google Drive folder and local cache.
                </p>
                <div className="mt-5 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setClearStep(0)}
                    className="min-h-[44px] rounded-lg px-4 py-2 text-sm font-medium text-[#5F5B53] hover:bg-[#F1EDE5] hover:text-[#222222] cursor-pointer md:min-h-[42px]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => setClearStep(2)}
                    className="min-h-[44px] rounded-lg bg-[#B42318] px-4 py-2 text-sm font-medium text-white hover:bg-[#912018] cursor-pointer md:min-h-[42px]"
                  >
                    Continue
                  </button>
                </div>
              </>
            ) : (
              <>
                <h3
                  id="clear-all-confirm-title"
                  className="font-display text-lg font-medium text-[#B42318]"
                >
                  Final confirmation
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#5F5B53]">
                  This cannot be undone. Type{' '}
                  <strong className="font-mono-tabular text-[#222222]">DELETE</strong> below to permanently wipe your closet and profile.
                </p>
                <input
                  type="text"
                  autoFocus
                  value={clearConfirmText}
                  onChange={(e) => setClearConfirmText(e.target.value)}
                  placeholder="Type DELETE"
                  aria-label="Type DELETE to confirm"
                  className="mt-3 min-h-[44px] w-full rounded-lg border border-[#D5CFC2] bg-[#FAF9F6] px-3 py-2 text-sm font-mono-tabular text-[#222222] outline-none focus:border-[#B42318] focus:bg-white md:min-h-0"
                />
                {clearError && (
                  <p className="mt-2 rounded-lg bg-[#FEF3F2] px-3 py-2 text-xs text-[#B42318]">
                    {clearError}
                  </p>
                )}
                <div className="mt-5 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    disabled={clearingAll}
                    onClick={() => {
                      setClearStep(1);
                      setClearConfirmText('');
                    }}
                    className="min-h-[44px] rounded-lg px-4 py-2 text-sm font-medium text-[#5F5B53] hover:bg-[#F1EDE5] hover:text-[#222222] disabled:opacity-50 cursor-pointer md:min-h-[42px]"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={clearConfirmText.trim() !== 'DELETE' || clearingAll}
                    onClick={async () => {
                      setClearingAll(true);
                      setClearError(null);
                      try {
                        await onClearAllData();
                        setClearStep(0);
                        setClearConfirmText('');
                        setPhotoMeta({ front: null, side: null });
                      } catch (err) {
                        setClearError(
                          err instanceof Error ? err.message : 'Could not clear all data.'
                        );
                      } finally {
                        setClearingAll(false);
                      }
                    }}
                    className="min-h-[44px] rounded-lg bg-[#B42318] px-4 py-2 text-sm font-medium text-white hover:bg-[#912018] disabled:cursor-not-allowed disabled:bg-[#D5CFC2] cursor-pointer md:min-h-[42px]"
                  >
                    {clearingAll ? 'Clearing...' : 'Permanently Clear'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </form>
  );
}
