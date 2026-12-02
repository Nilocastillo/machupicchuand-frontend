import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createContactService, contactMessages, validateContactRequest } from '@/lib/forms/contact';
import { complaintCode, createComplaintService, validateComplaintRequest } from '@/lib/forms/complaints';
import { createRateLimiter, FormError, handleFormPost } from '@/lib/forms/form-api';

const requestId = '629cd38c-adc5-4c76-b626-2d3d8b475e43';
const env = { RESEND_API_KEY: 'test-key-never-sent', CONTACT_FROM_EMAIL: 'Team <team@example.com>', CONTACT_TO_EMAIL: 'inbox@example.com' };
const business = { legalName: 'Example Travel E.I.R.L.', brand: 'Example Travel', ruc: '20564521508', address: 'Av. Example 1, Cusco, Peru' };
const now = new Date('2026-12-03T03:00:00Z'); // Still December 2 in Lima.
const statusIs = (status: number) => (error: unknown) => error instanceof FormError && error.status === status;

type Sent = { headers: Record<string, string>; body: { from: string; to: string[]; reply_to?: string; subject: string; text: string; html: string } };
function resend(responses: (() => Response)[] = []) {
  const sent: Sent[] = [];
  const fetch = (async (_url: string, init: RequestInit) => {
    sent.push({ headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
    return (responses[sent.length - 1] ?? (() => Response.json({ id: `email-${sent.length}` })))();
  }) as typeof globalThis.fetch;
  return { sent, fetch };
}

const contactInput = (): Record<string, unknown> => ({
  fullName: 'Ana Example', email: 'ana@example.com', phone: '+51 900 000 000', country: 'Canada',
  travelers: '2', hotel: 'deluxe', departure: '2026-12-02', budget: 'US$ 2,500',
  message: 'We want to visit Machu Picchu in May.', website: '', requestId,
});
const complaintInput = (): Record<string, unknown> => ({
  fullName: 'Ana Example', idDocument: 'AB123456', phone: '+51 900 000 000', email: 'ana@example.com',
  address: '', country: 'Brazil', itemType: 'service', currency: 'USD', amount: '150.50',
  description: 'Machu Picchu full day tour', claimType: 'claim',
  detail: 'The pickup at the hotel was two hours late and we missed the train.', request: 'A refund of the train tickets.',
  website: '', requestId,
});

describe('contact form', () => {
  it('validates every required field and rejects unknown fields or a filled honeypot', () => {
    const valid = validateContactRequest(contactInput(), now);
    assert.equal(valid.travelers, 2);
    assert.equal(valid.hotel, 'deluxe');
    for (const key of ['fullName', 'email', 'phone', 'country', 'travelers', 'departure', 'message']) {
      assert.throws(() => validateContactRequest({ ...contactInput(), [key]: '' }, now), statusIs(400), key);
    }
    assert.throws(() => validateContactRequest({ ...contactInput(), email: 'not-an-email' }, now), /valid email/);
    assert.throws(() => validateContactRequest({ ...contactInput(), country: 'Atlantis' }, now), /country/);
    assert.throws(() => validateContactRequest({ ...contactInput(), travelers: '0' }, now), /between 1 and 100/);
    assert.throws(() => validateContactRequest({ ...contactInput(), travelers: '2.5' }, now), /between 1 and 100/);
    assert.throws(() => validateContactRequest({ ...contactInput(), hotel: 'hostel' }, now), /hotel quality/);
    assert.throws(() => validateContactRequest({ ...contactInput(), departure: '2026-12-01' }, now), /not in the past/);
    assert.throws(() => validateContactRequest({ ...contactInput(), to: 'attacker@example.com' }, now), statusIs(400));
    assert.throws(() => validateContactRequest({ ...contactInput(), website: 'https://spam.example' }, now), statusIs(400));
    // Hotel quality and budget are optional.
    const minimal = validateContactRequest({ ...contactInput(), hotel: '', budget: '' }, now);
    assert.equal(minimal.hotel, undefined);
  });

  it('emails the team through Resend with the visitor as reply-to', async () => {
    const { sent, fetch } = resend();
    const result = await createContactService({ env, fetch, now: () => now })(contactInput());
    assert.deepEqual(result, { id: 'email-1' });
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0].body.to, ['inbox@example.com']);
    assert.equal(sent[0].body.reply_to, 'ana@example.com');
    assert.equal(sent[0].body.subject, 'Trip enquiry — Ana Example, 2 travelers, 2026-12-02');
    for (const line of ['Country: Canada', 'Hotel quality: Deluxe (4-star)', 'Budget per person: US$ 2,500', 'Travel plans: We want to visit Machu Picchu in May.']) {
      assert.ok(sent[0].body.text.includes(line), line);
    }
    assert.match(sent[0].headers['Idempotency-Key'], /^contact\/[0-9a-f]{64}$/);
  });

  it('sends to CONTACT_TO_EMAIL from CONTACT_FROM_EMAIL and escapes HTML', async () => {
    const { sent, fetch } = resend();
    await createContactService({ env, fetch, now: () => now })({
      ...contactInput(), hotel: '', message: '<b>Help</b>',
    });
    assert.equal(sent[0].body.from, 'Team <team@example.com>');
    assert.deepEqual(sent[0].body.to, ['inbox@example.com']);
    assert.match(sent[0].body.text, /Hotel quality: No preference/);
    assert.ok(sent[0].body.html.includes('&lt;b&gt;Help&lt;/b&gt;'));
  });

  it('is unavailable without email configuration and reports provider failures', async () => {
    await assert.rejects(createContactService({ env: {}, fetch: resend().fetch, now: () => now })(contactInput()), statusIs(503));
    const failing = resend([() => new Response('error', { status: 500 })]);
    await assert.rejects(createContactService({ env, fetch: failing.fetch, now: () => now })(contactInput()), statusIs(502));
  });
});

