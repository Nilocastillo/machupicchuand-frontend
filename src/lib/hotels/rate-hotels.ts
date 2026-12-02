import { blocksToText, type Block } from '@/lib/cms/blocks';

export type HotelPair = { place: string; hotel: string };

/**
 * Editors write a rate's hotels as alternating lines ("Cusco" / "Hotel name").
 * Returns place → hotel pairs when the content has exactly that shape, otherwise null (render it as written).
 */
export function hotelPairs(blocks: Block[]): HotelPair[] | null {
  const lines = blocks.map((block) => block.type === 'paragraph' ? blocksToText([block]).trim() : null);
  if (lines.length < 2 || lines.length % 2 !== 0 || lines.some((line) => !line)) return null;
  return Array.from({ length: lines.length / 2 }, (_, index) => ({ place: lines[index * 2]!, hotel: lines[index * 2 + 1]! }));
}

/** One line that tells two rates of the same category apart: "Cusco: Hotel X · Aguas Calientes: Hotel Y". */
export function hotelSummary(blocks: Block[]): string | undefined {
  const pairs = hotelPairs(blocks);
  const text = pairs
    ? pairs.map(({ place, hotel }) => `${place}: ${hotel}`).join(' · ')
    : blocksToText(blocks).replace(/\s+/g, ' ').trim();
  return text || undefined;
}
