import { promises as fsp } from 'node:fs';
import sharp from 'sharp';
import { env } from '../config';
import { prisma } from '../config/database';
import { logger } from '../utils/logger';
import { assertSafePath } from '../utils/fileStorage';
import {
  buildObjectKey,
  deleteObjects,
  isS3Configured,
  isTrustedCdnUrl,
  objectExists,
  uploadBuffer,
  uploadFile,
} from './s3-storage.service';
import {
  cdnRedirectTarget as redirectTarget,
  cdnVariantKey,
  VARIANT_WIDTHS,
  VIEWER_WIDTH,
} from './configurable-media-urls';

export {
  cdnVariantKey,
  cdnVariantUrl,
  DEFAULT_THUMB_WIDTH,
  describeConfigurableMedia,
  THUMB_WIDTHS,
  VARIANT_WIDTHS,
  VIEWER_WIDTH,
} from './configurable-media-urls';

const BACKFILL_CONCURRENCY = 2;
const BACKFILL_LIMIT = 1000;

export interface ConfigurableUpload {
  path: string;
  filename: string;
  originalname: string;
  mimetype: string;
}

export interface StoredMedia {
  storageKey: string;
  cdnUrl: string | null;
}

/** 302 target for a trusted CDN object. `?w=` selects a WebP variant for images. */
export function cdnRedirectTarget(
  file: { cdnUrl: string | null; mimeType: string },
  widthParam: unknown,
): string | null {
  return redirectTarget(file, widthParam, isTrustedCdnUrl);
}

/**
 * Uploads a gallery or carousel file to S3 when object storage is configured.
 * Tests and machines without CloudFront keep the multer file on local disk.
 * The upload happens before the database transaction so a serializable lock is
 * not held while bytes move to S3.
 */
export async function storeConfigurableMedia(input: {
  file: ConfigurableUpload;
  folder: 'gallery' | 'home-carousel';
  mediaType: 'image' | 'video';
  removeLocal?: boolean;
}): Promise<StoredMedia> {
  if (!isS3Configured() || env.isTest) {
    return { storageKey: input.file.filename, cdnUrl: null };
  }
  const objectKey = buildObjectKey([input.folder, input.file.filename], input.file.originalname);
  const writtenKeys: string[] = [];
  try {
    const uploaded = await uploadFile(input.file.path, objectKey, input.file.mimetype, {
      metadata: { mediaType: input.mediaType, originalName: input.file.originalname.slice(0, 100) },
    });
    writtenKeys.push(uploaded.key);
    if (input.mediaType === 'image') {
      for (const width of VARIANT_WIDTHS) {
        const body = await webpVariant(input.file.path, width);
        const variant = await uploadBuffer(body, `${objectKey}.w${width}.webp`, 'image/webp');
        writtenKeys.push(variant.key);
      }
    }
    if (input.removeLocal !== false) await fsp.unlink(input.file.path).catch(() => undefined);
    return { storageKey: uploaded.key, cdnUrl: uploaded.cdnUrl };
  } catch (error) {
    if (writtenKeys.length) await deleteObjects(writtenKeys).catch(() => undefined);
    throw error;
  }
}

/** Deletes the CDN object and its width variants, or the local file when there is no CDN URL. */
export async function removeConfigurableMedia(file: { storageKey: string; cdnUrl: string | null; mimeType: string }) {
  if (file.cdnUrl) {
    if (!isTrustedCdnUrl(file.cdnUrl)) {
      throw new Error('Refusing to delete an untrusted media URL');
    }
    const keys = [file.storageKey];
    if (file.mimeType.startsWith('image/')) {
      for (const width of VARIANT_WIDTHS) keys.push(cdnVariantKey(file.storageKey, width));
    }
    await deleteObjects(keys);
    return;
  }
  await fsp.unlink(assertSafePath(file.storageKey)).catch(error => {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  });
}

let backfillStopped = false;

/**
 * Publishes existing local gallery and carousel files to CloudFront after listen.
 * Unpublished drafts, credentials, and every other file type stay on disk.
 * A missing local file is skipped so one bad row cannot stop the rest.
 */
export function startConfigurableMediaBackfill(): () => Promise<void> {
  if (!isS3Configured() || env.isTest) return async () => undefined;
  backfillStopped = false;
  const run = (async () => {
    await backfillPublishedMedia();
    await ensureViewerVariants();
  })().catch(error => {
    logger.error('Configurable media CDN backfill failed', { error: String(error) });
  });
  return async () => {
    backfillStopped = true;
    await run.catch(() => undefined);
  };
}

async function backfillPublishedMedia() {
  const files = await prisma.fileObject.findMany({
    where: {
      deletedAt: null,
      cdnUrl: null,
      avatarManaged: false,
      communityManaged: false,
      awardMediaManaged: false,
      credentials: { none: {} },
      membershipLetters: { none: {} },
      paymentScreenshots: { none: {} },
      nominationCvs: { none: {} },
      nominationPhotos: { none: {} },
      inquiryAttachments: { none: {} },
      messageAttachments: { none: {} },
      announcementPdf: { is: null },
      OR: [
        {
          galleryManaged: true,
          galleryItems: { some: { visibility: 'PUBLIC', album: { visibility: 'PUBLIC' } } },
        },
        {
          carouselManaged: true,
          homeCarouselSlides: { some: { published: true } },
        },
      ],
    },
    select: {
      id: true,
      storageKey: true,
      mimeType: true,
      originalName: true,
      galleryManaged: true,
    },
    take: BACKFILL_LIMIT,
    orderBy: { createdAt: 'asc' },
  });
  if (!files.length) return;
  logger.info('Configurable media CDN backfill started', { count: files.length });
  await mapPool(files, BACKFILL_CONCURRENCY, publishLocalFile);
  logger.info('Configurable media CDN backfill finished', { count: files.length });
  if (files.length === BACKFILL_LIMIT) {
    logger.warn('Configurable media CDN backfill will continue on the next start');
  }
}

