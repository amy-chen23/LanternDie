type SignedFile = { path: string | null; signedUrl: string | null; error: string | null };
type Signer = { createSignedUrls(paths: string[], expiresIn: number): PromiseLike<{ data: SignedFile[] | null; error: unknown }> };
type PreviousPhoto = { photo_path: string; photo_url: string | null; photo_url_expires_at?: number };

/** URLs stay stable until page reload or account change, even across navigation. */
export function createPagePhotoUrlLoader() {
  const cache = new Map<string, Promise<{ url: string; expiresAt: number } | null>>();
  async function load(storage: Signer, paths: string[], previous: PreviousPhoto[] = [], now = Date.now()) {
    const photos = new Map<string, { url: string | null; expiresAt: number }>();
    for (const photo of previous) {
      if (photo.photo_url && !cache.has(photo.photo_path)) {
        cache.set(photo.photo_path, Promise.resolve({ url: photo.photo_url, expiresAt: photo.photo_url_expires_at ?? now }));
      }
    }
    const requested = [...new Set(paths)];
    const missing = requested.filter(path => !cache.has(path));
    if (missing.length) {
      const batch = Promise.resolve().then(() => storage.createSignedUrls(missing, 3600));
      for (const path of missing) {
        const pending = batch.then(({ data, error }) => {
          const file = !error && data?.find(file => file.path === path && !file.error && file.signedUrl);
          return file && file.signedUrl ? { url: file.signedUrl, expiresAt: now + 3600_000 } : null;
        }).catch(() => null).then(photo => {
          // Retry failed requests without replacing photos already on screen.
          if (!photo && cache.get(path) === pending) cache.delete(path);
          return photo;
        });
        cache.set(path, pending);
      }
    }
    await Promise.all(requested.map(async path => {
      const photo = await cache.get(path);
      if (photo) photos.set(path, photo);
    }));
    return photos;
  }
  return { load, clear: () => cache.clear(), set: (path: string, url: string) => {
    cache.set(path, Promise.resolve({ url, expiresAt: Date.now() + 3600_000 }));
  } };
}

const reportPhotos = createPagePhotoUrlLoader();
export const loadReportPhotoUrls = reportPhotos.load;
export const clearReportPhotoUrls = reportPhotos.clear;
