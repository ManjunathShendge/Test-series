import { PublicBannerList, type PublicBanner } from '@exam-prep/contracts';
import { serverApiBase, serverApiHeaders } from './server-headers';

/*
 * Server-side read of the public banners (GET /v1/banners?placement=web). Banners are
 * decoration: any failure (API down, slow, drifted reply) shows nothing instead of an error.
 */

const REVALIDATE_SECONDS = 60;

export async function webBanners(): Promise<PublicBanner[]> {
  try {
    const res = await fetch(`${serverApiBase()}/banners?placement=web`, {
      next: { revalidate: REVALIDATE_SECONDS },
      headers: serverApiHeaders(),
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return [];
    const parsed = PublicBannerList.safeParse(await res.json());
    return parsed.success ? parsed.data.items : [];
  } catch {
    return [];
  }
}
