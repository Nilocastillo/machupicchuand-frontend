import type { APIRoute } from 'astro';
import { complaintMessages, createComplaintService } from '@/lib/forms/complaints';
import { clientAddressOf, createRateLimiter, handleFormPost, methodNotAllowed } from '@/lib/forms/form-api';
import { env } from '@/lib/env';
import { company } from '@/lib/site/site-config';

export const prerender = false;
const limiter = createRateLimiter();
const office = company.offices[0];

export const POST: APIRoute = (context) => handleFormPost(context.request, {
  clientAddress: clientAddressOf(context),
  limiter,
  messages: complaintMessages,
  submit: createComplaintService({
    env: {
      RESEND_API_KEY: env.RESEND_API_KEY,
      CONTACT_FROM_EMAIL: env.CONTACT_FROM_EMAIL,
      CONTACT_TO_EMAIL: env.CONTACT_TO_EMAIL,
    },
    business: { legalName: company.legalName, brand: company.brand, ruc: company.ruc, address: `${office.street}, ${office.city}, Peru` },
  }),
});

export const ALL: APIRoute = methodNotAllowed;
