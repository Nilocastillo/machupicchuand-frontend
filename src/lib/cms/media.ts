/** Image fields as Strapi returns them, normalised to absolute http(s) URLs. */
export interface Media {
  url: string;
  alternativeText?: string | null;
  caption?: string | null;
  width?: number;
  height?: number;
  formats?: Record<string, { url: string; width?: number; height?: number }>;
}

export function imageUrl(value: string | undefined, origin?: string): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const url = value.trim();
  if (!origin && /^\/(?!\/)/.test(url)) return url;
  try {
    const parsed = origin ? new URL(url, origin) : new URL(url);
    return ['https:', 'http:'].includes(parsed.protocol) ? parsed.href : undefined;
  } catch {
    return undefined;
  }
}

function dimension(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

export function media(image: Media | null | undefined, origin?: string): Media | null {
  const url = imageUrl(image?.url, origin);
  if (!image || !url) return null;
  return {
    ...image,
    url,
    width: dimension(image.width),
    height: dimension(image.height),
    formats: Object.fromEntries(
      Object.entries(image.formats ?? {}).flatMap(([name, format]) => {
        const formatUrl = imageUrl(format.url, origin);
        return formatUrl ? [[name, {
          ...format,
          url: formatUrl,
          width: dimension(format.width),
          height: dimension(format.height),
        }]] : [];
      }),
    ),
  };
}

function srcsetOf(images: { url: string; width?: number }[]): string | undefined {
  const sources = new Map<number, string>();
  for (const { url, width } of images) {
    if (width) sources.set(width, url);
  }
  if (sources.size === 0) return undefined;
  return [...sources].sort(([a], [b]) => a - b)
    .map(([width, url]) => `${url} ${width}w`).join(', ');
}

export function mediaSrcset(image: Media): string | undefined {
  return srcsetOf([...Object.values(image.formats ?? {}), image]);
}

/** Variants only, without the original. Undefined when there is no large variant to stop at. */
export function phoneSrcset(image: Media): string | undefined {
  return image.formats?.large?.width ? srcsetOf(Object.values(image.formats)) : undefined;
}

/** Social previews need about 1000px: the large variant, or the original when there is none. */
export function socialVariant(image: Media | null | undefined) {
  if (!image) return undefined;
  const { url, width, height } = image.formats?.large ?? image;
  return { url, width, height };
}
