import { apiClient } from './client';

interface Envelope<T> {
  success: true;
  data: T;
}

export type AwardMediaType = 'image' | 'video';

export interface AwardEventMediaItem {
  id: string;
  mediaType: AwardMediaType;
  width: number | null;
  height: number | null;
  displayOrder: number;
  mediaUrl: string;
  /** Cached WebP preview for image tiles; null for videos. */
  thumbUrl?: string | null;
  /** Large WebP for the lightbox. The original stays on mediaUrl. */
  viewerUrl?: string | null;
  /** Responsive WebP candidates when the asset is on CloudFront. */
  srcSet?: string | null;
  /** Optional poster frame for videos. */
  posterUrl?: string | null;
  published?: boolean;
  name?: string;
  mimeType?: string;
  sizeBytes?: number;
}

/** API returns path-only media URLs; resolve them against VITE_API_BASE_URL for <img>/<video>. */
export function awardEventMediaUrl(path: string) {
  if (!path || path.startsWith('http') || path.startsWith('blob:') || path.startsWith('data:')) return path;
  const base = apiClient.defaults.baseURL ?? '';
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

const DEFAULT_EVENT_LABEL = 'International Laureates Recognition Conclave';

/** Fallback alt text when uploads have no captions. */
export function awardEventMediaAlt(
  item: Pick<AwardEventMediaItem, 'mediaType'>,
  options?: { index?: number; total?: number; eventLabel?: string },
) {
  const eventLabel = options?.eventLabel?.trim() || DEFAULT_EVENT_LABEL;
  const kind = item.mediaType === 'video' ? 'Video' : 'Photograph';
  if (typeof options?.index === 'number' && typeof options.total === 'number' && options.total > 0) {
    return `${kind} ${options.index + 1} of ${options.total} from the ${eventLabel}`;
  }
  return `${kind} from the ${eventLabel}`;
}

function resolveMaybeUrl(value: string | null | undefined) {
  if (!value) return value ?? null;
  return awardEventMediaUrl(value);
}

function withResolvedUrls(items: AwardEventMediaItem[]) {
  return items.map(item => ({
    ...item,
    mediaUrl: awardEventMediaUrl(item.mediaUrl),
    thumbUrl: resolveMaybeUrl(item.thumbUrl),
    viewerUrl: resolveMaybeUrl(item.viewerUrl),
    srcSet: item.srcSet
      ? item.srcSet
          .split(',')
          .map(part => {
            const [url, descriptor] = part.trim().split(/\s+/);
            if (!url) return part.trim();
            return descriptor ? `${awardEventMediaUrl(url)} ${descriptor}` : awardEventMediaUrl(url);
          })
          .join(', ')
      : item.srcSet ?? null,
    posterUrl: resolveMaybeUrl(item.posterUrl),
  }));
}

export const awardEventMediaApi = {
  listPublic: async (type?: AwardMediaType) =>
    withResolvedUrls((await apiClient.get<Envelope<{ items: AwardEventMediaItem[] }>>('/public/award-event-media', { params: type ? { type } : undefined })).data.data.items),
  list: async (type?: AwardMediaType) =>
    (await apiClient.get<Envelope<{ items: AwardEventMediaItem[] }>>('/admin/award-event-media', { params: type ? { type } : undefined })).data.data.items,
  upload: async (file: File) => {
    const body = new FormData();
    body.append('file', file);
    return (await apiClient.post<Envelope<AwardEventMediaItem>>('/admin/award-event-media', body, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120_000,
    })).data.data;
  },
  uploadMany: async (files: File[]) => {
    const items: AwardEventMediaItem[] = [];
    for (const file of files) items.push(await awardEventMediaApi.upload(file));
    return items;
  },
  update: async (id: string, patch: { published: boolean }) =>
    (await apiClient.patch<Envelope<AwardEventMediaItem>>(`/admin/award-event-media/${id}`, patch)).data.data,
  reorder: async (id: string, direction: -1 | 1) =>
    (await apiClient.post<Envelope<{ items: AwardEventMediaItem[] }>>(`/admin/award-event-media/${id}/reorder`, { direction })).data.data.items,
  remove: async (id: string) => (await apiClient.delete<Envelope<{ removed: boolean }>>(`/admin/award-event-media/${id}`)).data.data,
};
