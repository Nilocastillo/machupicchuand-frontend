import { createHash } from 'node:crypto';
import { todayInPeru } from '@/lib/booking/peru-date';
import { countries, isCountry } from '@/lib/forms/countries';
import {
  emailConfiguration, emailSubject, field, FormError, formData, renderEmail, requestId as parseRequestId, sendEmail, validEmail,
  type EmailRows,
} from '@/lib/forms/form-api';

/**
 * Virtual complaints book (Libro de Reclamaciones) under Peru's Consumer Protection Code, Law No. 29571,
 * and its regulation, Supreme Decree No. 011-2011-PCM. Each submission gets a code, is emailed to the company
 * and a copy is emailed to the consumer.
 */

/** Same country list as the contact form. */
export const complaintCountries = countries;
export const itemTypes = { service: 'Service', product: 'Product' } as const;
export const claimTypes = { claim: 'Claim (reclamo)', complaint: 'Complaint (queja)' } as const;
export const claimCurrencies = { PEN: 'S/', USD: 'US$', BRL: 'R$' } as const;
/** Maximum time to answer, in calendar days. */
export const responseDays = 30;

export interface ComplaintRequest {
  fullName: string;
  idDocument: string;
  phone: string;
  email: string;
  address: string;
  country: string;
  itemType: keyof typeof itemTypes;
  currency?: keyof typeof claimCurrencies;
  amount?: string;
  description: string;
  claimType: keyof typeof claimTypes;
  detail: string;
  request: string;
  requestId: string;
}

export interface ComplaintEnvironment {
  RESEND_API_KEY?: string;
  CONTACT_FROM_EMAIL?: string;
  CONTACT_TO_EMAIL?: string;
}

export interface ComplaintBusiness {
  legalName: string;
  brand: string;
  ruc: string;
  address: string;
}

const fields = new Set([
  'fullName', 'idDocument', 'phone', 'email', 'address', 'country', 'itemType', 'currency', 'amount',
  'description', 'claimType', 'detail', 'request', 'website', 'requestId',
]);
const invalid = 'Please check the details of your claim.';
export const complaintUnavailable = 'The complaints book is temporarily unavailable. Please write to us by email.';
const providerFailure = 'Your claim could not be sent. Please try again.';

const choice = <T extends object>(value: unknown, options: T, message: string): keyof T => {
  if (typeof value !== 'string' || !Object.hasOwn(options, value)) throw new FormError(400, message);
  return value as keyof T;
};

