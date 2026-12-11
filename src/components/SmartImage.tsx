import { Shirt } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  getCachedFirestoreImage,
  isFirestoreImageRef,
  resolveFirestoreImage,
} from '../lib/imageUpload';

interface SmartImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function SmartImage({ src, alt, className = '', fallbackLabel }: SmartImageProps) {
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(() =>
    src ? getCachedFirestoreImage(src) : null
  );
  const [loading, setLoading] = useState<boolean>(() =>
    Boolean(src && isFirestoreImageRef(src) && !getCachedFirestoreImage(src))
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (!src) {
      setResolvedSrc(null);
      setLoading(false);
      return;
    }

    if (!isFirestoreImageRef(src)) {
      setResolvedSrc(src);
      setLoading(false);
      return;
    }

    const cached = getCachedFirestoreImage(src);
    if (cached) {
      setResolvedSrc(cached);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    void resolveFirestoreImage(src).then((dataUrl) => {
      if (cancelled) return;
      if (dataUrl) {
        setResolvedSrc(dataUrl);
      } else {
        setFailed(true);
      }
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [src]);

  if (loading) {
    return (
      <div
        className={`bg-[#EFECE6] animate-pulse ${className}`}
        role="img"
        aria-label={`Loading ${alt}`}
      />
    );
  }

  if (!resolvedSrc || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#F3EFEA] via-[#EAE3DA] to-[#DFD6C9] text-[#6A625A] p-6 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Shirt className="w-8 h-8 mb-2 stroke-[1.5] text-[#9E1B32]/70" />
        <span className="font-editorial text-lg font-medium text-[#171514] line-clamp-2">
          {fallbackLabel || alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
