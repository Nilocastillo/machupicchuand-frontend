import { createHash } from 'node:crypto';

/**
 * Shared server-side building blocks for the website's forms (bookings, contact, complaints book):
 * strict field validation, JSON body reading, a per-process rate limiter and delivery through Resend.
 */

export class FormError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'FormError';
  }
}

export const controlCharacters = /[\u0000-\u001f\u007f-\u009f]/;
const multilineControls = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Trimmed text with normalised line breaks; rejects control characters, empty required values and overlong text. */
export function field(value: unknown, label: string, max: number, optional = false, multiline = false): string {
  if (optional && (value === undefined || value === null)) return '';
  if (typeof value !== 'string') throw new FormError(400, `Please enter a valid ${label}.`);
  if ((multiline ? multilineControls : controlCharacters).test(value)) {
    throw new FormError(400, `Please enter a valid ${label}.`);
  }
  const text = value.replace(/\r\n?/g, '\n').trim();
  if ((!optional && !text) || text.length > max) {
    throw new FormError(400, `Please enter a valid ${label}.`);
  }
  return text;
}

export function validEmail(value: string): boolean {
  const parts = value.split('@');
  if (value.length > 254 || parts.length !== 2) return false;
  const [local, domain] = parts;
  return local.length > 0 && local.length <= 64
    && /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)
    && !local.startsWith('.') && !local.endsWith('.') && !local.includes('..')
    && /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/.test(domain);
}

/** Rejects payloads with fields the form does not have: prices, recipients and senders never come from the browser. */
export function formData(input: unknown, allowed: ReadonlySet<string>, invalidMessage: string): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new FormError(400, invalidMessage);
  const data = input as Record<string, unknown>;
  if (Object.keys(data).some((key) => !allowed.has(key))) throw new FormError(400, invalidMessage);
  // Honeypot: people never see the "website" field, bots fill it.
  if (field(data.website, 'details', 200, true)) throw new FormError(400, invalidMessage);
  return data;
}

/** The browser's stable retry identifier (a UUID), so a retried submission is delivered only once. */
export function requestId(value: unknown): string {
  const id = field(value, 'request identifier', 36).toLowerCase();
  if (!uuid.test(id)) throw new FormError(400, 'Please refresh the page and try again.');
  return id;
}

