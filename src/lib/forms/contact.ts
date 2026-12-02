import { todayInPeru } from '@/lib/booking/peru-date';
import { isCountry } from '@/lib/forms/countries';
import {
  emailConfiguration, emailSubject, field, FormError, formData, renderEmail, requestId as parseRequestId, sendEmail, validEmail,
  type EmailRows,
} from '@/lib/forms/form-api';

/** Hotel categories offered by the contact form, keyed by the value the browser sends. */
export const hotelQualities = {
  luxury: { label: 'Luxury', stars: 5 },
  deluxe: { label: 'Deluxe', stars: 4 },
  boutique: { label: 'Boutique', stars: 3 },
} as const;
export type HotelQuality = keyof typeof hotelQualities;

export interface ContactRequest {
  fullName: string;
  email: string;
  phone: string;
  country: string;
  travelers: number;
  hotel?: HotelQuality;
  departure: string;
  budget: string;
  message: string;
  requestId: string;
}

export interface ContactEnvironment {
  RESEND_API_KEY?: string;
  CONTACT_FROM_EMAIL?: string;
  CONTACT_TO_EMAIL?: string;
}

const fields = new Set([
  'fullName', 'email', 'phone', 'country', 'travelers', 'hotel', 'departure', 'budget', 'message', 'website', 'requestId',
]);
const invalid = 'Please check your details.';
export const contactUnavailable = 'The contact form is temporarily unavailable. Please write to us on WhatsApp or by email.';
const providerFailure = 'Your message could not be sent. Please try again.';

export function validateContactRequest(input: unknown, now = new Date()): ContactRequest {
  const data = formData(input, fields, invalid);
  const fullName = field(data.fullName, 'full name', 120);
  const email = field(data.email, 'email address', 254);
  if (!validEmail(email)) throw new FormError(400, 'Please enter a valid email address.');
  const phone = field(data.phone, 'phone number', 40);
  if (!/^\+?[0-9 ()./-]{6,40}$/.test(phone)) throw new FormError(400, 'Please enter a valid phone number.');
  const country = field(data.country, 'country', 40);
  if (!isCountry(country)) throw new FormError(400, 'Please choose your country.');
  // The browser sends form values as text; a plain number is accepted too.
  const travelers = typeof data.travelers === 'number' ? data.travelers : Number(field(data.travelers, 'number of travelers', 3));
  if (!Number.isInteger(travelers) || travelers < 1 || travelers > 100) {
    throw new FormError(400, 'Please enter between 1 and 100 travelers.');
  }
  const hotelValue = field(data.hotel, 'hotel quality', 20, true);
  if (hotelValue && !Object.hasOwn(hotelQualities, hotelValue)) throw new FormError(400, 'Please choose a valid hotel quality.');
  const departure = field(data.departure, 'departure date', 10);
  const parsed = new Date(`${departure}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(departure) || !Number.isFinite(parsed.getTime())
    || parsed.toISOString().slice(0, 10) !== departure || departure < todayInPeru(now)) {
    throw new FormError(400, 'Please choose a departure date that is not in the past.');
  }
  const budget = field(data.budget, 'budget', 60, true);
  const message = field(data.message, 'message', 3000, false, true);
  return {
    fullName, email, phone, country, travelers,
    ...(hotelValue ? { hotel: hotelValue as HotelQuality } : {}),
    departure, budget, message, requestId: parseRequestId(data.requestId),
  };
}

export function createContactService(dependencies: { env: ContactEnvironment; fetch?: typeof globalThis.fetch; now?: () => Date }) {
  return async (input: unknown): Promise<{ id: string }> => {
    const contact = validateContactRequest(input, dependencies.now?.() ?? new Date());
    const { env } = dependencies;
    const config = emailConfiguration(
      { key: env.RESEND_API_KEY, from: env.CONTACT_FROM_EMAIL, to: env.CONTACT_TO_EMAIL },
      contactUnavailable,
    );
    const hotel = contact.hotel && hotelQualities[contact.hotel];
    const rows: EmailRows = [
      ['Name', contact.fullName],
      ['Email', contact.email],
      ['Phone', contact.phone],
      ['Country', contact.country],
      ['Travelers', String(contact.travelers)],
      ['Hotel quality', hotel ? `${hotel.label} (${hotel.stars}-star)` : 'No preference'],
      ['Estimated departure', contact.departure],
      ...(contact.budget ? [['Budget per person', contact.budget] as [string, string]] : []),
      ['Travel plans', contact.message],
    ];
    const { text, html } = renderEmail({
      eyebrow: 'Contact form',
      title: 'New trip enquiry',
      rows,
      footer: 'Reply to this email to answer the traveler directly.',
    });
    const id = await sendEmail({
      key: config.key,
      message: {
        from: config.from,
        to: [config.to],
        reply_to: contact.email,
        subject: emailSubject(`Trip enquiry — ${contact.fullName}, ${contact.travelers} ${contact.travelers === 1 ? 'traveler' : 'travelers'}, ${contact.departure}`),
        html,
        text,
      },
      idempotencyPrefix: 'contact',
      idempotencySeed: { requestId: contact.requestId },
      failureMessage: providerFailure,
      fetch: dependencies.fetch,
    });
    return { id };
  };
}

export const contactMessages = { origin: 'Please submit this form from our website.', invalid, unavailable: contactUnavailable };
