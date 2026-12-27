import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="bottom-above-nav fixed left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2 rounded-lg border border-subtle bg-btn-primary px-3.5 py-2 text-xs font-medium text-btn-primary-text shadow-md"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-btn-primary-text/80" aria-hidden="true" />
      <span className="truncate">Offline — viewing cached VirtualCloset/ data</span>
    </div>
  );
}
