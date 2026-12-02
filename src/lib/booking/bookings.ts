import {
  createRateLimiter, emailConfiguration, emailSubject, field, FormError, formData, handleFormPost, renderEmail,
  requestId as parseRequestId, sendEmail, validEmail, type RateLimiter,
} from '@/lib/forms/form-api';
import { blocksToText } from '@/lib/cms/blocks';
import { todayInPeru } from '@/lib/booking/peru-date';
import { formatPrice, getTourBooking, type HotelRate, type Tour } from '@/lib/tours/tours';
import { hotelRooms, isNoHotel, type HotelRoom } from '@/lib/hotels/hotel-categories';

export interface BookingRequest {
  tourSlug: string;
  accommodation?: { rateId: number; category: string; room?: HotelRoom };
  departure: string;
  travelers: number;
  name: string;
  email: string;
  phone: string;
  message: string;
  website: string;
  requestId: string;
}

export interface BookingEnvironment {
  RESEND_API_KEY?: string;
  CONTACT_FROM_EMAIL?: string;
  CONTACT_TO_EMAIL?: string;
}

export interface BookingDependencies {
  env: BookingEnvironment;
  fetchTour: (slug: string) => Promise<Tour | null>;
  fetch?: typeof globalThis.fetch;
  now?: () => Date;
}

/** Booking failures use the shared form error, so callers and tests can keep checking `instanceof BookingError`. */
export const BookingError = FormError;
export type BookingError = FormError;

const fields = new Set([
  'tourSlug', 'rateId', 'category', 'room', 'departure', 'travelers', 'name', 'email',
  'phone', 'message', 'website', 'requestId',
]);
const unavailable = 'Booking requests are temporarily unavailable. Please try again later.';
const providerFailure = 'Your request could not be sent. Please try again.';

