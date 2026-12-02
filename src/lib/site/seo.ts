import { siteName } from '@/lib/site/site-config';

export const organizationId = '#organization';

/** Appends the brand once, so Strapi titles that already carry it stay untouched. */
export function withBrand(title: string): string {
  const trimmed = title.trim();
  return trimmed.toLowerCase().includes(siteName.toLowerCase()) ? trimmed : `${trimmed} | ${siteName}`;
}

/** Collapses whitespace and cuts on the last word boundary that fits, adding an ellipsis. */
export function metaDescription(text: string | null | undefined, max = 160): string | undefined {
  const clean = text?.replace(/\s+/g, ' ').trim();
  if (!clean) return undefined;
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const boundary = cut.lastIndexOf(' ');
  return `${(boundary > max * 0.6 ? cut.slice(0, boundary) : cut).replace(/[\s,;:.–—-]+$/, '')}…`;
}

/** Serialises JSON-LD safely for inline <script>: "<" cannot close the element early. */
export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export function absoluteUrl(path: string, site: URL | undefined): string | undefined {
  return site ? new URL(path, site).href : undefined;
}

export type Crumb = { name: string; path: string };

export function breadcrumbList(crumbs: Crumb[], site: URL | undefined) {
  if (!site || crumbs.length === 0) return undefined;
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map(({ name, path }, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name,
      item: new URL(path, site).href,
    })),
  };
}
