// Free photos from Wikimedia Commons, with their authors. Nothing is sent but the words of the search.
import { type Asset, type Credit, addAsset } from './assets.ts';

export interface Photo { page: number; title: string; thumb: string; w: number; h: number; credit: Credit }
interface Info { thumburl: string; url: string; width: number; height: number; mime: string; descriptionurl: string; extmetadata?: Record<string, { value: string }> }

const API = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiextmetadatafilter=LicenseShortName|Artist';
const bare = (html: string) => (new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '').replace(/\s+/g, ' ').trim();
async function ask(params: string) {
  const r = await fetch(`${API}&${params}`).catch(() => { throw new Error('Photo search needs an internet connection.'); });
  if (!r.ok) throw new Error(`Wikimedia Commons answered ${r.status}. Try again in a moment.`);
  return (await r.json()) as { continue?: { gsroffset: number }; query?: { pages: Record<string, { pageid: number; title: string; index: number; imageinfo?: Info[] }> } };
}

export async function searchPhotos(words: string, offset = 0): Promise<{ photos: Photo[]; next?: number }> {
  const j = await ask(`generator=search&gsrnamespace=6&gsrlimit=40&gsroffset=${offset}&iiurlwidth=330&gsrsearch=${encodeURIComponent(`${words} filetype:bitmap fileres:>900`)}`);
  const photos = Object.values(j.query?.pages ?? {}).sort((a, b) => a.index - b.index).flatMap((p) => {
    const i = p.imageinfo?.[0];
    return i && /jpeg|png|webp/.test(i.mime) ? [{ page: p.pageid, title: p.title.replace(/^File:|\.\w+$/g, ''), thumb: i.thumburl, w: i.width, h: i.height, credit: { by: bare(i.extmetadata?.Artist?.value ?? '') || 'Unknown author', license: bare(i.extmetadata?.LicenseShortName?.value ?? '') || 'See source', url: i.descriptionurl } }] : [];
  });
  return { photos, next: j.continue?.gsroffset };
}

/** Downloads a photo, large enough for print on a small page, and keeps it with its credit. */
export async function takePhoto(p: Photo): Promise<Asset> {
  const j = await ask(`pageids=${p.page}&iiurlwidth=1920`), i = j.query!.pages[p.page].imageinfo![0];
  const r = await fetch(p.w > 1920 ? i.thumburl : i.url);
  if (!r.ok) throw new Error('This photo could not be downloaded. Try another one.');
  const b = await r.blob();
  return addAsset(b, `${p.title}.${b.type === 'image/png' ? 'png' : b.type === 'image/webp' ? 'webp' : 'jpg'}`, { credit: p.credit });
}
