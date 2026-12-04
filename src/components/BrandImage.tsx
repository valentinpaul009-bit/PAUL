import { Scissors } from 'lucide-react';
import { useEffect, useState } from 'react';

interface BrandImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function BrandImage({ src, alt, className = '', fallbackLabel }: BrandImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#1C1C22] to-[#0D0D10] text-[var(--brand-accent)] ${className}`}
        aria-label={alt}
      >
        <Scissors className="w-6 h-6 opacity-80" strokeWidth={1.5} />
        {fallbackLabel ? (
          <span className="mt-1 text-[11px] font-medium tracking-wide text-[var(--brand-muted)]">
            {fallbackLabel}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
