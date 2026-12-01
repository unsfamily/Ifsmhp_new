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
};

export default function GalleryMedia({ src, mediaType, alt, className, controls = false, muted = true, srcSet, sizes }: GalleryMediaProps) {
  const { user } = useAuth();
  const protectedSource = src.startsWith('/admin/gallery/');
  const [resolved, setResolved] = useState<{ source: string; owner?: string; url: string } | null>(null);

  useEffect(() => {
    if (!src || !protectedSource || user?.role !== 'ADMIN') return;
    const controller = new AbortController();
    let url: string | undefined;
    apiClient.get<Blob>(src, { responseType: 'blob', signal: controller.signal }).then(response => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(response.data);
      setResolved({ source: src, owner: user.id, url });
    }).catch(() => {
      if (!controller.signal.aborted) setResolved(null);
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [src, protectedSource, user?.id, user?.role]);

  const resolvedSource = protectedSource
    ? resolved?.source === src && resolved.owner === user?.id && user?.role === 'ADMIN'
      ? resolved.url
      : undefined
    : src.startsWith('/public/gallery/')
      ? `${apiClient.defaults.baseURL}${src}`
      : src;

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

  const responsive = !protectedSource && !src.startsWith('/public/gallery/');
  return (
    <img
      src={resolvedSource}
      srcSet={responsive ? srcSet : undefined}
      sizes={responsive ? sizes : undefined}
      alt={alt}
      className={className}
      loading="lazy"
      decoding="async"
    />
  );
}