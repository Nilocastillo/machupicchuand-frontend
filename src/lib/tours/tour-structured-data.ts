import { blocksToText } from '@/lib/cms/blocks';
import { breadcrumbList, organizationId } from '@/lib/site/seo';
import { links } from '@/lib/site/site-config';
import { tourPath } from '@/lib/site/routes';
import { getTourBooking, type Faq, type Tour } from '@/lib/tours/tours';

/**
 * JSON-LD for a tour page: the trip (with its starting price), its FAQs and the breadcrumb trail.
 * Returns nothing without a site URL, because every schema.org URL must be absolute.
 */
export function tourStructuredData(tour: Tour, options: { site: URL | undefined; description?: string; faqs: Faq[] }) {
  const { site, description, faqs } = options;
  if (!site) return [];
  const url = new URL(tourPath(tour.slug), site).href;
  const price = getTourBooking(tour).price;
  const destinations = (tour.destinations ?? []).filter(({ name }) => name.trim());

  const trip = {
    '@context': 'https://schema.org',
    '@type': 'TouristTrip',
    name: tour.title,
    ...(description ? { description } : {}),
    url,
    ...(tour.coverImage ? { image: new URL(tour.coverImage.url, site).href } : {}),
    ...(destinations.length ? { itinerary: {
      '@type': 'ItemList',
      itemListElement: destinations.map(({ name }, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        item: { '@type': 'Place', name: name.trim() },
      })),
    } } : {}),
    provider: { '@id': new URL(organizationId, site).href },
    ...(price !== null ? { offers: {
      '@type': 'Offer',
      price,
      priceCurrency: tour.currency,
      url,
      availability: 'https://schema.org/InStock',
    } } : {}),
  };

  const faqPage = faqs.length > 0 && {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question.trim(),
      acceptedAnswer: { '@type': 'Answer', text: blocksToText(faq.answer).replace(/\s+/g, ' ').trim() },
    })),
  };

  const breadcrumbs = breadcrumbList([
    { name: 'Home', path: '/' },
    { name: links.tours.label, path: links.tours.href },
    { name: tour.title, path: tourPath(tour.slug) },
  ], site);

  return [trip, faqPage, breadcrumbs].filter(Boolean);
}
