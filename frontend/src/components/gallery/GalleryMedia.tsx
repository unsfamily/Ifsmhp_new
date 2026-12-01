import { useEffect, useState } from 'react';
import { apiClient } from '../../api/client';
import { useAuth } from '../../context/AuthContext';

type GalleryMediaProps = {
  src: string;
  mediaType: 'image' | 'video';
  alt: string;
  className?: string;
  controls?: boolean;
  muted?: boolean;
  srcSet?: string;
  sizes?: string;
  fallbackSrc?: string;
};

export default function GalleryMedia({ src, mediaType, alt, className, controls = false, muted = true, srcSet, sizes, fallbackSrc }: GalleryMediaProps) {
  const { user } = useAuth();
  const [useFallback, setUseFallback] = useState(false);
  useEffect(() => { setUseFallback(false); }, [src]);
  const activeSrc = useFallback && fallbackSrc ? fallbackSrc : src;
  const protectedSource = activeSrc.startsWith('/admin/gallery/');
  const [resolved, setResolved] = useState<{ source: string; owner?: string; url: string } | null>(null);

  useEffect(() => {
    if (!activeSrc || !protectedSource || user?.role !== 'ADMIN') return;
    const controller = new AbortController();
    let url: string | undefined;
    apiClient.get<Blob>(activeSrc, { responseType: 'blob', signal: controller.signal }).then(response => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(response.data);
      setResolved({ source: activeSrc, owner: user.id, url });
    }).catch(() => {
      if (!controller.signal.aborted) setResolved(null);
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [activeSrc, protectedSource, user?.id, user?.role]);

  const resolvedSource = protectedSource
    ? resolved?.source === activeSrc && resolved.owner === user?.id && user?.role === 'ADMIN'
      ? resolved.url
      : undefined
    : activeSrc.startsWith('/public/gallery/')
      ? `${apiClient.defaults.baseURL}${activeSrc}`
      : activeSrc;

  if (mediaType === 'video') {
    return (
      <video
        src={resolvedSource}
        aria-label={alt}
        className={className}
        controls={controls}
        muted={muted}
        playsInline
        preload="metadata"
      />
    );
  }

  const responsive = !useFallback && !protectedSource && !activeSrc.startsWith('/public/gallery/');
  return (
    <img
      src={resolvedSource}
      srcSet={responsive ? srcSet : undefined}
      sizes={responsive ? sizes : undefined}
      alt={alt}
      className={className}
      loading="lazy"
      decoding="async"
      onError={() => {
        if (fallbackSrc && fallbackSrc !== activeSrc) setUseFallback(true);
      }}
    />
  );
}