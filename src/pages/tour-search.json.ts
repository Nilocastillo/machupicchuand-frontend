import type { APIRoute } from 'astro';
import type { SearchTour } from '@/lib/tours/tour-search';
import { getTourCards } from '@/lib/tours/tours';

export const prerender = true;

export const GET: APIRoute = async () => {
  const tours = await getTourCards();
  return Response.json(tours.map(({ slug, title, shortTitle, duration }): SearchTour => ({ slug, title, shortTitle, duration })));
};
