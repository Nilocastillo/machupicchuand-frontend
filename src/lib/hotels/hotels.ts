import { fetchPublishedList, strapiOrigin } from '@/lib/cms/strapi';
import { blocks, blocksToText, type Block } from '@/lib/cms/blocks';
import { media, type Media } from '@/lib/cms/media';
import type { DestinationRef } from '@/lib/tours/tours';

type GalleryImage = { image: Media; alt?: string | null; caption?: string | null };
export type Hotel = {
  documentId: string;
  name: string;
  stars: number;
  description: Block[];
  coverImage: Media | null;
  gallery: GalleryImage[];
};
export type HotelRecord = Omit<Hotel, 'gallery'> & {
  destination?: DestinationRef | null;
  gallery?: (Omit<GalleryImage, 'image'> & { image?: Media | null })[] | null;
};
export type HotelDestination = {
  name: string;
  slug: string;
  coverImage: Media | null;
  summary: string;
  hotels: Hotel[];
  hotelsPage?: HotelsPage;
};
type HotelCategory = { stars: number; title?: string | null; introduction: Block[] };
type HotelsPage = {
  heroTitle?: string | null;
  heroImage?: Media | null;
  title?: string | null;
  subtitle?: string | null;
  introduction: Block[];
  categories: HotelCategory[];
};
export type DestinationRecord = {
  name: string;
  slug: string;
  content: Block[];
  coverImage?: Media | null;
  hotelsPage?: HotelsPage | null;
};

const destinationKey = (value: string) => value.normalize('NFD')
  .replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');

export function firstParagraph(content: Block[]): string {
  return content.filter(({ type }) => type === 'paragraph')
    .map((paragraph) => blocksToText([paragraph]).trim()).find(Boolean) ?? '';
}

/**
 * The hotels section is built from the CMS only: every published destination that has at least one hotel,
 * in the same order as /destinations/. A destination without hotels (or a hotel without a published
 * destination) produces no page, so /hotels/ never lists an empty city.
 */
export function buildHotelDestinations(entries: DestinationRecord[], records: HotelRecord[], origin?: string): HotelDestination[] {
  const hotelsByDestination = new Map<string, Hotel[]>();
  for (const record of records) {
    const destination = record.destination;
    if (!destination?.slug || !record.documentId || !record.name) continue;
    const gallery = (record.gallery ?? []).flatMap(({ image, alt, caption }) => {
      const photo = media(image, origin);
      return photo ? [{ image: photo, alt, caption }] : [];
    });
    const key = destinationKey(destination.slug);
    hotelsByDestination.set(key, [...(hotelsByDestination.get(key) ?? []), {
      documentId: record.documentId,
      name: record.name,
      stars: record.stars,
      description: blocks(record.description, origin),
      coverImage: media(record.coverImage, origin) ?? gallery[0]?.image ?? null,
      gallery,
    }]);
  }

  return entries.flatMap((entry) => {
    const hotels = hotelsByDestination.get(destinationKey(entry.slug));
    if (!entry.slug || !entry.name || !hotels?.length) return [];
    const destinationCover = media(entry.coverImage, origin);
    const page = entry.hotelsPage;
    return [{
      name: entry.name,
      slug: entry.slug,
      // A hotel photo represents the hotels page better than the destination's landscape.
      coverImage: hotels.find((hotel) => hotel.coverImage)?.coverImage ?? destinationCover,
      summary: firstParagraph(blocks(entry.content, origin)),
      hotels,
      hotelsPage: page ? {
        ...page,
        heroImage: media(page.heroImage, origin) ?? destinationCover,
        introduction: blocks(page.introduction, origin),
        categories: (page.categories ?? []).map((category) => ({
          ...category,
          introduction: blocks(category.introduction, origin),
        })),
      } : destinationCover ? { heroImage: destinationCover, introduction: [], categories: [] } : undefined,
    }];
  });
}

async function readHotelDestinations(): Promise<HotelDestination[]> {
  const [entries, records] = await Promise.all([
    fetchPublishedList<DestinationRecord>('destinations', {
      sort: 'name:asc,slug:asc',
      'populate[hotelsPage]': 'true',
    }, { optional: true }),
    fetchPublishedList<HotelRecord>('hotels', {
      sort: 'stars:desc,name:asc,documentId:asc',
      'populate[destination][fields][0]': 'name',
      'populate[destination][fields][1]': 'slug',
      'populate[coverImage]': 'true',
      'populate[gallery][populate][image]': 'true',
    }, { optional: true }),
  ]);
  return buildHotelDestinations(entries, records, strapiOrigin());
}

let buildHotels: ReturnType<typeof readHotelDestinations> | undefined;
export function getHotelDestinations() {
  return import.meta.env.DEV ? readHotelDestinations() : (buildHotels ??= readHotelDestinations());
}

export async function getTourHotelDestinations(destinations: DestinationRef[] = []) {
  if (!destinations.length) return [];
  const groups = await getHotelDestinations();
  const byDestination = new Map(groups.filter(({ hotels }) => hotels.length > 0)
    .map((group) => [destinationKey(group.slug), group]));
  return [...new Set(destinations.flatMap(({ slug, name }) => {
    const group = byDestination.get(destinationKey(slug || name));
    return group ? [group] : [];
  }))];
}
