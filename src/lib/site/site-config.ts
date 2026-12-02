import { env } from '@/lib/env';

/** Brand, contact details and site-wide links: the single place to change them. */
export const siteName = 'Machu Picchu Peru Tours';

export const whatsappNumber = '+51 925 422 602';
export const whatsappHref = `https://wa.me/${whatsappNumber.replace(/[^0-9]/g, '')}`;
export const advisorHours = 'M–F 9–7, Sat 9–1 (UTC−5)';

/**
 * Legal entity, offices and emergency line of Machu Picchu Peru Tours (as published on machupicchuperutours.com).
 * `brand` matches `siteName`; both stay so legal texts can name the company explicitly.
 */
export const company = {
  brand: 'Machu Picchu Peru Tours',
  legalName: 'Machu Picchu Peru Tours Travel Agency E.I.R.L.',
  /** Peruvian taxpayer number, shown in the complaints book. */
  ruc: '20564521508',
  website: 'https://machupicchuperutours.com/en/',
  email: 'info@machupicchuperutours.com',
  emergencyPhone: '+51 987 312 403',
  offices: [
    {
      city: 'Cusco', region: 'Cusco', street: 'Av. Huyna Capac 112-A, Wanchaq',
      mapsHref: 'https://www.google.com/maps?cid=4789011672563494167',
      /** Google Maps embed, loaded only when the visitor asks for it (see the contact page). */
      mapEmbedSrc: 'https://www.google.com/maps?q=Machu+Picchu+Peru+Tours,+Av.+Huayna+Capac+112-A,+Wanchaq,+Cusco,+Peru&output=embed',
    },
    { city: 'Huacachina', region: 'Ica', street: 'Av. Ángela Perotti S/N, Huacachina', mapsHref: undefined, mapEmbedSrc: undefined },
  ],
} as const;
export const emergencyHref = `tel:${company.emergencyPhone.replace(/[^+0-9]/g, '')}`;

const validEmail = (value: string | undefined) => value && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? value : undefined;
/** SITE_CONTACT_EMAIL can override the company's address. */
export const siteEmail = validEmail(env.SITE_CONTACT_EMAIL) ?? company.email;
export const emailHref = `mailto:${siteEmail}`;

export type SiteLink = { label: string; href: string };

export const links = {
  tours: { label: 'Tours', href: '/tours/' },
  destinations: { label: 'Destinations', href: '/destinations/' },
  hotels: { label: 'Hotels', href: '/hotels/' },
  about: { label: 'About', href: '/about/' },
  testimonials: { label: 'Testimonials', href: '/testimonials/' },
  blog: { label: 'Blog', href: '/blog/' },
  contact: { label: 'Contact', href: '/contact/' },
  privacy: { label: 'Privacy policy', href: '/privacy-policy/' },
  cookies: { label: 'Cookie policy', href: '/cookie-policy/' },
  terms: { label: 'Terms and conditions', href: '/terms-and-conditions/' },
  esnna: { label: 'ESNNA code', href: '/esnna-code/' },
  complaints: { label: 'Complaints book', href: '/complaints-book/' },
} as const satisfies Record<string, SiteLink>;

/** Footer columns; the header nests Hotels under Destinations. */
export const exploreLinks: SiteLink[] = [links.tours, links.destinations, links.hotels];
// Testimonials and blog are hidden until their content is ready to publish.
// export const companyLinks: SiteLink[] = [links.about, links.testimonials, links.blog, links.contact];
export const companyLinks: SiteLink[] = [links.about, links.contact];
export const legalLinks: SiteLink[] = [links.terms, links.privacy, links.cookies, links.esnna];
