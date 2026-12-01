/** Grid widths. The full-screen view uses VIEWER_WIDTH and is not part of srcSet. */
export const THUMB_WIDTHS = [320, 640, 960] as const;
export const DEFAULT_THUMB_WIDTH = 640;
/** Large enough for the lightbox (max height about 920px) without sending the original. */
export const VIEWER_WIDTH = 1600;
export const VARIANT_WIDTHS = [...THUMB_WIDTHS, VIEWER_WIDTH] as const;

export type ThumbWidth = (typeof THUMB_WIDTHS)[number];

export interface ConfigurableMediaUrls {
  mediaUrl: string;
  imageUrl: string;
  thumbnailUrl?: string;
  viewerUrl?: string;
  srcSet?: string;
}

/** CloudFront variant URL convention shared with award media: `{cdnUrl}.w{width}.webp`. */
export function cdnVariantUrl(cdnUrl: string, width: number) {
  return `${cdnUrl}.w${width}.webp`;
}

/** S3 key for a variant. `storageKey` is the already-prefixed object key. */
export function cdnVariantKey(storageKey: string, width: number) {
  return `${storageKey}.w${width}.webp`;
}

export function isThumbWidth(width: number): width is ThumbWidth {
  return (THUMB_WIDTHS as readonly number[]).includes(width);
}

export function isVariantWidth(width: number): boolean {
  return (VARIANT_WIDTHS as readonly number[]).includes(width);
}

/**
 * Public responses advertise a CDN URL only for published media.
 * Admin responses use the CDN whenever the object is already there, because the
 * local file is removed after upload and the authenticated stream would 404.
 * Unpublished public responses keep the stream path so a draft URL is not published.
 */
export function describeConfigurableMedia(input: {
  cdnUrl?: string | null;
  trusted: boolean;
  published: boolean;
  admin: boolean;
  streamUrl: string;
  imageUrl?: string;
  mediaType: string;
}): ConfigurableMediaUrls {
  const imageStream = input.imageUrl ?? input.streamUrl;
  const useCdn = Boolean(input.cdnUrl && input.trusted && (input.published || input.admin));
  if (!useCdn || !input.cdnUrl) {
    return { mediaUrl: input.streamUrl, imageUrl: imageStream };
  }
  const image = input.mediaType === 'image' || input.mediaType.startsWith('image/');
  return {
    mediaUrl: input.cdnUrl,
    imageUrl: input.cdnUrl,
    thumbnailUrl: image ? cdnVariantUrl(input.cdnUrl, DEFAULT_THUMB_WIDTH) : undefined,
    viewerUrl: image ? cdnVariantUrl(input.cdnUrl, VIEWER_WIDTH) : undefined,
    srcSet: image
      ? THUMB_WIDTHS.map(width => `${cdnVariantUrl(input.cdnUrl!, width)} ${width}w`).join(', ')
      : undefined,
  };
}

/** 302 target for a trusted CDN object. `?w=` selects a WebP variant for images. */
export function cdnRedirectTarget(
  file: { cdnUrl: string | null; mimeType: string },
  widthParam: unknown,
  isTrusted: (url: string) => boolean,
): string | null {
  if (!file.cdnUrl || !isTrusted(file.cdnUrl)) return null;
  const width = typeof widthParam === 'string' && widthParam.trim()
    ? Number.parseInt(widthParam, 10)
    : null;
  if (
    width !== null
    && Number.isFinite(width)
    && isVariantWidth(width)
    && file.mimeType.startsWith('image/')
  ) {
    const variant = cdnVariantUrl(file.cdnUrl, width);
    return isTrusted(variant) ? variant : null;
  }
  return file.cdnUrl;
}
