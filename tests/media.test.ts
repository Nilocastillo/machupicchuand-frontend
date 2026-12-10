import { describe, expect, test } from 'bun:test';
import { mediaSrcset, phoneSrcset } from '../src/lib/cms/media';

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
