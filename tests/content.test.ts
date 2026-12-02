import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { blocksToText, hasBlockContent, type Block } from '@/lib/cms/blocks';
import { media, mediaSrcset } from '@/lib/cms/media';
import { hotelCategoryLabel, hotelStars, isNoHotel } from '@/lib/hotels/hotel-categories';
import { hotelPairs, hotelSummary } from '@/lib/hotels/rate-hotels';
import { buildHotelDestinations } from '@/lib/hotels/hotels';
import { indexTours, matchTours, normalizeSearch, resultsMessage } from '@/lib/tours/tour-search';

const paragraph = (text: string): Block => ({ type: 'paragraph', children: [{ type: 'text', text }] });

describe('blocks', () => {
  it('ignores empty paragraphs when deciding whether to show a section', () => {
    assert.equal(hasBlockContent([paragraph('  ')]), false);
    assert.equal(hasBlockContent([paragraph('Hello')]), true);
  });
  it('flattens blocks to text, one line per top-level block', () => {
    assert.equal(blocksToText([paragraph('One'), paragraph('Two')]), 'One\nTwo');
  });
});

describe('media', () => {
  it('resolves relative Strapi URLs and drops unsafe ones', () => {
    assert.equal(media({ url: '/uploads/a.jpg' }, 'https://cms.example.com')?.url, 'https://cms.example.com/uploads/a.jpg');
    assert.equal(media({ url: 'javascript:alert(1)' }, 'https://cms.example.com'), null);
  });
  it('builds a srcset sorted by width', () => {
    const image = { url: 'https://cms/a.jpg', width: 1600, formats: { small: { url: 'https://cms/s.jpg', width: 500 } } };
    assert.equal(mediaSrcset(image), 'https://cms/s.jpg 500w, https://cms/a.jpg 1600w');
  });
});

describe('hotel categories', () => {
  it('reads stars and "no hotel" as the CMS spells them', () => {
    assert.equal(hotelStars('3 estrellas'), 3);
    assert.equal(hotelStars('Hotel 4'), 4);
    assert.equal(hotelStars('Lodge'), null);
    assert.equal(isNoHotel('Sin hotel'), true);
    assert.equal(hotelCategoryLabel('5 estrellas'), '5-star hotel');
    assert.equal(hotelCategoryLabel('No-hotel'), 'No hotel');
    assert.equal(hotelCategoryLabel('Lodge'), 'Lodge');
  });
});

describe('tour search', () => {
  const tours = indexTours([
    { slug: 'a', title: 'Machu Picchú by train', shortTitle: null, duration: '1 day' },
    { slug: 'b', title: 'Sacred Valley', shortTitle: 'Valle Sagrado', duration: '1 day' },
  ]);
  it('matches every word, ignoring accents, case and punctuation', () => {
    assert.deepEqual(matchTours(tours, normalizeSearch('PICCHU, train')).map(({ slug }) => slug), ['a']);
    assert.deepEqual(matchTours(tours, normalizeSearch('valle')).map(({ slug }) => slug), ['b']);
    assert.deepEqual(matchTours(tours, normalizeSearch('lima')), []);
  });
  it('describes the result count', () => {
    assert.equal(resultsMessage(0), 'No tours found. Try another name.');
    assert.equal(resultsMessage(1), '1 tour found');
  });
});

describe('rate hotels', () => {
  it('pairs places with hotels and summarises them on one line', () => {
    const blocks = [paragraph('Cusco'), paragraph('Hotel Andino'), paragraph('Aguas Calientes'), paragraph('Inti Lodge')];
    assert.deepEqual(hotelPairs(blocks), [{ place: 'Cusco', hotel: 'Hotel Andino' }, { place: 'Aguas Calientes', hotel: 'Inti Lodge' }]);
    assert.equal(hotelSummary(blocks), 'Cusco: Hotel Andino · Aguas Calientes: Inti Lodge');
  });
  it('falls back to the text as written', () => {
    assert.equal(hotelPairs([paragraph('Hotel Andino')]), null);
    assert.equal(hotelSummary([paragraph(' Hotel  Andino ')]), 'Hotel Andino');
    assert.equal(hotelSummary([]), undefined);
  });
});

describe('buildHotelDestinations', () => {
  const destination = (slug: string, name: string) => ({ slug, name, content: [paragraph(`${name} summary`)] });
  const hotel = (documentId: string, slug: string | null) => ({
    documentId, name: `Hotel ${documentId}`, stars: 3, description: [], coverImage: null, gallery: [],
    destination: slug ? { slug, name: slug } : null,
  });

  it('lists only published destinations that have hotels, in destination order', () => {
    const groups = buildHotelDestinations(
      [destination('cusco', 'Cusco'), destination('lima', 'Lima'), destination('amazon', 'Amazon')],
      [hotel('a', 'lima'), hotel('b', 'cusco'), hotel('c', 'cusco'), hotel('d', 'arequipa'), hotel('e', null)],
    );
    assert.deepEqual(groups.map(({ slug, hotels }) => [slug, hotels.length]), [['cusco', 2], ['lima', 1]]);
    assert.equal(groups[0].summary, 'Cusco summary');
  });

  it('matches hotel and destination slugs regardless of accents or separators', () => {
    const groups = buildHotelDestinations([destination('machu-picchu', 'Machu Picchu')], [hotel('a', 'Machu_Picchú')]);
    assert.equal(groups.length, 1);
  });
});
