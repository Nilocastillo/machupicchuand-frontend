import { hotelCategoryLabel, isNoHotel } from '@/lib/hotels/hotel-categories';

/**
 * Pure booking-form logic shared by the <tour-booking> element: pricing, labels and the request payload.
 * No DOM and no server imports, so it runs in the browser and under `bun test`.
 */
export type Room = 'single' | 'double' | 'triple';

export type ClientRate = {
  id: number;
  category: string;
  noHotel: boolean;
  label: string;
  singlePrice: number | null;
  doublePrice: number | null;
  triplePrice: number | null;
};

export type Quote = { unit: number | null; total: number | null; tourOnly: boolean };

/**
 * Per-person price from the chosen hotel and room, falling back to the tour's base price.
 * `tourOnly` flags a hotel without a price for that room, quoted at the tour price alone.
 * `travelers` is null when the field is invalid, so no total is shown.
 */
export function quote(rate: ClientRate | undefined, room: Room | undefined, basePrice: number | null, travelers: number | null): Quote {
  const hotelPrice = rate && !rate.noHotel && room ? rate[`${room}Price`] : null;
  const unit = hotelPrice ?? basePrice;
  return {
    unit,
    total: unit !== null && travelers !== null ? unit * travelers : null,
    tourOnly: Boolean(rate && !rate.noHotel && hotelPrice === null && basePrice !== null),
  };
}

export function selectionLabel(rate: ClientRate | undefined, roomLabel: string | undefined): string {
  if (!rate) return 'Tour price';
  return rate.noHotel || !roomLabel ? rate.label : `${rate.label} · ${roomLabel}`;
}

export function totalLabel(tourOnly: boolean): string {
  return tourOnly ? 'Estimated tour total' : 'Estimated total';
}

export function priceLabel(price: number | null, currency: string): string {
  if (price === null) return 'On request';
  return new Intl.NumberFormat('en-US', {
    style: 'currency', currency, currencyDisplay: 'code', maximumFractionDigits: Number.isInteger(price) ? 0 : 2,
  }).format(price);
}

export function travelersLabel(count: number): string {
  return `${count} ${count === 1 ? 'traveler' : 'travelers'}`;
}

