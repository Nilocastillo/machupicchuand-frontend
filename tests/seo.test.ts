import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { breadcrumbList, jsonLd, metaDescription, withBrand } from '@/lib/site/seo';
import { tourStructuredData } from '@/lib/tours/tour-structured-data';
import type { Tour } from '@/lib/tours/tours';

const site = new URL('https://tours.example.com');
const tour = (overrides: Partial<Tour> = {}): Tour => ({
  documentId: 'doc', title: 'Classic Machu Picchu', shortTitle: null, slug: 'classic machu', duration: '4 days',
  price: 650, oldPrice: null, currency: 'USD', tag: null, coverImage: null, about: [], itinerarySummary: [],
  whyChooseThisPackage: [], thingsToCarry: [], included: [], excluded: [], additionalInfo: [], itinerary: [],
  faqs: [], categories: [], seo: null, includesHotels: false, booking: { hotelRates: [] },
  destinations: [{ name: 'Cusco' }, { name: ' ' }, { name: 'Machu Picchu' }],
  ...overrides,
});

describe('withBrand', () => {
  it('appends the brand once', () => {
    assert.equal(withBrand('Peru Tours '), 'Peru Tours | Machu Picchu Peru Tours');
    assert.equal(withBrand('Tours by Machu Picchu Peru Tours'), 'Tours by Machu Picchu Peru Tours');
  });
});

describe('metaDescription', () => {
  it('keeps short text and collapses whitespace', () => {
    assert.equal(metaDescription('  Guided   tours\nin Peru '), 'Guided tours in Peru');
    assert.equal(metaDescription('   '), undefined);
    assert.equal(metaDescription(null), undefined);
  });
  it('cuts long text on a word boundary within the limit', () => {
    const text = `${'word '.repeat(40)}end`;
    const result = metaDescription(text, 50)!;
    assert.ok(result.length <= 50);
    assert.ok(result.endsWith('word…'));
  });
});

describe('jsonLd', () => {
  it('cannot close the surrounding script element', () => {
    assert.ok(!jsonLd({ text: '</script><script>alert(1)</script>' }).includes('</script>'));
  });
});

describe('breadcrumbList', () => {
  it('builds absolute, ordered items and needs a site', () => {
    const list = breadcrumbList([{ name: 'Home', path: '/' }, { name: 'Tours', path: '/tours/' }], site)!;
    assert.deepEqual(list.itemListElement.map(({ position, item }) => [position, item]), [
      [1, 'https://tours.example.com/'], [2, 'https://tours.example.com/tours/'],
    ]);
    assert.equal(breadcrumbList([{ name: 'Home', path: '/' }], undefined), undefined);
  });
});

describe('tourStructuredData', () => {
  it('describes the trip, its price, FAQs and breadcrumbs', () => {
    const faqs = [{ question: ' Is it guided? ', answer: [{ type: 'paragraph', children: [{ type: 'text', text: 'Yes,\n always.' }] }] }];
    const [trip, faqPage, breadcrumbs] = tourStructuredData(tour(), { site, description: 'Four days in Cusco.', faqs }) as Record<string, any>[];
    assert.equal(trip['@type'], 'TouristTrip');
    assert.equal(trip.url, 'https://tours.example.com/tours/classic%20machu/');
    assert.deepEqual(trip.offers, {
      '@type': 'Offer', price: 650, priceCurrency: 'USD',
      url: 'https://tours.example.com/tours/classic%20machu/', availability: 'https://schema.org/InStock',
    });
    assert.deepEqual(trip.itinerary.itemListElement.map(({ item }: any) => item.name), ['Cusco', 'Machu Picchu']);
    assert.equal(trip.provider['@id'], 'https://tours.example.com/#organization');
    assert.deepEqual(faqPage.mainEntity[0], {
      '@type': 'Question', name: 'Is it guided?', acceptedAnswer: { '@type': 'Answer', text: 'Yes, always.' },
    });
    assert.equal(breadcrumbs['@type'], 'BreadcrumbList');
  });
  it('omits the offer without a price and the FAQ page without questions', () => {
    const data = tourStructuredData(tour({ price: null }), { site, faqs: [] }) as Record<string, any>[];
    assert.equal(data.length, 2);
    assert.equal(data[0].offers, undefined);
  });
  it('emits nothing without a site URL', () => {
    assert.deepEqual(tourStructuredData(tour(), { site: undefined, faqs: [] }), []);
  });
});
