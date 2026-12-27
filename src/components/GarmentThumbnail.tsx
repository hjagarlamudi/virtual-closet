import { memo, useEffect, useMemo, useState } from 'react';
import { COLOR_SWATCHES, type Category, type ColorFamily } from '../types/closet';
import { cacheBustUrl } from '../lib/storage';

interface GarmentThumbnailProps {
  src: string | null;
  alt: string;
  category: Category;
  subType: string;
  colorFamily: ColorFamily;
  className?: string;
  compact?: boolean;
  version?: number | string;
}

function CategoryIllustration({
  category,
  subType,
  colorFamily,
  compact = false,
}: {
  category: Category;
  subType: string;
  colorFamily: ColorFamily;
  compact?: boolean;
}) {
  const fill = COLOR_SWATCHES[colorFamily] ?? '#5F5B53';
  const stroke = colorFamily === 'white' ? '#B9B2A6' : 'rgba(255,255,255,0.22)';
  const label = subType.toLowerCase();

  return (
    <div
      className={`flex h-full w-full flex-col items-center justify-center bg-surface-hover select-none ${
        compact ? 'p-1' : 'p-3'
      }`}
    >
      <svg
        viewBox="12 10 96 100"
        preserveAspectRatio="xMidYMid meet"
        className={
          compact
            ? 'h-full w-full drop-shadow-[0_4px_8px_rgba(34,34,34,0.08)]'
            : 'min-h-0 w-full flex-1 max-w-[90%] drop-shadow-[0_8px_14px_rgba(34,34,34,0.09)]'
        }
        fill="none"
        aria-hidden="true"
      >
        {category === 'headwear' && (
          <>
            <path
              d="M24 66c0-20 16-34 36-34s36 14 36 34v6H24v-6Z"
              fill={fill}
              stroke={stroke}
              strokeWidth="1.5"
            />
            <path
              d="M22 72h76c4 0 8 4 8 8-14 3-30 5-46 5s-32-2-46-5c0-4 4-8 8-8Z"
              fill={fill}
              stroke={stroke}
              strokeWidth="1.5"
            />
            <path d="M60 32c-4 10-6 22-6 40" stroke={stroke} strokeWidth="1.5" />
            <path d="M60 32c4 10 6 22 6 40" stroke={stroke} strokeWidth="1.5" />
          </>
        )}

        {category === 'accessories' && label.includes('belt') && (
          <>
            <ellipse cx="60" cy="60" rx="38" ry="20" stroke={fill} strokeWidth="11" />
            <ellipse cx="60" cy="60" rx="38" ry="20" stroke={stroke} strokeWidth="1" />
            <rect
              x="46"
              y="69"
              width="28"
              height="18"
              rx="3"
              fill="#B9A482"
              stroke="#6E5A3E"
              strokeWidth="2"
            />
            <line x1="60" y1="69" x2="60" y2="87" stroke="#6E5A3E" strokeWidth="2.5" />
          </>
        )}

        {category === 'accessories' && !label.includes('belt') && (
          <>
            <circle cx="60" cy="60" r="26" fill={fill} stroke={stroke} strokeWidth="2" />
            <rect x="52" y="16" width="16" height="20" rx="2" fill={fill} />
            <rect x="52" y="84" width="16" height="20" rx="2" fill={fill} />
            <circle cx="60" cy="60" r="19" fill="#FAF8F4" />
            <line x1="60" y1="60" x2="60" y2="48" stroke="#222222" strokeWidth="2.5" strokeLinecap="round" />
            <line x1="60" y1="60" x2="70" y2="63" stroke="#222222" strokeWidth="2" strokeLinecap="round" />
          </>
        )}

        {category === 'tops' && label.includes('tank') && (
          <path
            d="M42 22h8l4 14c2 6 10 6 12 0l4-14h8l4 24v50H38V46l4-24Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        )}

        {category === 'tops' &&
          (label.includes('long sleeve') ||
            label.includes('sweater') ||
            label.includes('knit') ||
            label.includes('hoodie') ||
            label.includes('crewneck') ||
            label.includes('cardigan') ||
            label.includes('fleece') ||
            label.includes('pullover') ||
            label.includes('flannel') ||
            label.includes('henley') ||
            label.includes('button')) && (
          <path
            d="M40 22h40l20 22-8 44-12-2-2-36v46H42V50l-2 36-12 2-8-44 20-22Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        )}

        {category === 'tops' &&
          !label.includes('tank') &&
          !label.includes('long sleeve') &&
          !label.includes('sweater') &&
          !label.includes('knit') &&
          !label.includes('hoodie') &&
          !label.includes('crewneck') &&
          !label.includes('cardigan') &&
          !label.includes('fleece') &&
          !label.includes('pullover') &&
          !label.includes('flannel') &&
          !label.includes('henley') &&
          !label.includes('button') && (
          <path
            d="M38 22h44l18 18-12 12-8-8v52H40V44l-8 8-12-12 18-18Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        )}

        {category === 'mid_layers' && (
          <path
            d="M40 20h40l20 22-8 44-12-2-2-36v48H42V48l-2 36-12 2-8-44 20-22Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        )}

        {category === 'outerwear' && label.includes('rain') && (
          <>
            <path
              d="M44 22c0-8 7-12 16-12s16 4 16 12"
              fill={fill}
              stroke={stroke}
              strokeWidth="1.5"
            />
            <path
              d="M40 22h40l22 24-7 48-13-2-2-38v48H40V54l-2 38-13 2-7-48 22-24Z"
              fill={fill}
              stroke={stroke}
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <line x1="60" y1="22" x2="60" y2="102" stroke={stroke} strokeWidth="2" />
            <line x1="46" y1="68" x2="54" y2="68" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
            <line x1="66" y1="68" x2="74" y2="68" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
          </>
        )}

        {category === 'outerwear' && !label.includes('rain') && (
          <>
            <path
              d="M42 18h36l22 24-7 48-13-2-2-40v50H42V48l-2 40-13 2-7-48 22-24Z"
              fill={fill}
              stroke={stroke}
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <line x1="60" y1="22" x2="60" y2="98" stroke={stroke} strokeWidth="2" />
          </>
        )}

        {category === 'bottoms' && label.includes('short') && (
          <>
            <path
              d="M30 28h60l6 44H68L60 52 52 72H24l6-44Z"
              fill={fill}
              stroke={stroke}
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <line x1="30" y1="36" x2="90" y2="36" stroke={stroke} strokeWidth="1.5" />
          </>
        )}

        {category === 'bottoms' && !label.includes('short') && (
          <>
            <path
              d="M32 18h56l6 82H68L60 48 52 100H26l6-82Z"
              fill={fill}
              stroke={stroke}
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <line x1="32" y1="26" x2="88" y2="26" stroke={stroke} strokeWidth="1.5" />
            <line x1="60" y1="26" x2="60" y2="48" stroke={stroke} strokeWidth="1.5" />
          </>
        )}

        {category === 'footwear' && label.includes('boot') && (
          <>
            <path
              d="M32 24h28l4 38 28 10c6 2 10 7 10 14v6H26V72l6-48Z"
              fill={fill}
              stroke={stroke}
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <rect x="40" y="34" width="8" height="22" rx="4" fill="rgba(0,0,0,0.22)" />
            <path d="M24 88h80v8H24v-8Z" fill="#2A2622" />
          </>
        )}

        {category === 'footwear' && !label.includes('boot') && (
          <>
            <path
              d="M18 76V52l18-10 18 18 28 6c12 3 20 8 20 18v4H18V76Z"
              fill={fill}
              stroke={stroke}
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <path d="M18 82h84v8H18v-8Z" fill="#EFEBE2" stroke="#CFC8BA" strokeWidth="1.2" />
          </>
        )}

        {category === 'essentials' && (
          <rect
            x="32"
            y="26"
            width="56"
            height="68"
            rx="10"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.5"
          />
        )}
      </svg>
      {!compact && (
        <span className="mt-1.5 shrink-0 text-xs font-medium tracking-wide text-muted capitalize">
          {subType}
        </span>
      )}
    </div>
  );
}

export const GarmentThumbnail = memo(function GarmentThumbnail({
  src,
  alt,
  category,
  subType,
  colorFamily,
  className = '',
  compact = false,
  version,
}: GarmentThumbnailProps) {
  const [failed, setFailed] = useState(false);
  const renderedSrc = useMemo(() => cacheBustUrl(src, version), [src, version]);

  useEffect(() => {
    setFailed(false);
  }, [renderedSrc, version]);

  if (!renderedSrc || failed) {
    return (
      <div className={`relative overflow-hidden bg-surface-hover ${className}`}>
        <CategoryIllustration
          category={category}
          subType={subType}
          colorFamily={colorFamily}
          compact={compact}
        />
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-surface-hover ${className}`}>
      <img
        key={`${renderedSrc}_${version ?? ''}`}
        src={renderedSrc}
        alt={alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-full w-full object-cover object-center transition-transform duration-200"
      />
    </div>
  );
});
