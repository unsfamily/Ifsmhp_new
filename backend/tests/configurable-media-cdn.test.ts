import { describe, expect, it } from 'vitest';
import { cdnRedirectTarget, cdnVariantKey, cdnVariantUrl, describeConfigurableMedia } from '../services/configurable-media-urls';

const cdn = 'https://cdn.example.test/ifsmhp/gallery/a.jpg';
const isTrusted = (url: string) => {
  try {
    return new URL(url).origin === 'https://cdn.example.test';
  } catch {
    return false;
  }
};

describe('configurable media CDN urls', () => {
  it('uses the award gallery WebP suffix', () => {
    expect(cdnVariantUrl(cdn, 640)).toBe(`${cdn}.w640.webp`);
    expect(cdnVariantKey('ifsmhp/gallery/a.jpg', 320)).toBe('ifsmhp/gallery/a.jpg.w320.webp');
  });

  it('keeps the local stream when the file is not on CloudFront', () => {
    expect(describeConfigurableMedia({
      cdnUrl: null,
      trusted: false,
      published: true,
      admin: false,
      streamUrl: '/public/gallery/photos/1/media',
      imageUrl: '/public/gallery/photos/1/image',
      mediaType: 'image',
    })).toEqual({
      mediaUrl: '/public/gallery/photos/1/media',
      imageUrl: '/public/gallery/photos/1/image',
    });
  });

  it('gives a published image the original and a responsive thumbnail set', () => {
    const urls = describeConfigurableMedia({
      cdnUrl: cdn,
      trusted: true,
      published: true,
      admin: false,
      streamUrl: '/public/gallery/photos/1/media',
      imageUrl: '/public/gallery/photos/1/image',
      mediaType: 'image',
    });
    expect(urls.mediaUrl).toBe(cdn);
    expect(urls.imageUrl).toBe(cdn);
    expect(urls.thumbnailUrl).toBe(`${cdn}.w640.webp`);
    expect(urls.viewerUrl).toBe(`${cdn}.w1600.webp`);
    expect(urls.srcSet).toBe(`${cdn}.w320.webp 320w, ${cdn}.w640.webp 640w, ${cdn}.w960.webp 960w`);
    expect(urls.srcSet).not.toContain('1600w');
  });

  it('does not publish a draft URL on the public response', () => {
    const urls = describeConfigurableMedia({
      cdnUrl: cdn,
      trusted: true,
      published: false,
      admin: false,
      streamUrl: '/public/gallery/photos/1/media',
      imageUrl: '/public/gallery/photos/1/image',
      mediaType: 'image',
    });
    expect(urls.mediaUrl).toBe('/public/gallery/photos/1/media');
    expect(urls.thumbnailUrl).toBeUndefined();
  });

  it('lets an admin preview an unpublished object and skips variants for video', () => {
    const video = 'https://cdn.example.test/ifsmhp/gallery/a.mp4';
    const urls = describeConfigurableMedia({
      cdnUrl: video,
      trusted: true,
      published: false,
      admin: true,
      streamUrl: '/admin/gallery/photos/1/media',
      imageUrl: '/admin/gallery/photos/1/image',
      mediaType: 'video',
    });
    expect(urls.mediaUrl).toBe(video);
    expect(urls.thumbnailUrl).toBeUndefined();
    expect(urls.srcSet).toBeUndefined();
  });

  it('redirects an image width query to the matching variant and rejects other hosts', () => {
    expect(cdnRedirectTarget({ cdnUrl: cdn, mimeType: 'image/jpeg' }, '640', isTrusted)).toBe(`${cdn}.w640.webp`);
    expect(cdnRedirectTarget({ cdnUrl: cdn, mimeType: 'image/jpeg' }, '1600', isTrusted)).toBe(`${cdn}.w1600.webp`);
    expect(cdnRedirectTarget({ cdnUrl: cdn, mimeType: 'image/jpeg' }, '100', isTrusted)).toBe(cdn);
    expect(cdnRedirectTarget({ cdnUrl: cdn, mimeType: 'video/mp4' }, '640', isTrusted)).toBe(cdn);
    expect(cdnRedirectTarget({ cdnUrl: 'https://evil.example/a.jpg', mimeType: 'image/jpeg' }, undefined, isTrusted)).toBeNull();
  });
});
