export type HeaderValue = string | string[] | undefined;
export type HeaderBag = Record<string, HeaderValue>;

function first(value: HeaderValue): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Resolve the client address without trusting a client-supplied first hop.
 * Cloudflare's header is preferred when present; otherwise the last
 * X-Forwarded-For entry is the one appended by the proxy closest to us.
 */
export function trustedAddress(headers: HeaderBag | undefined, fallback: string | undefined): string {
  const source = headers ?? {};
  const cloudflare = first(source['cf-connecting-ip'])?.trim();
  if (cloudflare) return cloudflare;
  const forwardedRaw = source['x-forwarded-for'];
  const forwarded = Array.isArray(forwardedRaw) ? forwardedRaw.join(',') : forwardedRaw;
  const hops = forwarded?.split(',').map((hop) => hop.trim()).filter(Boolean) ?? [];
  return hops[hops.length - 1] || fallback || 'unknown';
}