export function validateComplaintRequest(input: unknown): ComplaintRequest {
  const data = formData(input, fields, invalid);
  const fullName = field(data.fullName, 'full name', 120);
  const idDocument = field(data.idDocument, 'ID or passport number', 30);
  if (!/^[A-Za-z0-9][A-Za-z0-9 -]*$/.test(idDocument)) throw new FormError(400, 'Please enter a valid ID or passport number.');
  const phone = field(data.phone, 'phone number', 40);
  if (!/^\+?[0-9 ()./-]{6,40}$/.test(phone)) throw new FormError(400, 'Please enter a valid phone number.');
  const email = field(data.email, 'email address', 254);
  if (!validEmail(email)) throw new FormError(400, 'Please enter a valid email address.');
  const address = field(data.address, 'address', 200, true);
  const country = field(data.country, 'country', 40, true);
  if (country && !isCountry(country)) throw new FormError(400, 'Please choose a valid country.');
  const itemType = choice(data.itemType, itemTypes, 'Please choose whether you hired a service or bought a product.');
  const amount = field(data.amount, 'amount', 12, true);
  if (amount && (!/^\d{1,9}(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0)) {
    throw new FormError(400, 'Please enter a valid amount, like 150 or 150.50.');
  }
  const currency = data.currency === undefined || data.currency === '' ? undefined
    : choice(data.currency, claimCurrencies, 'Please choose a valid currency.');
  if (amount && !currency) throw new FormError(400, 'Please choose the currency of the amount.');
  const description = field(data.description, 'description of the service or product', 1000, true, true);
  const claimType = choice(data.claimType, claimTypes, 'Please choose a claim or a complaint.');
  const detail = field(data.detail, 'detail', 2000, false, true);
  if (detail.length < 20) throw new FormError(400, 'Please describe what happened in at least 20 characters.');
  const request = field(data.request, 'request', 1000, false, true);
  return {
    fullName, idDocument, phone, email, address, country, itemType,
    ...(amount ? { amount, currency } : {}),
    description, claimType, detail, request, requestId: parseRequestId(data.requestId),
  };
}

/** Code the consumer keeps to follow up: Peru filing date plus a value derived from the retry identifier, so a retry keeps its code. */
export function complaintCode(requestId: string, now: Date): string {
  const date = todayInPeru(now).replaceAll('-', '');
  const suffix = createHash('sha256').update(requestId).digest('hex').slice(0, 6).toUpperCase();
  return `CB-${date}-${suffix}`;
}

function filedAt(now: Date): string {
  return `${new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Lima', dateStyle: 'long', timeStyle: 'short' }).format(now)} (Peru time)`;
}

export function createComplaintService(dependencies: {
  env: ComplaintEnvironment;
  business: ComplaintBusiness;
  fetch?: typeof globalThis.fetch;
  now?: () => Date;
}) {
  return async (input: unknown): Promise<{ code: string; copySent: boolean }> => {
    const complaint = validateComplaintRequest(input);
    const { env, business } = dependencies;
    const config = emailConfiguration(
      { key: env.RESEND_API_KEY, from: env.CONTACT_FROM_EMAIL, to: env.CONTACT_TO_EMAIL },
      complaintUnavailable,
    );
    const now = dependencies.now?.() ?? new Date();
    const code = complaintCode(complaint.requestId, now);
    const claimType = claimTypes[complaint.claimType];
    const rows: EmailRows = [
      ['Code', code],
      ['Filed on', filedAt(now)],
      ['Provider', `${business.legalName} (${business.brand}), RUC ${business.ruc}, ${business.address}`],
      ['Consumer', complaint.fullName],
      ['ID or passport', complaint.idDocument],
      ['Phone', complaint.phone],
      ['Email', complaint.email],
      ...(complaint.address ? [['Address', complaint.address] as [string, string]] : []),
      ...(complaint.country ? [['Country', complaint.country] as [string, string]] : []),
      ['Hired', itemTypes[complaint.itemType]],
      ...(complaint.amount && complaint.currency
        ? [['Amount claimed', `${claimCurrencies[complaint.currency]} ${complaint.amount} (${complaint.currency})`] as [string, string]]
        : []),
      ...(complaint.description ? [['Service or product', complaint.description] as [string, string]] : []),
      ['Type', claimType],
      ['Detail', complaint.detail],
      ['Consumer request', complaint.request],
    ];
    const deadline = `We will answer within ${responseDays} calendar days.`;
    const company = renderEmail({
      eyebrow: 'Complaints book',
      title: `New ${complaint.claimType} ${code}`,
      rows,
      footer: `Legal deadline: answer the consumer within ${responseDays} calendar days (Law No. 29571). Keep this record for at least two years.`,
    });
    await sendEmail({
      key: config.key,
      message: {
        from: config.from,
        to: [config.to],
        reply_to: complaint.email,
        subject: emailSubject(`Complaints book ${code} — ${claimType} — ${complaint.fullName}`),
        ...company,
      },
      idempotencyPrefix: 'complaint',
      idempotencySeed: { requestId: complaint.requestId },
      failureMessage: providerFailure,
      fetch: dependencies.fetch,
    });
    // The record is already with our team; a failed copy must not make the consumer file the claim twice.
    const copy = renderEmail({
      eyebrow: 'Complaints book',
      title: `We received your ${complaint.claimType}`,
      intro: `Hello ${complaint.fullName}, this is your copy of the ${complaint.claimType} you filed in our virtual complaints book. Keep the code ${code} to follow up. ${deadline}`,
      rows,
      footer: 'Filing a claim does not prevent you from using other dispute resolution channels, and it is not a prerequisite to file a complaint with INDECOPI.',
    });
    let copySent = true;
    try {
      await sendEmail({
        key: config.key,
        message: {
          from: config.from,
          to: [complaint.email],
          reply_to: config.to,
          subject: emailSubject(`Your ${complaint.claimType} ${code} — ${business.brand}`),
          ...copy,
        },
        idempotencyPrefix: 'complaint-copy',
        idempotencySeed: { requestId: complaint.requestId },
        failureMessage: providerFailure,
        fetch: dependencies.fetch,
      });
    } catch {
      copySent = false;
    }
    return { code, copySent };
  };
}

export const complaintMessages = { origin: 'Please submit this form from our website.', invalid, unavailable: complaintUnavailable };
