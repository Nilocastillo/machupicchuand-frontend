import { fetchPublishedList, strapiOrigin } from '@/lib/cms/strapi';
import { blocks, type Block } from '@/lib/cms/blocks';
import { media, type Media } from '@/lib/cms/media';

type Seo = { metaTitle?: string | null; metaDescription?: string | null; metaImage?: Media | null };
export type Collection = 'categories' | 'destinations' | 'blog';
export type EditorialEntry = {
  slug: string;
  name?: string;
  title?: string;
  description?: string;
  content: Block[];
  coverImage?: Media | null;
  seo?: Seo | null;
};
export type { SiteLink as NavItem } from '@/lib/site/site-config';

export async function getEditorialEntries(collection: Collection) {
  const isBlog = collection === 'blog';
  const entries = await fetchPublishedList<EditorialEntry>(
    isBlog ? 'blogs' : collection,
    { sort: isBlog ? 'publishedAt:desc,slug:asc' : 'name:asc,slug:asc' },
    { optional: true },
  );
  const origin = strapiOrigin();
  return entries.map((entry) => ({
    ...entry,
    content: blocks(entry.content, origin),
    coverImage: media(entry.coverImage, origin),
    seo: entry.seo ? { ...entry.seo, metaImage: media(entry.seo.metaImage, origin) } : null,
  }));
}

export function entryHref(collection: Collection, slug: string) {
  return `/${collection}/${encodeURIComponent(slug)}/`;
}

type EntryNames = Pick<EditorialEntry, 'name' | 'title' | 'slug'>;
/** Short label for cards and menus: the name ("Cusco") wins over the long title. */
export const entryName = ({ name, title, slug }: EntryNames) => name || title || slug;
/** Page heading: the long title ("Cusco travel guide") wins over the name. */
export const entryHeading = ({ name, title, slug }: EntryNames) => title || name || slug;

export type EntryCard = { title: string; href: string; image?: Media | null; detail?: string | null };

export async function getEntryCards(collection: Collection): Promise<EntryCard[]> {
  return (await getEditorialEntries(collection)).map((entry) => ({
    title: entryName(entry),
    detail: entry.description,
    image: entry.coverImage,
    href: entryHref(collection, entry.slug),
  }));
}

async function readNavigation() {
  const collections = ['categories', 'destinations'] as const;
  return Promise.all(collections.map(async (collection) => {
    const entries = await fetchPublishedList<{ name: string; slug: string }>(collection, {
      'fields[0]': 'name',
      'fields[1]': 'slug',
      sort: 'name:asc,slug:asc',
    }, { optional: true });
    return entries.map(({ name, slug }) => ({ label: name, href: entryHref(collection, slug) }));
  }));
}

let buildNavigation: ReturnType<typeof readNavigation> | undefined;
export function getNavigation() {
  return import.meta.env.DEV ? readNavigation() : (buildNavigation ??= readNavigation());
}
