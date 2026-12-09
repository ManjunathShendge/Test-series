/**
 * Headers for the website server's own API reads (page rendering). API_INTERNAL_TOKEN is a
 * server-only variable (never NEXT_PUBLIC_), so it is not built into browser code; with it the
 * API does not count page rendering against the per-network rate limit.
 */
export function serverApiHeaders(): Record<string, string> {
  const token = process.env['API_INTERNAL_TOKEN'];
  return token ? { accept: 'application/json', 'x-internal-caller': token } : { accept: 'application/json' };
}

/**
 * The API base (ending in /v1, no trailing slash) for the website server's own reads.
 *
 * On Vercel the API is an internal service: the `api` binding injects API_SERVICE_URL at
 * runtime (never set it by hand). It is read on every call, not at module load, because
 * bindings do not exist during the build. The API serves the same routes with or without its
 * public `/api` prefix, so the binding base needs only `v1`.
 *
 * Elsewhere: API_BASE_URL, then an absolute NEXT_PUBLIC_API_BASE_URL, then the local API.
 * A relative NEXT_PUBLIC_API_BASE_URL (`/api/v1`, browser only) cannot be fetched from a server.
 */
export function serverApiBase(): string {
  const bound = process.env['API_SERVICE_URL'];
  if (bound) return new URL('v1', bound.endsWith('/') ? bound : `${bound}/`).href.replace(/\/$/, '');
  const publicBase = process.env['NEXT_PUBLIC_API_BASE_URL'];
  const absolutePublic = publicBase && /^https?:\/\//.test(publicBase) ? publicBase : undefined;
  return (process.env['API_BASE_URL'] || absolutePublic || 'http://localhost:3001/v1').replace(/\/$/, '');
}
