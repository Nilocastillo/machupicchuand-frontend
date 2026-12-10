import { describe, expect, test } from 'bun:test';
import { mediaSrcset, phoneSrcset, socialVariant } from '../src/lib/cms/media';

const formats = {
  small: { url: '/small.webp', width: 500 },
  medium: { url: '/medium.webp', width: 750 },
  large: { url: '/large.webp', width: 1000 },
};

describe('phoneSrcset', () => {
  test('stops at the large variant while other screens keep the original', () => {
    const image = { url: '/original.webp', width: 2000, formats };
    expect(phoneSrcset(image)).toBe('/small.webp 500w, /medium.webp 750w, /large.webp 1000w');
    expect(mediaSrcset(image)).toBe('/small.webp 500w, /medium.webp 750w, /large.webp 1000w, /original.webp 2000w');
  });

  test('is not used when there is no large variant', () => {
    expect(phoneSrcset({ url: '/original.webp', width: 900, formats: { small: formats.small } })).toBeUndefined();
    expect(phoneSrcset({ url: '/original.webp' })).toBeUndefined();
  });
});

describe('socialVariant', () => {
  test('uses the large variant with its own dimensions', () => {
    const image = { url: '/original.webp', width: 2000, height: 1333, formats: { large: { url: '/large.webp', width: 1000, height: 667 } } };
    expect(socialVariant(image)).toEqual({ url: '/large.webp', width: 1000, height: 667 });
  });

  test('falls back to the original and ignores a missing image', () => {
    expect(socialVariant({ url: '/original.webp', width: 900, height: 600 })).toEqual({ url: '/original.webp', width: 900, height: 600 });
    expect(socialVariant(null)).toBeUndefined();
  });
});
