/**
 * Server-only environment, read in one place.
 *
 * Runtime values (process.env, set on the Node server) win over build-time values (import.meta.env, from .env),
 * so a deployed server can change secrets without a rebuild. Each key is written out statically because Vite only
 * inlines `import.meta.env.NAME`, never a dynamic `import.meta.env[name]`.
 *
 * Not `astro:env`: that virtual module cannot be resolved by `bun test`, which imports this code through lib/tours/tours.
 */
/** An empty value counts as missing, so `NAME=` in a file never hides a value set elsewhere. */
const value = (runtime: string | undefined, build: string | undefined) => runtime?.trim() || build?.trim() || undefined;

export const env = {
  get STRAPI_URL() { return value(process.env.STRAPI_URL, import.meta.env.STRAPI_URL); },
  get STRAPI_API_TOKEN() { return value(process.env.STRAPI_API_TOKEN, import.meta.env.STRAPI_API_TOKEN); },
  get RESEND_API_KEY() { return value(process.env.RESEND_API_KEY, import.meta.env.RESEND_API_KEY); },
  get CONTACT_FROM_EMAIL() { return value(process.env.CONTACT_FROM_EMAIL, import.meta.env.CONTACT_FROM_EMAIL); },
  get CONTACT_TO_EMAIL() { return value(process.env.CONTACT_TO_EMAIL, import.meta.env.CONTACT_TO_EMAIL); },
  get SITE_CONTACT_EMAIL() { return value(process.env.SITE_CONTACT_EMAIL, import.meta.env.SITE_CONTACT_EMAIL); },
};
