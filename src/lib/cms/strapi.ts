import { env } from '@/lib/env';

type Query = Record<string, string>;
type PublishedResponse<T> = { data: T; meta?: { pagination?: { pageCount: number } } };

export function strapiOrigin(): string {
  const origin = env.STRAPI_URL;
  if (!origin) throw new Error('Set STRAPI_URL to load published content from Strapi.');
  return origin.replace(/\/$/, '');
}

export async function fetchPublished<T>(
  resource: string,
  query: Query = {},
  { optional = false } = {},
): Promise<PublishedResponse<T> | null> {
  const endpoint = new URL(`${strapiOrigin()}/api/${resource}`);
  endpoint.searchParams.set('status', 'published');
  for (const [key, value] of Object.entries(query)) endpoint.searchParams.set(key, value);

  const token = env.STRAPI_API_TOKEN;
  const response = await fetch(endpoint, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    cache: 'no-store',
    signal: AbortSignal.timeout(12_000),
  });
  if (optional && [401, 403, 404].includes(response.status)) return null;
  if (!response.ok) {
    throw new Error(`Strapi ${resource} request failed (${response.status}). Check STRAPI_URL and read permissions.`);
  }
  return response.json() as Promise<PublishedResponse<T>>;
}

export async function fetchPublishedList<T>(
  resource: string,
  query: Query,
  { optional = false, limit }: { optional?: boolean; limit?: number } = {},
): Promise<T[]> {
  const fetchPage = async (page: number) => {
    const result = await fetchPublished<T[]>(resource, {
      ...query,
      'pagination[page]': String(page),
      'pagination[pageSize]': String(limit ?? 50),
    }, { optional });
    if (result && !Array.isArray(result.data)) {
      throw new Error(`Strapi returned an invalid ${resource} list.`);
    }
    return result;
  };
  const first = await fetchPage(1);
  if (!first) return [];
  const records = [...first.data];
  const pageCount = limit ? 1 : first.meta?.pagination?.pageCount ?? 1;
  for (let page = 2; page <= pageCount; page++) {
    records.push(...((await fetchPage(page))?.data ?? []));
  }
  return records;
}
