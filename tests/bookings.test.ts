import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BookingError, createBookingRateLimiter, createBookingService, handleBookingPost,
  validateBookingRequest, type BookingEnvironment,
} from '@/lib/booking/bookings';
import { todayInPeru } from '@/lib/booking/peru-date';
import { getTourBooking, tourIncludesHotels, type Tour } from '@/lib/tours/tours';

const now = new Date('2026-11-04T02:30:00Z'); // Still November 3 in Lima.
const input = () => ({
  tourSlug: 'published-peru-tour', rateId: 12, category: '3 estrellas', room: 'double',
  departure: '2026-11-10', travelers: 2, name: 'Ana Example', email: 'ana@example.com',
  phone: '+51 900 000 000', message: 'We would like a quiet room.', website: '',
  requestId: '629cd38c-adc5-4c76-b626-2d3d8b475e43',
});
const inputWithoutHotel = () => {
  const { rateId, category, room, ...details } = input();
  return details;
};
const env: BookingEnvironment = {
  RESEND_API_KEY: 'test-key-never-sent',
  CONTACT_FROM_EMAIL: 'Travel team <bookings@example.com>',
  CONTACT_TO_EMAIL: 'reservations@example.com',
};
const tour = (): Tour => ({
  documentId: 'published-document', title: 'Published Peru itinerary', shortTitle: null,
  slug: 'published-peru-tour', duration: '11 days', price: 700, oldPrice: null, currency: 'USD',
  tag: null, coverImage: null, about: [], itinerarySummary: [], whyChooseThisPackage: [], thingsToCarry: [],
  included: [], excluded: [], additionalInfo: [], itinerary: [], faqs: [], categories: [], seo: null,
  booking: { hotelRates: [{
    id: 12, category: '3 estrellas',
    hotels: [{ type: 'paragraph', children: [{ type: 'text', text: 'Hotel from the CMS' }] }],
    singlePrice: 400, doublePrice: 300, triplePrice: 340,
  }] },
});
type CapturedEmail = { from: string; to: string[]; reply_to: string; subject: string; text: string; html: string };
function setup(overrides: {
  env?: BookingEnvironment; tour?: Tour | null; response?: () => Response;
  fetchTour?: () => Promise<Tour | null>;
} = {}) {
  const calls: { body: CapturedEmail; headers: Headers; url: string }[] = [];
  let tourCalls = 0;
  const submit = createBookingService({
    env: overrides.env ?? env,
    now: () => now,
    fetchTour: async () => { tourCalls += 1; return overrides.fetchTour ? overrides.fetchTour() : overrides.tour === undefined ? tour() : overrides.tour; },
    fetch: (async (url, options) => {
      calls.push({ body: JSON.parse(String(options?.body)), headers: new Headers(options?.headers), url: String(url) });
      return overrides.response?.() ?? Response.json({ id: 'provider-email-id' });
    }) as typeof fetch,
  });
  return { submit, calls, tourCalls: () => tourCalls };
}
const statusIs = (status: number) => (error: unknown) => error instanceof BookingError && error.status === status;
function request(body: unknown = input(), headers: Record<string, string> = {}): Request {
  return new Request('https://tours.example.com/api/bookings', {
    method: 'POST',
    headers: { Origin: 'https://tours.example.com', 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('booking validation', () => {
  it('uses the real calendar date in Peru and accepts leap dates only when valid', () => {
    assert.equal(todayInPeru(now), '2026-11-03');
    assert.equal(validateBookingRequest({ ...input(), departure: '2026-11-03' }, now).departure, '2026-11-03');
    assert.throws(() => validateBookingRequest({ ...input(), departure: '2026-11-02' }, now), statusIs(400));
    assert.throws(() => validateBookingRequest({ ...input(), departure: '2027-02-29' }, now), statusIs(400));
    assert.throws(() => validateBookingRequest({ ...input(), departure: '2026-11-31' }, now), statusIs(400));
    assert.equal(validateBookingRequest({ ...input(), departure: '2028-02-29' }, now).departure, '2028-02-29');
  });

  it('validates travelers, lengths, email, rate IDs and the retry UUID', () => {
    for (const patch of [
      { travelers: 0 }, { travelers: 101 }, { travelers: 1.5 }, { travelers: '2' },
      { rateId: 0 }, { rateId: '12' }, { rateId: 1.5 }, { room: 'suite' },
      { name: 'x'.repeat(121) }, { phone: 'x'.repeat(41) }, { message: 'x'.repeat(2001) },
      { email: 'a@example.com,attacker@example.com' }, { email: 'invalid' },
      { requestId: 'not-a-uuid' }, { requestId: undefined },
    ]) assert.throws(() => validateBookingRequest({ ...input(), ...patch }, now), statusIs(400));
  });

  it('rejects header controls and extra client-controlled email/price fields', () => {
    for (const patch of [
      { name: 'Ana\r\nBcc: attacker@example.com' }, { email: 'ana@example.com\n' },
      { phone: '123\u0000' }, { message: 'message\u0000' }, { price: 1 },
      { from: 'attacker@example.com' }, { to: 'attacker@example.com' },
    ]) assert.throws(() => validateBookingRequest({ ...input(), ...patch }, now), statusIs(400));
    assert.equal(validateBookingRequest({ ...input(), message: 'First line\r\nSecond line' }, now).message, 'First line\nSecond line');
  });

  it('rejects the honeypot without contacting either backend or email provider', async () => {
    const service = setup();
    await assert.rejects(service.submit({ ...input(), website: 'https://spam.example' }), statusIs(400));
    assert.equal(service.tourCalls(), 0);
    assert.equal(service.calls.length, 0);
  });
});

describe('canonical booking email', () => {
  it('uses the tour price for No hotel when the tour also has hotel packages', async () => {
    const current = tour();
    current.booking.hotelRates.push({ ...current.booking.hotelRates[0], id: 13, category: 'Sin hotel', doublePrice: 25 });
    assert.equal(tourIncludesHotels(current), true);
    const service = setup({ tour: current });
    const noHotel = { ...inputWithoutHotel(), rateId: 13, category: 'Sin hotel', travelers: 3 };
    await service.submit(noHotel);
    await service.submit({ ...noHotel, room: 'double' });
    for (const { body } of service.calls) {
      assert.match(body.text, /Accommodation: No hotel/);
      assert.match(body.text, /Tour price: USD \$700/);
      assert.match(body.text, /Estimated total: USD \$2,100/);
      assert.doesNotMatch(body.text, /Room type:|Hotels:|Hotel rate:|USD \$25/);
    }
    await assert.rejects(service.submit({ ...noHotel, rateId: 12 }), statusIs(409));
    await assert.rejects(service.submit({ ...noHotel, category: '3 estrellas' }), statusIs(400));
    assert.equal(service.calls.length, 2);
  });

  it('uses the tour price when hotels are disabled or have no priced accommodation', async () => {
    for (const current of [
      { ...tour(), includesHotels: false },
      { ...tour(), includesHotels: false, duration: 'Full day' },
      { ...tour(), booking: { hotelRates: [] } },
      { ...tour(), booking: { hotelRates: [{ ...tour().booking.hotelRates[0], category: 'Sin hotel' }] } },
    ]) {
      const service = setup({ tour: current });
      assert.deepEqual(getTourBooking(current), { mode: 'tour', price: 700 });
      await service.submit(inputWithoutHotel());
      assert.match(service.calls[0].body.text, /Tour price: USD \$700/);
      assert.match(service.calls[0].body.text, /Estimated total: USD \$1,400/);
      assert.doesNotMatch(service.calls[0].body.text, /Hotel category:|Room type:|Hotels:|Accommodation price:/);
      await assert.rejects(service.submit(input()), statusIs(409));
      assert.equal(service.calls.length, 1);
    }
  });

  it('uses available hotel rates when enabled regardless of the duration', async () => {
    for (const duration of ['Full day', '1 día', '2 days / 0 nights']) {
      const current = { ...tour(), includesHotels: true, duration };
      assert.equal(tourIncludesHotels(current), true);
      assert.equal(getTourBooking(current).mode, 'hotel');
      const service = setup({ tour: current });
      await service.submit(input());
      assert.match(service.calls[0].body.text, /Accommodation price: USD \$300/);
    }
  });

  it('uses the enabled default for tours saved before the hotel setting was added', () => {
    assert.equal(tourIncludesHotels(tour()), true);
    assert.equal(tourIncludesHotels({ includesHotels: null }), true);
    assert.equal(tourIncludesHotels({ includesHotels: false }), false);
  });

  it('uses a priced hotel room when three stars or a double rate is absent', async () => {
    const current = tour();
    const rate = { ...current.booking.hotelRates[0], category: 'Hotel 2 estrellas', doublePrice: null };
    current.booking.hotelRates = [rate];
    assert.deepEqual(getTourBooking(current), {
      mode: 'hotel', initialRate: rate, rates: [rate], initialRoom: 'single', price: 400,
    });
    const service = setup({ tour: current });
    await assert.rejects(service.submit(inputWithoutHotel()), statusIs(409));
    await assert.rejects(service.submit({ ...inputWithoutHotel(), room: 'single' }), statusIs(400));
    assert.equal(service.calls.length, 0);
  });

  it('uses the current backend accommodation price and private sender/recipient', async () => {
    const service = setup();
    assert.deepEqual(await service.submit({ ...input(), room: 'triple' }), { id: 'provider-email-id' });
    const sent = service.calls[0];
    assert.equal(sent.url, 'https://api.resend.com/emails');
    assert.equal(sent.headers.get('authorization'), 'Bearer test-key-never-sent');
    assert.equal(sent.body.from, env.CONTACT_FROM_EMAIL);
    assert.deepEqual(sent.body.to, [env.CONTACT_TO_EMAIL]);
    assert.equal(sent.body.reply_to, input().email);
    assert.match(sent.body.text, /Accommodation price: USD \$340/);
    assert.match(sent.body.text, /Estimated total: USD \$680/);
    assert.doesNotMatch(sent.body.text, /\$700/);
    assert.match(sent.body.text, /Hotel from the CMS/);
  });

  it('rejects tampered prices before any send', async () => {
    const service = setup();
    await assert.rejects(service.submit({ ...input(), price: 0 }), statusIs(400));
    assert.equal(service.calls.length, 0);
  });

  it('resolves repeated categories by rate ID and detects stale selections', async () => {
    const current = tour();
    current.booking.hotelRates.push({ ...current.booking.hotelRates[0], id: 13, doublePrice: 425 });
    const service = setup({ tour: current });
    await service.submit({ ...input(), rateId: 13 });
    assert.match(service.calls[0].body.text, /Accommodation price: USD \$425/);
    await assert.rejects(service.submit({ ...input(), rateId: 99 }), statusIs(409));
    await assert.rejects(service.submit({ ...input(), category: '5 estrellas' }), statusIs(409));
    assert.equal(service.calls.length, 1);
  });

  it('falls back to the tour price for a missing room rate and preserves an explicit zero', async () => {
    const current = tour();
    current.booking.hotelRates[0].doublePrice = null;
    const missing = setup({ tour: current });
    await missing.submit({ ...input(), travelers: 3 });
    assert.match(missing.calls[0].body.text, /Hotel rate: On request/);
    assert.match(missing.calls[0].body.text, /Base tour price: USD \$700/);
    assert.match(missing.calls[0].body.text, /Estimated tour total: USD \$2,100/);
    current.price = null;
    await missing.submit(input());
    assert.match(missing.calls[1].body.text, /Estimated tour total: On request/);
    current.booking.hotelRates[0].doublePrice = 0;
    const free = setup({ tour: current });
    await free.submit(input());
    assert.match(free.calls[0].body.text, /Accommodation price: USD \$0/);
    assert.match(free.calls[0].body.text, /Estimated total: USD \$0/);
  });

  it('escapes visitor and CMS HTML and strips controls from the subject', async () => {
    const current = tour();
    current.title = '<img src=x onerror=alert(1)>\r\nBcc: other@example.com';
    current.booking.hotelRates[0].hotels = [{ type: 'paragraph', children: [{ type: 'text', text: '<script>CMS</script>' }] }];
    const service = setup({ tour: current });
    await service.submit({ ...input(), name: '<b>Ana & Co.</b>', message: '<svg onload="alert(1)">\nHello' });
    const sent = service.calls[0].body;
    assert.doesNotMatch(sent.subject, /[\r\n]/);
    assert.match(sent.html, /&lt;img src=x onerror=alert\(1\)&gt;/);
    assert.match(sent.html, /&lt;script&gt;CMS&lt;\/script&gt;/);
    assert.match(sent.html, /&lt;b&gt;Ana &amp; Co\.&lt;\/b&gt;/);
    assert.match(sent.html, /&lt;svg onload=&quot;alert\(1\)&quot;&gt;/);
    assert.doesNotMatch(sent.html, /<script>|<svg|<img/);
    assert.match(sent.text, /<b>Ana & Co\.<\/b>/);
  });

  it('creates stable idempotency keys for retries and distinct keys for new requests', async () => {
    const service = setup();
    await service.submit(input());
    await service.submit({ ...input() });
    await service.submit({ ...input(), requestId: 'b064d6ad-f92b-469b-891a-3ee8364b06b0' });
    const keys = service.calls.map((call) => call.headers.get('idempotency-key'));
    assert.equal(keys[0], keys[1]);
    assert.notEqual(keys[0], keys[2]);
    assert.match(keys[0]!, /^booking\/[a-f0-9]{64}$/);
    assert.equal(service.calls[0].body.html, service.calls[1].body.html);
  });

  it('fails closed for missing credentials and never substitutes demo addresses', async () => {
    for (const badEnvironment of [{}, { ...env, RESEND_API_KEY: '' }, { ...env, CONTACT_FROM_EMAIL: 'invalid' }, { ...env, CONTACT_TO_EMAIL: 'invalid' }]) {
      const service = setup({ env: badEnvironment });
      await assert.rejects(service.submit(input()), statusIs(503));
      assert.equal(service.tourCalls(), 0);
      assert.equal(service.calls.length, 0);
    }
  });

  it('does not send when the published backend tour is missing or unavailable', async () => {
    const missing = setup({ tour: null });
    await assert.rejects(missing.submit(input()), statusIs(400));
    assert.equal(missing.calls.length, 0);
    const unavailable = setup({ fetchTour: async () => { throw new Error('private backend details'); } });
    await assert.rejects(unavailable.submit(input()), (error) => statusIs(503)(error) && !String(error).includes('private'));
    assert.equal(unavailable.calls.length, 0);
  });

  it('reports provider errors safely and succeeds only with a provider ID', async () => {
    for (const response of [
      () => new Response('private-provider-error', { status: 401 }),
      () => Response.json({ error: 'private-provider-error' }),
      () => new Response('invalid-json'),
    ]) {
      const service = setup({ response });
      await assert.rejects(service.submit(input()), (error) => statusIs(502)(error) && !String(error).includes('private-provider-error'));
    }
    const service = setup({ response: () => { throw new Error('network token private'); } });
    await assert.rejects(service.submit(input()), (error) => statusIs(502)(error) && !String(error).includes('private'));
  });
});

describe('booking HTTP boundary', () => {
  it('requires exact same-origin and ignores spoofed forwarding origins', async () => {
    let sends = 0;
    const options = { limiter: createBookingRateLimiter(), submit: async () => { sends += 1; return { id: 'ok' }; } };
    for (const origin of ['https://attacker.example', 'null', '', 'https://tours.example.com.attacker.example']) {
      const response = await handleBookingPost(request(input(), { Origin: origin, 'X-Forwarded-Host': 'attacker.example' }), options);
      assert.equal(response.status, 403);
    }
    assert.equal(sends, 0);
  });

  it('enforces JSON and the actual streamed body limit, including missing or false length headers', async () => {
    let sends = 0;
    const run = (req: Request) => handleBookingPost(req, {
      limiter: createBookingRateLimiter(), submit: async () => { sends += 1; return { id: 'ok' }; },
    });
    assert.equal((await run(request(input(), { 'Content-Type': 'text/plain' }))).status, 400);
    assert.equal((await run(request('{bad json'))).status, 400);
    assert.equal((await run(request(input(), { 'Content-Length': '16385' }))).status, 413);
    const large = JSON.stringify({ ...input(), message: 'x'.repeat(17000) });
    assert.equal((await run(request(large))).status, 413);
    assert.equal((await run(request(large, { 'Content-Length': '1' }))).status, 413);
    assert.equal(sends, 0);
  });

  it('returns the agreed success shape only after provider confirmation', async () => {
    const service = setup();
    const response = await handleBookingPost(request(), { limiter: createBookingRateLimiter(), submit: service.submit });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { success: true, id: 'provider-email-id' });
  });

  it('limits the socket client independently of attacker-supplied forwarding headers', async () => {
    const limiter = createBookingRateLimiter();
    const options = { limiter, clientAddress: '192.0.2.1', submit: async () => ({ id: 'ok' }) };
    for (let index = 0; index < 5; index += 1) {
      assert.equal((await handleBookingPost(request(input(), { 'X-Forwarded-For': `192.0.2.${index + 10}` }), options)).status, 200);
    }
    const limited = await handleBookingPost(request(), options);
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
    assert.equal((await handleBookingPost(request(), { ...options, clientAddress: '192.0.2.2' })).status, 200);
  });

  it('bounds limiter capacity and expires old entries', () => {
    let timestamp = 0;
    const limiter = createBookingRateLimiter({ now: () => timestamp, maxEntries: 2 });
    assert.equal(limiter.consume('one').allowed, true);
    assert.equal(limiter.consume('two').allowed, true);
    assert.equal(limiter.consume('three').allowed, false);
    timestamp = 600_001;
    assert.equal(limiter.consume('three').allowed, true);
  });

  it('keeps provider errors and unexpected exceptions out of client responses', async () => {
    const service = setup({ response: () => new Response('secret error', { status: 500 }) });
    const response = await handleBookingPost(request(), { limiter: createBookingRateLimiter(), submit: service.submit });
    assert.equal(response.status, 502);
    assert.doesNotMatch(await response.text(), /secret error|test-key/);
    const unexpected = await handleBookingPost(request(), {
      limiter: createBookingRateLimiter(), submit: async () => { throw new Error('secret configuration'); },
    });
    assert.equal(unexpected.status, 503);
    assert.doesNotMatch(await unexpected.text(), /secret configuration/);
  });
});
