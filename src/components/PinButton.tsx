import { Pin } from 'lucide-react';

interface PinButtonProps {
  pinned: boolean;
  onToggle: () => void;
  label: string;
  size?: 'card' | 'sm';
  className?: string;
}

export function PinButton({
  pinned,
  onToggle,
  label,
  size = 'card',
  className = '',
}: PinButtonProps) {
  const sizeClasses =
    size === 'sm'
      ? 'h-8 w-8 md:h-7 md:w-7 rounded-lg'
      : 'h-10 w-10 md:h-7 md:w-7 rounded-md';

  const stateClasses = pinned
    ? 'border-accent bg-accent text-accent-text shadow-sm hover:bg-accent-hover'
    : 'border-subtle bg-surface/90 text-secondary opacity-90 shadow-sm hover:border-strong hover:bg-surface hover:text-primary';

  return (
    <button
      type="button"
      aria-pressed={pinned}
      aria-label={pinned ? `Unpin ${label}` : `Pin ${label}`}
      title={pinned ? 'Pinned — click to unlock' : 'Pin piece to lock before regenerating'}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle();
      }}
      className={`inline-flex shrink-0 items-center justify-center border transition-colors cursor-pointer ${sizeClasses} ${stateClasses} ${className}`}
    >
      <Pin
        className={`transition-transform ${size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4 md:h-3.5 md:w-3.5'} ${
          pinned ? 'fill-current rotate-0' : '-rotate-45'
        }`}
        aria-hidden="true"
      />
    </button>
  );
}
