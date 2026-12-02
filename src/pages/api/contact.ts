import type { APIRoute } from 'astro';
import { contactMessages, createContactService } from '@/lib/forms/contact';
import { clientAddressOf, createRateLimiter, handleFormPost, methodNotAllowed } from '@/lib/forms/form-api';
import { env } from '@/lib/env';

export const prerender = false;
const limiter = createRateLimiter();

export const POST: APIRoute = (context) => handleFormPost(context.request, {
  clientAddress: clientAddressOf(context),
  limiter,
  messages: contactMessages,
  submit: createContactService({
    env: {
      RESEND_API_KEY: env.RESEND_API_KEY,
      CONTACT_FROM_EMAIL: env.CONTACT_FROM_EMAIL,
      CONTACT_TO_EMAIL: env.CONTACT_TO_EMAIL,
    },
  }),
});

export const ALL: APIRoute = methodNotAllowed;
