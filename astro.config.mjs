// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import cloudflare from '@astrojs/cloudflare';
import { loadEnv } from 'vite';

import sitemap from '@astrojs/sitemap';

const env = loadEnv(process.env.NODE_ENV || 'development', process.cwd(), '');
const site = env.SITE_URL ? new URL(env.SITE_URL) : undefined;

// https://astro.build/config
export default defineConfig({
  site: site?.origin,

  security: {
    allowedDomains: [
      { hostname: 'localhost', protocol: 'http' },
      { hostname: '127.0.0.1', protocol: 'http' },
      ...(site ? [{ hostname: site.hostname, protocol: site.protocol.slice(0, -1), port: site.port }] : []),
    ],
  },

  // Cloudflare Workers. Images are optimized at build time (sharp) and served as static assets, so no Images binding
  // is needed; on-demand pages (the form endpoints) run in the Worker.
  // Static pages prerender in Node: in Workers Builds the workerd prerenderer lost the connection to Strapi
  // ("Network connection lost"), and Node reports the real network error if the CMS is unreachable.
  adapter: cloudflare({ imageService: 'compile', prerenderEnvironment: 'node' }),
  vite: { plugins: [tailwindcss()] },
  integrations: [
    {
      // Without `site` Astro silently drops the sitemap, canonical and og:url, so a production build must fail loudly.
      name: 'require-site-url',
      hooks: {
        'astro:build:start': () => {
          if (!site) throw new Error('Set SITE_URL (e.g. https://example.com) before building: the sitemap, canonical URLs and structured data depend on it.');
        },
      },
    },
    sitemap({
      // Noindexed while empty; drop this filter when testimonials are published (see src/pages/testimonials.astro).
      filter: (page) => !new URL(page).pathname.startsWith('/testimonials'),
    }),
  ],
});