/** Departure dates are calendar days: format them in UTC so no time zone shifts the day. */
export function departureLabel(isoDate: string): string {
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${isoDate}T00:00:00Z`));
}

export type BookingPayload = {
  tourSlug: string;
  rateId?: number;
  category?: string;
  room?: Room;
  departure: string;
  travelers: number;
  name: string;
  email: string;
  phone: string;
  message: string;
  website: string;
};

export function bookingPayload(input: {
  tourSlug: string;
  rate: ClientRate | undefined;
  room: Room | undefined;
  departure: string;
  travelers: string;
  name: string;
  email: string;
  phone: string;
  message: string;
  website: string;
}): BookingPayload {
  const { tourSlug, rate, room, departure, travelers, name, email, phone, message, website } = input;
  return {
    tourSlug,
    ...(rate && { rateId: rate.id, category: rate.category }),
    ...(rate && !rate.noHotel && room && { room }),
    departure,
    travelers: Number(travelers),
    name: name.trim(),
    email: email.trim(),
    phone: phone.trim(),
    message: message.trim(),
    website: website.trim(),
  };
}

const genericFailure = 'Your request could not be sent. Please try again.';

/** Reads the API response: the booking reference on success, or the message to show the traveler. */
export function readBookingResponse(ok: boolean, data: unknown): { reference?: string } {
  const result = data && typeof data === 'object' ? data as Record<string, unknown> : null;
  if (!ok || result?.success !== true) {
    const detail = typeof result?.error === 'string' ? result.error : typeof result?.message === 'string' ? result.message : undefined;
    throw new Error(detail || genericFailure);
  }
  return typeof result.id === 'string' && result.id ? { reference: result.id } : {};
}

/** Network failures and timeouts get the generic message; API messages are shown as written. */
export function failureMessage(failure: unknown): string {
  return failure instanceof Error && !(failure instanceof TypeError) && failure.name !== 'TimeoutError'
    ? failure.message
    : genericFailure;
}

const rooms: Room[] = ['single', 'double', 'triple'];

/** Lowest per-person price for one hotel category; "no hotel" and unpriced categories fall back to the tour price. */
export function rateFromPrice(rate: ClientRate, basePrice: number | null): number | null {
  if (rate.noHotel) return basePrice;
  const priced = rooms.flatMap((room) => rate[`${room}Price`] ?? []);
  return priced.length ? Math.min(...priced) : basePrice;
}

/** The "From … per person" headline: the cheapest option the traveler can actually pick. */
export function lowestPrice(rates: ClientRate[], basePrice: number | null): number | null {
  const prices = rates.length ? rates.map((rate) => rateFromPrice(rate, basePrice)) : [basePrice];
  const known = prices.filter((price): price is number => price !== null);
  return known.length ? Math.min(...known) : null;
}

/** "USD 300 per person × 2 travelers"; without a valid count, just the per-person price. */
export function priceBreakdown(unit: number | null, travelers: number | null, currency: string): string {
  if (unit === null) return 'Price on request';
  const perPerson = `${priceLabel(unit, currency)} per person`;
  return travelers === null ? perPerson : `${perPerson} × ${travelersLabel(travelers)}`;
}

export type FieldValidity = Pick<ValidityState, 'valueMissing' | 'typeMismatch' | 'rangeUnderflow' | 'rangeOverflow' | 'badInput' | 'stepMismatch' | 'tooLong'>;

/** Messages in the site's language, shown under each field instead of the browser's own (localised, short-lived) bubbles. */
export function validationMessage(field: string, validity: FieldValidity): string {
  switch (field) {
    case 'travelers':
      return validity.rangeOverflow ? 'For groups over 100, please contact us on WhatsApp.' : 'Enter at least 1 traveler.';
    case 'departure':
      return validity.rangeUnderflow ? 'Choose a date from today onwards.' : 'Choose your departure date.';
    case 'rateId':
      return 'Choose a hotel category.';
    case 'room':
      return 'Choose a room type.';
    case 'name':
      return 'Enter your full name.';
    case 'email':
      return validity.typeMismatch ? 'Enter a valid email, like name@example.com.' : 'Enter your email so we can reply.';
    default:
      return validity.tooLong ? 'This is too long.' : 'Check this field.';
  }
}

/** What survives a reload: trip choices only, never personal details. */
export type SavedTrip = { travelers?: number; departure?: string; rateId?: number; room?: Room };

export function parseSavedTrip(raw: string | null, rates: ClientRate[], minDeparture: string): SavedTrip {
  let data: unknown;
  try { data = raw ? JSON.parse(raw) : null; } catch { return {}; }
  if (!data || typeof data !== 'object') return {};
  const saved = data as Record<string, unknown>;
  const trip: SavedTrip = {};
  if (Number.isInteger(saved.travelers) && (saved.travelers as number) >= 1 && (saved.travelers as number) <= 100) trip.travelers = saved.travelers as number;
  if (typeof saved.departure === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(saved.departure) && saved.departure >= minDeparture) trip.departure = saved.departure;
  if (typeof saved.rateId === 'number' && rates.some(({ id }) => id === saved.rateId)) trip.rateId = saved.rateId;
  if (saved.room === 'single' || saved.room === 'double' || saved.room === 'triple') trip.room = saved.room;
  return trip;
}

type RateInput = { id: number; category: string; singlePrice: number | null; doublePrice: number | null; triplePrice: number | null };

/** Bookable rates as the form shows them; repeated categories get "Option N" so they can be told apart. */
export function toClientRates(rates: RateInput[]): ClientRate[] {
  return rates.map((rate, index) => ({
    id: rate.id,
    category: rate.category,
    noHotel: isNoHotel(rate.category),
    label: rates.filter((entry) => entry.category === rate.category).length > 1
      ? `${hotelCategoryLabel(rate.category)} · Option ${index + 1}`
      : hotelCategoryLabel(rate.category),
    singlePrice: rate.singlePrice,
    doublePrice: rate.doublePrice,
    triplePrice: rate.triplePrice,
  }));
}
