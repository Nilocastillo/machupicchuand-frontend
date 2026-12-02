import type { APIRoute } from 'astro';
import { createBookingRateLimiter, createBookingService, handleBookingPost } from '@/lib/booking/bookings';
import { env } from '@/lib/env';
import { getTourBySlug } from '@/lib/tours/tours';

export const prerender = false;
const limiter = createBookingRateLimiter();

export const POST: APIRoute = async (context) => {
  let clientAddress: string | undefined;
  // Some local adapters do not expose a remote socket; share a bounded fallback bucket.
  try { clientAddress = context.clientAddress; } catch { clientAddress = undefined; }
  const submit = createBookingService({
    env: {
      RESEND_API_KEY: env.RESEND_API_KEY,
      CONTACT_FROM_EMAIL: env.CONTACT_FROM_EMAIL,
      CONTACT_TO_EMAIL: env.CONTACT_TO_EMAIL,
    },
    fetchTour: getTourBySlug,
  });
  return handleBookingPost(context.request, { clientAddress, limiter, submit });
};

export const ALL: APIRoute = () => new Response(JSON.stringify({ error: 'Method not allowed.' }), {
  status: 405,
  headers: { Allow: 'POST', 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});