export function validateBookingRequest(input: unknown, now = new Date()): BookingRequest {
  // Prices, destinations and sender addresses never come from the browser.
  const data = formData(input, fields, 'Please check your booking details.');
  const tourSlug = field(data.tourSlug, 'tour', 200);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(tourSlug)) throw new BookingError(400, 'Please select a valid tour.');
  let accommodation: BookingRequest['accommodation'];
  if (['rateId', 'category', 'room'].some((key) => Object.hasOwn(data, key))) {
    if (typeof data.rateId !== 'number' || !Number.isSafeInteger(data.rateId) || data.rateId < 1) {
      throw new BookingError(400, 'Please select a valid hotel rate.');
    }
    const category = field(data.category, 'hotel category', 80);
    const noHotel = isNoHotel(category);
    const { room } = data;
    if ((!noHotel || room !== undefined) && (typeof room !== 'string' || !Object.hasOwn(hotelRooms, room))) {
      throw new BookingError(400, 'Please select a valid room type.');
    }
    accommodation = { rateId: data.rateId, category, ...(noHotel ? {} : { room: room as HotelRoom }) };
  }
  const departure = field(data.departure, 'departure date', 10);
  const parsedDate = new Date(`${departure}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(departure) || !Number.isFinite(parsedDate.getTime())
    || parsedDate.toISOString().slice(0, 10) !== departure || departure < todayInPeru(now)) {
    throw new BookingError(400, 'Please select a valid departure date that is not in the past.');
  }
  if (typeof data.travelers !== 'number' || !Number.isInteger(data.travelers) || data.travelers < 1 || data.travelers > 100) {
    throw new BookingError(400, 'Please enter between 1 and 100 travelers.');
  }
  const name = field(data.name, 'name', 120);
  const email = field(data.email, 'email address', 254);
  if (!validEmail(email)) throw new BookingError(400, 'Please enter a valid email address.');
  const phone = field(data.phone, 'phone number', 40, true);
  const message = field(data.message, 'message', 2000, true, true);
  const requestId = parseRequestId(data.requestId);
  return {
    tourSlug, accommodation, departure,
    travelers: data.travelers, name, email, phone, message, website: '', requestId,
  };
}

export function createBookingService(dependencies: BookingDependencies) {
  return async (input: unknown): Promise<{ id: string }> => {
    const booking = validateBookingRequest(input, dependencies.now?.() ?? new Date());
    const config = emailConfiguration({
      key: dependencies.env.RESEND_API_KEY, from: dependencies.env.CONTACT_FROM_EMAIL, to: dependencies.env.CONTACT_TO_EMAIL,
    }, unavailable);
    let tour: Tour | null;
    try {
      tour = await dependencies.fetchTour(booking.tourSlug);
    } catch {
      throw new BookingError(503, unavailable);
    }
    if (!tour || tour.slug !== booking.tourSlug) throw new BookingError(400, 'This tour is no longer available.');
    const options = getTourBooking(tour);
    const { accommodation } = booking;
    let rate: HotelRate | undefined;
    if (options.mode === 'hotel' && accommodation) {
      const rates = options.rates.filter(({ id, category }) => id === accommodation.rateId && category === accommodation.category);
      if (rates.length !== 1) throw new BookingError(409, 'Hotel rates changed. Refresh the page and select your hotel again.');
      rate = rates[0];
    } else if (options.mode === 'hotel' || accommodation) {
      throw new BookingError(409, 'The booking options changed. Refresh this page and try again.');
    }
    const room = rate && !isNoHotel(rate.category) ? accommodation?.room : undefined;
    const accommodationPrice = rate && room ? rate[`${room}Price`] : null;
    const price = accommodationPrice ?? tour.price;
    const tourOnly = room !== undefined && accommodationPrice === null;
    const formatAmount = (amount: number | null) => amount === null ? 'On request' : `${tour.currency} ${formatPrice(amount, tour.currency)}`;
    let priceLabel: string;
    let totalLabel: string;
    try {
      priceLabel = formatAmount(price);
      totalLabel = formatAmount(price === null ? null : price * booking.travelers);
    } catch {
      throw new BookingError(503, unavailable);
    }
    const hotels = rate && room ? blocksToText(rate.hotels) : '';
    const details = [
      ['Tour', tour.title], ['Duration', tour.duration],
      ...(rate && room ? [
        ['Hotel category', rate.category], ['Room type', hotelRooms[room]],
        ...(tourOnly ? [['Hotel rate', 'On request'], ['Base tour price', priceLabel]] : [['Accommodation price', priceLabel]]),
      ] : [...(rate ? [['Accommodation', 'No hotel']] : []), ['Tour price', priceLabel]]),
      [tourOnly ? 'Estimated tour total' : 'Estimated total', totalLabel],
      ['Preferred departure', booking.departure], ['Travelers', String(booking.travelers)],
      ['Guest name', booking.name], ['Email', booking.email],
      ...(booking.phone ? [['Phone', booking.phone]] : []),
      ...(hotels ? [['Hotels', hotels]] : []),
      ...(booking.message ? [['Message', booking.message]] : []),
    ];
    const { text, html } = renderEmail({
      eyebrow: 'Tour reservation',
      title: 'New booking request',
      textTitle: 'New tour booking request',
      rows: details as [string, string][],
      footer: 'This is a booking request. Availability and final prices require confirmation.',
    });
    const message = {
      from: config.from,
      to: [config.to],
      reply_to: booking.email,
      subject: emailSubject(`Booking request — ${tour.title}`),
      html,
      text,
    };
    const id = await sendEmail({
      key: config.key,
      message,
      idempotencyPrefix: 'booking',
      idempotencySeed: { requestId: booking.requestId, rateId: rate?.id ?? null },
      failureMessage: providerFailure,
      fetch: dependencies.fetch,
    });
    return { id };
  };
}

export type BookingRateLimiter = RateLimiter;

/** Per-process limiter with a fixed capacity and expiring buckets; never trusts forwarding headers. */
export const createBookingRateLimiter = createRateLimiter;

export function handleBookingPost(request: Request, options: {
  clientAddress?: string;
  limiter: BookingRateLimiter;
  submit: (input: unknown) => Promise<{ id: string }>;
}): Promise<Response> {
  return handleFormPost(request, {
    ...options,
    messages: { origin: 'Please submit this request from the tour website.', invalid: 'Please check your booking details.', unavailable },
  });
}
