import { getImage } from 'astro:assets';
import machuPicchu from '@/assets/machupichu-hero.avif';
import { withBrand } from '@/lib/site/seo';

const pages = {
  home: {
    heading: 'Peru Vacation Packages',
    title: 'Peru Vacation Packages',
    description: 'Plan a tailored trip to Peru with our Cusco team. Explore Machu Picchu, the Sacred Valley, Lake Titicaca and the Amazon on guided tours.',
  },
  tours: {
    heading: 'Tours',
    title: 'Peru Tours & Itineraries',
    description: 'Browse guided day tours and multi-day itineraries in Peru. Compare routes to Machu Picchu, Cusco, the Sacred Valley and beyond.',
  },
  destinations: {
    heading: 'Destinations',
    title: 'Peru Travel Destinations',
    description: 'Explore destinations in Peru, from Cusco and the Sacred Valley to Machu Picchu, and find guided tours for your trip.',
  },
  hotels: {
    heading: 'Hotels in Peru',
    title: 'Hotels by Destination in Peru',
    description: 'Explore hand-picked hotels by destination in Peru, grouped by category, for your guided tour.',
  },
  about: {
    heading: 'About our Cusco travel team',
    title: 'About Our Cusco Travel Team',
    description: 'Meet Machu Picchu Peru Tours, a local tour operator in Cusco. Our team helps travelers plan trips across Peru, from routes to hotels.',
  },
  testimonials: {
    heading: 'Testimonials',
    title: 'Peru Tour Testimonials',
    description: 'Traveler testimonials for Machu Picchu Peru Tours, a tour operator in Cusco that plans guided trips across Peru.',
  },
  blog: {
    heading: 'Blog',
    title: 'Peru Travel Blog',
    description: 'Travel guides and trip-planning articles from the Machu Picchu Peru Tours team, covering Cusco, Machu Picchu and destinations across Peru.',
  },
  privacy: {
    heading: 'Privacy policy',
    title: 'Privacy Policy',
    description: 'How Machu Picchu Peru Tours collects, uses and protects your personal data under Peruvian Law No. 29733.',
  },
  cookies: {
    heading: 'Cookie policy',
    title: 'Cookie Policy',
    description: 'Which cookies and browser storage this website uses, why, and how you can control them.',
  },
  terms: {
    heading: 'Terms and conditions',
    title: 'Terms and Conditions',
    description: 'Booking, payment, cancellation and travel conditions for tours with Machu Picchu Peru Tours, a tour operator based in Cusco, Peru.',
  },
  esnna: {
    heading: 'ESNNA code of conduct',
    title: 'ESNNA Code: Against Child Sexual Exploitation in Tourism',
    description: 'Our commitment against the sexual exploitation of children and adolescents in travel and tourism, under the MINCETUR code of conduct.',
  },
  complaints: {
    heading: 'Complaints book',
    title: 'Virtual Complaints Book',
    description: 'File a claim or complaint about our tours and services in our virtual complaints book (Libro de Reclamaciones), under Peruvian Law No. 29571.',
  },
  contact: {
    heading: 'Contact us',
    title: 'Contact Our Cusco Travel Team',
    description: 'Contact our travel team in Cusco by WhatsApp to ask about Peru tours, travel dates, accommodation and reservation requests.',
  },
};

export async function getStaticPageSeo(page: keyof typeof pages) {
  const image = await getImage({ src: machuPicchu, width: 1200, height: 630, fit: 'cover', format: 'jpeg' });
  return {
    ...pages[page],
    title: withBrand(pages[page].title),
    image: image.src,
    imageAlt: 'Machu Picchu citadel and mountains in Peru',
    imageWidth: 1200,
    imageHeight: 630,
    ogType: 'website' as const,
  };
}