async function publishLocalFile(file: {
  id: string;
  storageKey: string;
  mimeType: string;
  originalName: string;
  galleryManaged: boolean;
}) {
  if (backfillStopped) return;
  let absolute: string;
  try {
    absolute = assertSafePath(file.storageKey);
  } catch {
    logger.warn('Configurable media backfill skipped an unsafe path', { fileId: file.id });
    return;
  }
  try {
    await fsp.access(absolute);
  } catch {
    logger.warn('Configurable media backfill skipped a missing file', { fileId: file.id });
    return;
  }
  const mediaType = file.mimeType.startsWith('video/') ? 'video' : 'image';
  let stored: StoredMedia | undefined;
  try {
    stored = await storeConfigurableMedia({
      file: {
        path: absolute,
        filename: file.storageKey,
        originalname: file.originalName,
        mimetype: file.mimeType,
      },
      folder: file.galleryManaged ? 'gallery' : 'home-carousel',
      mediaType,
      removeLocal: false,
    });
    if (!stored.cdnUrl) return;
    const updated = await prisma.fileObject.updateMany({
      where: { id: file.id, cdnUrl: null, deletedAt: null },
      data: { storageKey: stored.storageKey, cdnUrl: stored.cdnUrl },
    });
    if (updated.count === 0) {
      await removeConfigurableMedia({ storageKey: stored.storageKey, cdnUrl: stored.cdnUrl, mimeType: file.mimeType });
      return;
    }
    await fsp.unlink(absolute).catch(error => {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        logger.warn('Configurable media local copy remains after CDN upload', { fileId: file.id });
      }
    });
  } catch (error) {
    if (stored?.cdnUrl) {
      await removeConfigurableMedia({
        storageKey: stored.storageKey,
        cdnUrl: stored.cdnUrl,
        mimeType: file.mimeType,
      }).catch(() => undefined);
    }
    logger.error('Configurable media backfill item failed', { fileId: file.id, error: String(error) });
  }
}

function webpVariant(source: string | Buffer, width: number) {
  return sharp(source, { failOn: 'error' })
    .rotate()
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: width >= VIEWER_WIDTH ? 75 : 72 })
    .toBuffer();
}

/**
 * Award photographs already on CloudFront were stored before the viewer size
 * existed. Create the missing 1600px WebP from the original so the lightbox
 * does not download the full file. Grid sizes are left untouched.
 */
async function ensureViewerVariants() {
  const files = await prisma.fileObject.findMany({
    where: {
      deletedAt: null,
      cdnUrl: { not: null },
      mimeType: { startsWith: 'image/' },
      credentials: { none: {} },
      membershipLetters: { none: {} },
      paymentScreenshots: { none: {} },
      nominationCvs: { none: {} },
      nominationPhotos: { none: {} },
      inquiryAttachments: { none: {} },
      messageAttachments: { none: {} },
      announcementPdf: { is: null },
      OR: [
        { awardMediaManaged: true, awardEventMedia: { some: { published: true } } },
        { galleryManaged: true, galleryItems: { some: { visibility: 'PUBLIC', album: { visibility: 'PUBLIC' } } } },
        { carouselManaged: true, homeCarouselSlides: { some: { published: true } } },
      ],
    },
    select: { id: true, storageKey: true, cdnUrl: true },
    take: BACKFILL_LIMIT,
    orderBy: { createdAt: 'asc' },
  });
  const missing: typeof files = [];
  for (const file of files) {
    if (backfillStopped) return;
    if (!file.cdnUrl || !isTrustedCdnUrl(file.cdnUrl)) continue;
    const exists = await objectExists(cdnVariantKey(file.storageKey, VIEWER_WIDTH));
    if (!exists) missing.push(file);
  }
  if (!missing.length) return;
  logger.info('Configurable media viewer variants started', { count: missing.length });
  await mapPool(missing, BACKFILL_CONCURRENCY, async file => {
    if (backfillStopped || !file.cdnUrl) return;
    try {
      const response = await fetch(file.cdnUrl);
      if (!response.ok) {
        logger.warn('Configurable media viewer source was not readable', { fileId: file.id, status: response.status });
        return;
      }
      const body = await webpVariant(Buffer.from(await response.arrayBuffer()), VIEWER_WIDTH);
      const prefix = (env.AWS_S3_KEY_PREFIX || 'ifsmhp').replace(/^\/+|\/+$/g, '');
      const normalized = file.storageKey.replace(/^\/+/, '');
      const unprefixed = normalized.startsWith(`${prefix}/`) ? normalized.slice(prefix.length + 1) : normalized;
      await uploadBuffer(body, `${unprefixed}.w${VIEWER_WIDTH}.webp`, 'image/webp');
    } catch (error) {
      logger.error('Configurable media viewer variant failed', { fileId: file.id, error: String(error) });
    }
  });
  logger.info('Configurable media viewer variants finished', { count: missing.length });
}

async function mapPool<T>(items: T[], limit: number, worker: (item: T) => Promise<void>) {
  if (!items.length) return;
  let index = 0;
  const run = async () => {
    while (!backfillStopped) {
      const current = index;
      index += 1;
      if (current >= items.length) return;
      await worker(items[current]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()));
}