describe('complaints book', () => {
  it('validates the claim fields', () => {
    const valid = validateComplaintRequest(complaintInput());
    assert.equal(valid.amount, '150.50');
    for (const key of ['fullName', 'idDocument', 'phone', 'email', 'itemType', 'claimType', 'detail', 'request']) {
      assert.throws(() => validateComplaintRequest({ ...complaintInput(), [key]: '' }), statusIs(400), key);
    }
    assert.throws(() => validateComplaintRequest({ ...complaintInput(), detail: 'Too short.' }), /at least 20 characters/);
    assert.throws(() => validateComplaintRequest({ ...complaintInput(), detail: 'x'.repeat(2001) }), statusIs(400));
    assert.throws(() => validateComplaintRequest({ ...complaintInput(), request: 'x'.repeat(1001) }), statusIs(400));
    assert.throws(() => validateComplaintRequest({ ...complaintInput(), amount: '-5' }), /valid amount/);
    assert.throws(() => validateComplaintRequest({ ...complaintInput(), currency: '' }), /currency/);
    assert.throws(() => validateComplaintRequest({ ...complaintInput(), country: 'Atlantis' }), /country/);
    assert.throws(() => validateComplaintRequest({ ...complaintInput(), claimType: 'other' }), /claim or a complaint/);
    // Optional fields may be left empty.
    const minimal = validateComplaintRequest({ ...complaintInput(), country: '', currency: '', amount: '', description: '' });
    assert.equal(minimal.amount, undefined);
  });

  it('gives a stable code per request, dated in Peru time', () => {
    assert.match(complaintCode(requestId, now), /^CB-20261202-[0-9A-F]{6}$/);
    assert.equal(complaintCode(requestId, now), complaintCode(requestId, now));
    assert.notEqual(complaintCode(requestId, now), complaintCode('729cd38c-adc5-4c76-b626-2d3d8b475e43', now));
  });

  it('emails the record to the company and a copy to the consumer', async () => {
    const { sent, fetch } = resend();
    const result = await createComplaintService({ env, business, fetch, now: () => now })(complaintInput());
    assert.deepEqual(result, { code: complaintCode(requestId, now), copySent: true });
    assert.equal(sent.length, 2);
    const [company, copy] = sent;
    assert.deepEqual(company.body.to, ['inbox@example.com']);
    assert.equal(company.body.reply_to, 'ana@example.com');
    assert.deepEqual(copy.body.to, ['ana@example.com']);
    assert.equal(copy.body.reply_to, 'inbox@example.com');
    for (const { body } of sent) {
      assert.ok(body.text.includes(result.code));
      assert.match(body.text, /RUC 20564521508/);
      assert.match(body.text, /Amount claimed: US\$ 150\.50 \(USD\)/);
      assert.match(body.text, /Type: Claim \(reclamo\)/);
    }
    assert.match(copy.body.text, /within 30 calendar days/);
    assert.match(company.headers['Idempotency-Key'], /^complaint\//);
    assert.match(copy.headers['Idempotency-Key'], /^complaint-copy\//);
  });

  it('still succeeds when only the consumer copy fails, and fails when the company record fails', async () => {
    const copyFails = resend([() => Response.json({ id: 'ok' }), () => new Response('error', { status: 500 })]);
    const result = await createComplaintService({ env, business, fetch: copyFails.fetch, now: () => now })(complaintInput());
    assert.equal(result.copySent, false);
    const recordFails = resend([() => new Response('error', { status: 500 })]);
    await assert.rejects(createComplaintService({ env, business, fetch: recordFails.fetch, now: () => now })(complaintInput()), statusIs(502));
    assert.equal(recordFails.sent.length, 1);
  });
});

describe('form endpoint', () => {
  const post = (body: unknown, origin = 'https://site.example') => new Request('https://site.example/api/contact', {
    method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body),
  });

  it('rejects other origins, returns validation errors as JSON and succeeds with the service result', async () => {
    const submit = createContactService({ env, fetch: resend().fetch, now: () => now });
    const options = { limiter: createRateLimiter(), submit, messages: contactMessages };
    assert.equal((await handleFormPost(post(contactInput(), 'https://evil.example'), options)).status, 403);
    const invalid = await handleFormPost(post({ ...contactInput(), email: 'x' }), options);
    assert.equal(invalid.status, 400);
    assert.match((await invalid.json()).error, /valid email/);
    const ok = await handleFormPost(post(contactInput()), options);
    assert.deepEqual(await ok.json(), { success: true, id: 'email-1' });
  });

  it('rate limits after five requests', async () => {
    const options = { limiter: createRateLimiter(), submit: async () => ({}), messages: contactMessages };
    for (let attempt = 0; attempt < 5; attempt += 1) assert.equal((await handleFormPost(post({}), options)).status, 200);
    assert.equal((await handleFormPost(post({}), options)).status, 429);
  });
});