export function escapeHtml(value: string): string {
  const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return value.replace(/[&<>"']/g, (character) => entities[character]);
}

export interface EmailConfiguration { key: string; from: string; to: string }

/** Validates the Resend key, sender and recipient; any problem means the form is unavailable, never a partial send. */
export function emailConfiguration(
  values: { key?: string; from?: string; to?: string },
  unavailableMessage: string,
): EmailConfiguration {
  const key = values.key?.trim();
  const from = values.from?.trim();
  const to = values.to?.trim();
  if (!key || !from || !to || key.length > 512 || from.length > 400
    || [key, from, to].some((value) => controlCharacters.test(value)) || !validEmail(to)) {
    throw new FormError(503, unavailableMessage);
  }
  const namedAddress = from.match(/^[^<>]+<([^<>]+)>$/);
  if (!validEmail(namedAddress ? namedAddress[1].trim() : from)) throw new FormError(503, unavailableMessage);
  return { key, from, to };
}

export type EmailRows = [label: string, value: string][];

/** Plain-text and HTML bodies for a labelled list of values, in the site's email style. */
export function renderEmail(options: {
  eyebrow: string;
  title: string;
  /** First line of the plain-text body, when it should differ from the HTML heading. */
  textTitle?: string;
  intro?: string;
  rows: EmailRows;
  footer: string;
}) {
  const { eyebrow, title, intro, rows, footer } = options;
  const text = [
    options.textTitle ?? title, '', ...(intro ? [intro, ''] : []), ...rows.map(([label, value]) => `${label}: ${value}`), '', footer,
  ].join('\n');
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:#f4f5f0;font-family:'DM Sans',sans-serif;color:#183f50"><div style="max-width:640px;margin:32px auto;background:#fff;border-top:5px solid #6f9650;padding:32px"><p style="margin:0 0 12px;color:#607454;font-size:12px;letter-spacing:2px;text-transform:uppercase">${escapeHtml(eyebrow)}</p><h1 style="font-family:inherit;font-size:28px;line-height:1.25;margin:0 0 24px">${escapeHtml(title)}</h1>${intro ? `<p style="font-size:15px;line-height:1.7;margin:0 0 24px">${escapeHtml(intro)}</p>` : ''}<table role="presentation" style="width:100%;border-collapse:collapse">${rows.map(([label, value]) => `<tr><td style="padding:12px 12px 12px 0;border-bottom:1px solid #e5e8df;vertical-align:top;color:#67716b;width:35%">${escapeHtml(label)}</td><td style="padding:12px 0;border-bottom:1px solid #e5e8df;white-space:pre-wrap;overflow-wrap:anywhere">${escapeHtml(value)}</td></tr>`).join('')}</table><p style="font-size:13px;line-height:1.7;color:#67716b;margin:24px 0 0">${escapeHtml(footer)}</p></div></body></html>`;
  return { text, html };
}

export function emailSubject(subject: string): string {
  return subject.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').slice(0, 200);
}

export interface OutgoingEmail {
  from: string;
  to: string[];
  reply_to?: string;
  subject: string;
  html: string;
  text: string;
}

/**
 * Sends one email through Resend. The idempotency key hashes every canonical email field plus `idempotencySeed`
 * (the browser's retry identifier); Resend keeps the key for 24h, so a retried request is delivered only once.
 */
export async function sendEmail(options: {
  key: string;
  message: OutgoingEmail;
  idempotencyPrefix: string;
  idempotencySeed: object;
  failureMessage: string;
  fetch?: typeof globalThis.fetch;
}): Promise<string> {
  const { key, message, idempotencyPrefix, idempotencySeed, failureMessage } = options;
  const digest = createHash('sha256').update(JSON.stringify({ ...idempotencySeed, message })).digest('hex');
  let response: Response;
  try {
    response = await (options.fetch ?? globalThis.fetch)('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `${idempotencyPrefix}/${digest}`,
      },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new FormError(502, failureMessage);
  }
  if (!response.ok) throw new FormError(502, failureMessage);
  let result: unknown;
  try { result = await response.json(); } catch { throw new FormError(502, failureMessage); }
  const id = result && typeof result === 'object' && 'id' in result ? result.id : undefined;
  if (typeof id !== 'string' || !id.trim() || id.length > 200 || controlCharacters.test(id)) {
    throw new FormError(502, failureMessage);
  }
  return id;
}

export interface RateLimiter {
  consume: (clientAddress?: string) => { allowed: boolean; retryAfter: number };
}

/** Per-process limiter (5 requests per 10 minutes) with a fixed capacity and expiring buckets; never trusts forwarding headers. */
export function createRateLimiter(options: { now?: () => number; maxEntries?: number } = {}): RateLimiter {
  const buckets = new Map<string, { count: number; expires: number }>();
  const windowMs = 10 * 60 * 1000;
  const maxEntries = options.maxEntries ?? 2000;
  return {
    consume(clientAddress) {
      const now = options.now?.() ?? Date.now();
      for (const [key, bucket] of buckets) if (bucket.expires <= now) buckets.delete(key);
      const key = clientAddress && clientAddress.length <= 128 ? clientAddress : 'unknown';
      let bucket = buckets.get(key);
      if (!bucket) {
        if (buckets.size >= maxEntries) return { allowed: false, retryAfter: Math.ceil(windowMs / 1000) };
        bucket = { count: 0, expires: now + windowMs };
        buckets.set(key, bucket);
      }
      const retryAfter = Math.max(1, Math.ceil((bucket.expires - now) / 1000));
      if (bucket.count >= 5) return { allowed: false, retryAfter };
      bucket.count += 1;
      return { allowed: true, retryAfter };
    },
  };
}

export function json(data: object, status: number, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders },
  });
}

export const methodNotAllowed = () => json({ error: 'Method not allowed.' }, 405, { Allow: 'POST' });

async function readJson(request: Request, invalidMessage: string): Promise<unknown> {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new FormError(400, 'Please submit your request as JSON.');
  }
  const limit = 16 * 1024;
  const length = request.headers.get('content-length');
  if (length && (!/^\d+$/.test(length) || Number(length) > limit)) {
    throw new FormError(413, 'Your request is too large. Please shorten your message.');
  }
  if (!request.body) throw new FormError(400, invalidMessage);
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new FormError(413, 'Your request is too large. Please shorten your message.');
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return JSON.parse(text);
  } catch (error) {
    if (error instanceof FormError) throw error;
    throw new FormError(400, invalidMessage);
  } finally {
    reader.releaseLock();
  }
}

/** Same-origin check, rate limit, bounded JSON body, then `submit`; every failure becomes a JSON error the form can show. */
export async function handleFormPost(request: Request, options: {
  clientAddress?: string;
  limiter: RateLimiter;
  submit: (input: unknown) => Promise<object>;
  messages: { origin: string; invalid: string; unavailable: string };
}): Promise<Response> {
  const { messages } = options;
  if (request.headers.get('origin') !== new URL(request.url).origin) return json({ error: messages.origin }, 403);
  const attempt = options.limiter.consume(options.clientAddress);
  if (!attempt.allowed) {
    return json({ error: 'Too many requests. Please try again later.' }, 429, { 'Retry-After': String(attempt.retryAfter) });
  }
  try {
    return json({ success: true, ...await options.submit(await readJson(request, messages.invalid)) }, 200);
  } catch (error) {
    return error instanceof FormError
      ? json({ error: error.message }, error.status)
      : json({ error: messages.unavailable }, 503);
  }
}

/** Some local adapters do not expose a remote socket; those requests share a bounded fallback bucket. */
export function clientAddressOf(context: { clientAddress: string }): string | undefined {
  try { return context.clientAddress; } catch { return undefined; }
}
