import { blocks, type Block } from '@/lib/cms/blocks';
import { media, type Media } from '@/lib/cms/media';
import { fetchPublishedList, strapiOrigin } from '@/lib/cms/strapi';
import { hotelRooms, hotelStars, type HotelRoom } from '@/lib/hotels/hotel-categories';

export interface HotelRate {
  id?: number;
  category: string;
  hotels: Block[];
  singlePrice: number | null;
  doublePrice: number | null;
  triplePrice: number | null;
}

export interface ItineraryDay {
  id?: number;
  day: number;
  title: string;
  description: Block[];
  stats: { label: string; value: string }[];
}

export interface ItinerarySummaryItem {
  title: string;
  description: Block[];
}

export interface Faq {
  id?: number;
  question: string;
  answer: Block[];
}

export interface DestinationRef {
  name: string;
  slug?: string;
  documentId?: string;
}

export interface Tour {
  id?: number;
  documentId: string;
  title: string;
  shortTitle: string | null;
  slug: string;
  duration: string;
  price: number | null;
  oldPrice: number | null;
  currency: string;
  tag: string | null;
  coverImage: Media | null;
  about: Block[];
  itinerarySummary: ItinerarySummaryItem[];
  whyChooseThisPackage: Block[];
  thingsToCarry: Block[];
  included: Block[];
  excluded: Block[];
  additionalInfo: Block[];
  itinerary: ItineraryDay[];
  faqs: Faq[];
  includesHotels?: boolean | null;
  booking: { hotelRates: HotelRate[] };
  categories: { documentId: string; name: string; slug: string }[];
  destinations?: DestinationRef[];
  seo: {
    metaTitle: string | null;
    metaDescription: string | null;
    metaImage?: Media | null;
  } | null;
}

/** An unavailable accommodation remains null; an explicitly free rate remains 0. */
function amount(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function validateCurrency(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !/^[A-Z]{3}$/.test(value)) {
    throw new Error('The published Strapi tour must provide a valid three-letter currency code.');
  }
}

export function formatTourDestinations(destinations: Tour['destinations']): string {
  return [...new Set(destinations?.map(({ name }) => name.trim()).filter(Boolean))].join(', ');
}

function normalizeTour(tour: Tour, origin?: string): Tour {
  if (!tour?.title || !tour.slug || !tour.duration) {
    throw new Error('The first Strapi tour is missing its title, slug, or duration.');
  }
  validateCurrency(tour.currency);
  return {
    ...tour,
    shortTitle: tour.shortTitle ?? null,
    tag: tour.tag ?? null,
    price: amount(tour.price),
    oldPrice: amount(tour.oldPrice),
    coverImage: media(tour.coverImage, origin),
    about: blocks(tour.about, origin),
    itinerarySummary: (tour.itinerarySummary ?? []).map(({ title, description }) => ({
      title,
      description: blocks(description, origin),
    })),
    whyChooseThisPackage: blocks(tour.whyChooseThisPackage, origin),
    thingsToCarry: blocks(tour.thingsToCarry, origin),
    included: blocks(tour.included, origin),
    excluded: blocks(tour.excluded, origin),
    additionalInfo: blocks(tour.additionalInfo, origin),
    itinerary: (tour.itinerary ?? []).map((day) => ({
      ...day,
      description: blocks(day.description, origin),
      stats: day.stats ?? [],
    })).sort((a, b) => a.day - b.day),
    faqs: (tour.faqs ?? []).map((faq) => ({ ...faq, answer: blocks(faq.answer, origin) })),
    booking: {
      hotelRates: (tour.booking?.hotelRates ?? []).map((rate) => ({
        ...rate,
        hotels: blocks(rate.hotels, origin),
        singlePrice: amount(rate.singlePrice),
        doublePrice: amount(rate.doublePrice),
        triplePrice: amount(rate.triplePrice),
      })),
    },
    categories: tour.categories ?? [],
    seo: tour.seo ? { ...tour.seo, metaImage: media(tour.seo.metaImage, origin) } : null,
  };
}

/** Server/build-only fetch. No saved content is substituted for the published CMS data. */
export async function getTours(): Promise<Tour[]> {
  const tours = await fetchPublishedList<Tour>('tours', { sort: 'slug:asc' });
  return tours.map((tour) => normalizeTour(tour, strapiOrigin()));
}

export async function getTourBySlug(slug: string): Promise<Tour | null> {
  const [tour] = await fetchPublishedList<Tour>('tours', { 'filters[slug][$eq]': slug }, { limit: 1 });
  return tour ? normalizeTour(tour, strapiOrigin()) : null;
}

export type TourCardData = Pick<Tour, 'slug' | 'title' | 'shortTitle' | 'duration' | 'coverImage' | 'destinations'>;

export async function getTourCards(
  filter?: { field: 'categories' | 'destinations'; slug: string },
  limit?: number,
): Promise<TourCardData[]> {
  const query: Record<string, string> = { sort: 'publishedAt:desc,slug:asc' };
  for (const [index, field] of ['slug', 'title', 'shortTitle', 'duration'].entries()) {
    query[`fields[${index}]`] = field;
  }
  if (filter) query[`filters[${filter.field}][slug][$eq]`] = filter.slug;
  const tours = await fetchPublishedList<TourCardData>('tours', query, { limit });
  return tours.map((tour) => ({ ...tour, coverImage: media(tour.coverImage, strapiOrigin()) }));
}

export function tourIncludesHotels(tour: Pick<Tour, 'includesHotels'>): boolean {
  return tour.includesHotels !== false;
}

type BookableHotelRate = HotelRate & { id: number };

export type TourBooking =
  | { mode: 'tour'; price: number | null }
  | { mode: 'hotel'; price: number; rates: BookableHotelRate[]; initialRate: BookableHotelRate; initialRoom: HotelRoom };

export function getTourBooking(tour: Pick<Tour, 'includesHotels' | 'price' | 'booking'>): TourBooking {
  const base: TourBooking = { mode: 'tour', price: tour.price };
  if (!tourIncludesHotels(tour)) return base;

  const rooms = Object.keys(hotelRooms) as HotelRoom[];
  const rates = tour.booking.hotelRates.filter((rate): rate is BookableHotelRate => (
    typeof rate.id === 'number' && Number.isSafeInteger(rate.id) && rate.id > 0 && Boolean(rate.category.trim())
  ));
  const pricedHotels = rates.flatMap((rate) => {
    if (hotelStars(rate.category) === null) return [];
    const room = rooms.find((room) => rate[`${room}Price`] !== null);
    return room ? [{ rate, room }] : [];
  });
  const initial = pricedHotels.find(({ rate }) => hotelStars(rate.category) === 3) ?? pricedHotels[0];
  if (!initial) return base;
  const { rate, room } = initial;
  return { mode: 'hotel', price: rate[`${room}Price`]!, rates, initialRate: rate, initialRoom: room };
}

export function formatPrice(value: number, currency: string, currencyDisplay: 'symbol' | 'code' = 'symbol'): string {
  validateCurrency(currency);
  if (!Number.isFinite(value) || value < 0) {
    throw new Error('A price must be a finite non-negative amount supplied by Strapi.');
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    currencyDisplay,
    maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
  }).format(value);
}
