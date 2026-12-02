/** Hotel categories and room types as the CMS spells them (e.g. "3 Star", "Hotel 4", "Sin hotel"). */
export function hotelStars(category: string): number | null {
  const match = category.trim().match(/^(?:hotel\s+)?([2-5])\b/i);
  return match ? Number(match[1]) : null;
}

export function isNoHotel(category: string): boolean {
  return /^(?:sin\s+hotel|no[\s-]+hotel)$/i.test(category.trim());
}

export function hotelCategoryLabel(category: string): string {
  if (isNoHotel(category)) return 'No hotel';
  const stars = hotelStars(category);
  return stars === null ? category : `${stars}-star hotel`;
}

export const hotelRooms = { double: 'Double', single: 'Single', triple: 'Triple' } as const;
export type HotelRoom = keyof typeof hotelRooms;
