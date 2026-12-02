/** Pure tour-name search shared by /tour-search.json and the header search dialog (no DOM, no server imports). */
export type SearchTour = { slug: string; title: string; shortTitle: string | null; duration: string };
export type IndexedTour = SearchTour & { searchName: string };

export const minQueryLength = 2;

/** Accent- and punctuation-insensitive: "Machu-Picchú" and "machu picchu" match. */
export function normalizeSearch(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '')
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function indexTours(tours: SearchTour[]): IndexedTour[] {
  return tours.map((tour) => ({ ...tour, searchName: normalizeSearch(`${tour.title} ${tour.shortTitle ?? ''}`) }));
}

/** Every word of the query must appear somewhere in the tour name. Expects an already normalised query. */
export function matchTours(tours: IndexedTour[], query: string): IndexedTour[] {
  const words = query.split(' ');
  return tours.filter(({ searchName }) => words.every((word) => searchName.includes(word)));
}

export function resultsMessage(count: number): string {
  return count === 0 ? 'No tours found. Try another name.' : `${count} ${count === 1 ? 'tour' : 'tours'} found`;
}
