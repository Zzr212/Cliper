export interface StoredYouTubeOAuthTokens {
  access_token: string;
  refresh_token: string;
  expiry_date: string;
  scope?: string;
  token_type?: string;
  client?: {
    client_id: string;
    client_secret: string;
  };
}

export type YouTubeAudioAuthMethod = 'oauth' | 'cookie' | 'proxy' | 'none';

export interface YouTubeAuthStatusSummary {
  connected: boolean;
  method: YouTubeAudioAuthMethod;
  pending: {
    userCode: string;
    verificationUrl: string;
    expiresAt: number;
    status: 'pending' | 'authorized' | 'error';
    error?: string;
  } | null;
}

export function isValidOAuthTokens(value: unknown): value is StoredYouTubeOAuthTokens {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.access_token === 'string' &&
    obj.access_token.trim().length > 10 &&
    typeof obj.refresh_token === 'string' &&
    obj.refresh_token.trim().length > 10 &&
    typeof obj.expiry_date === 'string' &&
    obj.expiry_date.trim().length > 0
  );
}

/**
 * Accepts either a raw `Cookie: ...` header string, a semicolon-separated cookie string,
 * or a JSON array of `{ name, value }` objects (common Chrome/iOS cookie export formats)
 * and normalizes it into a single `name=value; ...` HTTP Cookie header value.
 */
export function normalizeCookieInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const withoutPrefix = trimmed.replace(/^cookie:\s*/i, '').trim();

  if (withoutPrefix.startsWith('[') && withoutPrefix.endsWith(']')) {
    try {
      const parsed = JSON.parse(withoutPrefix) as unknown;
      if (Array.isArray(parsed)) {
        const pairs = parsed
          .filter(
            (item): item is { name: string; value: string } =>
              Boolean(item) &&
              typeof item === 'object' &&
              typeof (item as { name?: unknown }).name === 'string' &&
              typeof (item as { value?: unknown }).value === 'string' &&
              (item as { name: string }).name.trim().length > 0
          )
          .map((item) => `${item.name.trim()}=${item.value.trim()}`);
        if (pairs.length > 0) {
          return pairs.join('; ');
        }
      }
    } catch {
      return null;
    }
  }

  // Netscape cookies.txt format support (tab-separated 7 columns)
  if (withoutPrefix.includes('\t') && !withoutPrefix.includes(';')) {
    const pairs: string[] = [];
    for (const line of withoutPrefix.split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const cols = t.split('\t');
      if (cols.length >= 7 && cols[5] && cols[6] !== undefined) {
        pairs.push(`${cols[5].trim()}=${cols[6].trim()}`);
      }
    }
    if (pairs.length > 0) {
      return pairs.join('; ');
    }
  }

  const parts = withoutPrefix
    .split(/;\s*/)
    .map((p) => p.trim())
    .filter((p) => /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+=[^;\r\n]*$/.test(p));

  if (parts.length === 0) return null;
  return parts.join('; ');
}

export function classifyYouTubeAuthState(opts: {
  hasOAuthTokens: boolean;
  hasCookie: boolean;
  hasProxyUrl: boolean;
}): YouTubeAudioAuthMethod {
  if (opts.hasProxyUrl) return 'proxy';
  if (opts.hasOAuthTokens) return 'oauth';
  if (opts.hasCookie) return 'cookie';
  return 'none';
}
