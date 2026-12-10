import { apiClient } from './client';

interface Envelope<T> {
  success: true;
  data: T;
}

export interface Paginated<T> {
  items: T[];
  pagination: { page: number; limit: number; total: number; pages: number };
}

/** One card on the public research listing. */
export interface PublicPublication {
  /** The slug when the paper has one, else its id — either resolves at /research/:id. */
  id: string;
  slug: string | null;
  title: string;
  author: string;
  memberId: string;
  date: string;
  category: string;
  researchType: string;
  abstract: string;
  views: number;
  downloads: number;
  doi: string | null;
  featured?: boolean;
  /** Whether a manuscript can be downloaded, without loading the attachments. */
  hasManuscript: boolean;
}

export interface PublicPublicationFile {
  kind: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  /** Set only for the manuscript; supplementary material has no public route. */
  url: string | null;
}

/** A single paper, with everything needed to actually read it. */
export interface PublicPublicationDetail extends Omit<PublicPublication, 'hasManuscript' | 'featured'> {
  fullText: string | null;
  files: PublicPublicationFile[];
}

const baseURL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000/api/v1';

export interface PublicEventResource { id: string; title: string; kind: string; url: string | null }
export interface PublicEvent {
  id: string; slug: string; title: string; date: string | null; time: string; timeStart: string; timeEnd: string;
  timezone: string; startsAt: string | null; endsAt: string | null; location: string; format: string;
  type: string; category: string; tags: string[]; description: string; speakers: string[];
  seats: number | null; attendees: number; status: 'PUBLISHED' | 'PAST'; past: boolean; featured: boolean;
  registrationRequired: boolean; externalUrl: string | null; recordingProvided: boolean;
  resources: PublicEventResource[]; cover: { name: string; url: string } | null;
}
export interface PublicEventDetail extends PublicEvent { longDescription: string; organizer: string; organizerEmail: string }
export interface PublicEventCalendar { month: string; days: { date: string; count: number; major: boolean }[] }
export const eventCoverUrl = (url: string) => `${baseURL}${url}`;

/**
 * Absolute URL of a published paper's manuscript.
 *
 * Deliberately a plain URL rather than an `apiClient` blob fetch: this route is
 * the one place in the API that serves bytes without a token, so it can be an
 * `href` that works for a signed-out reader.
 */
export function publicationFileUrl(slugOrId: string, options: { inline?: boolean } = {}) {
  const query = options.inline ? '?inline=1' : '';
  return `${baseURL}/public/publications/${encodeURIComponent(slugOrId)}/file${query}`;
}

export function homeCarouselImageUrl(path: string) {
  return path.startsWith('http') ? path : `${baseURL}${path}`;
}

export interface PublicMember {
  name: string;
  memberId: string;
  designation: string;
  professionalType: string;
  institution: string;
  country: string;
}

export interface PublicMemberListing {
  query: string;
  listed: boolean;
  truncated: boolean;
  items: PublicMember[];
}

/** Resolves a DOI to its canonical landing page. */
export function doiUrl(doi: string) {
  return `https://doi.org/${doi.replace(/^https?:\/\/doi\.org\//i, '')}`;
}

export interface PublicMemberComposition {
  total: number;
  groups: Array<{ type: string; count: number }>;
  refreshedAt: string;
  refreshIntervalSeconds: number;
}

export interface PublicPlatformStats {
  platform: {
    totalMembers: number;
    countriesRepresented: number;
    publicationsPublished: number;
    publicLifetimeViews: number;
  };
  composition: PublicMemberComposition;
}

export const publicApi = {
  stats: async (signal?: AbortSignal) =>
    (await apiClient.get<Envelope<PublicPlatformStats>>('/public/stats', { signal })).data.data,
  publications: async (params?: Record<string, unknown>) =>
    (await apiClient.get<Envelope<Paginated<PublicPublication>>>('/public/publications', { params })).data.data,
  /** The detail route nests its payload one level deeper than the listing. */
  publication: async (id: string) =>
    (await apiClient.get<Envelope<{ publication: PublicPublicationDetail }>>(`/public/publications/${id}`)).data.data.publication,
  productReviews: async (params?: Record<string, unknown>) => (await apiClient.get<Envelope<unknown>>('/public/product-reviews', { params })).data.data,
  events: async (params?: { tab?: 'all' | 'upcoming' | 'past'; date?: string; page?: number; limit?: number; q?: string }) => (await apiClient.get<Envelope<Paginated<PublicEvent>>>('/public/events', { params })).data.data,
  event: async (id: string) => (await apiClient.get<Envelope<{ event: PublicEventDetail }>>(`/public/events/${encodeURIComponent(id)}`)).data.data.event,
  eventCalendar: async (month: string) => (await apiClient.get<Envelope<PublicEventCalendar>>('/public/events/calendar', { params: { month } })).data.data,
  gallery: async (params?: Record<string, unknown>) => (await apiClient.get<Envelope<unknown>>('/public/gallery', { params })).data.data,
  homeCarousel: async (signal?: AbortSignal) =>
    (await apiClient.get<Envelope<{ items: Array<{ id: string; altText: string; displayOrder: number; imageUrl: string }> }>>('/public/home-carousel', { signal })).data.data.items,
  contact: async (payload: unknown) => (await apiClient.post<Envelope<unknown>>('/contact', payload)).data.data,
  memberListing: async (q: string) =>
    (await apiClient.get<Envelope<PublicMemberListing>>('/public/members', { params: { q } })).data.data,
  /** Approved members. The API replaces this list when a member is approved. Pass `q` to narrow a page by name or member ID. */
  memberDirectory: async (params: { page?: number; limit?: number; q?: string } = {}, signal?: AbortSignal) =>
    (await apiClient.get<Envelope<Paginated<PublicMember> & { refreshedAt: string; refreshIntervalSeconds: number }>>('/public/members', { params: { page: 1, limit: 10, ...params }, signal })).data.data,
  registerCeremony: async (slug: string, payload: {
    fullName: string; email: string; phone: string; institution: string; designation?: string;
    participationType: 'DELEGATE' | 'STUDENT_POSTER' | 'AWARD_NOMINATION'; message?: string; consent: true;
  }) => (await apiClient.post<Envelope<{ received: true }>>(`/public/awards/${encodeURIComponent(slug)}/registrations`, payload)).data,
  nominateAward: async (slug: string, payload: Record<string, unknown>) =>
    (await apiClient.post<Envelope<{ received: true; acknowledgementSent: boolean }>>(`/public/awards/${encodeURIComponent(slug)}/nominations`, payload)).data,
};
