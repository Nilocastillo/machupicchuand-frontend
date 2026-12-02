import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { todayInPeru } from '@/lib/booking/peru-date';
import {
  bookingPayload, departureLabel, failureMessage, lowestPrice, priceBreakdown, priceLabel, quote, rateFromPrice,
  parseSavedTrip, readBookingResponse, toClientRates, selectionLabel, totalLabel, travelersLabel, validationMessage, type ClientRate,
} from '@/lib/booking/trip-planner';

const hotel: ClientRate = { id: 3, category: '3 estrellas', noHotel: false, label: '3-star hotel', singlePrice: 400, doublePrice: 300, triplePrice: null };
const noHotel: ClientRate = { id: 9, category: 'Sin hotel', noHotel: true, label: 'No hotel', singlePrice: null, doublePrice: null, triplePrice: null };

describe('quote', () => {
  it('prices the chosen room per person and multiplies by travelers', () => {
    assert.deepEqual(quote(hotel, 'double', 650, 2), { unit: 300, total: 600, tourOnly: false });
  });
  it('falls back to the tour price, flagged, when the room has no price', () => {
    assert.deepEqual(quote(hotel, 'triple', 650, 3), { unit: 650, total: 1950, tourOnly: true });
  });
  it('uses the tour price for "no hotel" without flagging it', () => {
    assert.deepEqual(quote(noHotel, 'double', 650, 1), { unit: 650, total: 650, tourOnly: false });
  });
  it('shows no total for an invalid traveler count and no price when nothing is priced', () => {
    assert.equal(quote(hotel, 'double', 650, null).total, null);
    assert.deepEqual(quote(undefined, undefined, null, 2), { unit: null, total: null, tourOnly: false });
  });
});

describe('labels', () => {
  it('formats selection, totals, prices, travelers and dates', () => {
    assert.equal(selectionLabel(undefined, undefined), 'Tour price');
    assert.equal(selectionLabel(hotel, 'Double'), '3-star hotel · Double');
    assert.equal(selectionLabel(noHotel, 'Double'), 'No hotel');
    assert.equal(totalLabel(true), 'Estimated tour total');
    assert.equal(priceLabel(null, 'USD'), 'On request');
    assert.equal(priceLabel(1250, 'USD').replace(/\s/g, ' '), 'USD 1,250');
    assert.equal(travelersLabel(1), '1 traveler');
    assert.equal(travelersLabel(3), '3 travelers');
    assert.equal(departureLabel('2026-12-01'), 'Dec 1, 2026');
  });
});

describe('bookingPayload', () => {
  const base = {
    tourSlug: 'classic', departure: '2026-12-01', travelers: '2', name: ' Ana ', email: ' ana@example.com ',
    phone: '', message: ' Hi ', website: '',
  };
  it('includes the hotel and room, trimmed contact fields and a numeric traveler count', () => {
    assert.deepEqual(bookingPayload({ ...base, rate: hotel, room: 'double' }), {
      tourSlug: 'classic', rateId: 3, category: '3 estrellas', room: 'double', departure: '2026-12-01',
      travelers: 2, name: 'Ana', email: 'ana@example.com', phone: '', message: 'Hi', website: '',
    });
  });
  it('sends no room for "no hotel" and no rate for tour-only bookings', () => {
    assert.equal(bookingPayload({ ...base, rate: noHotel, room: 'double' }).room, undefined);
    const tourOnly = bookingPayload({ ...base, rate: undefined, room: undefined });
    assert.equal('rateId' in tourOnly, false);
  });
});

describe('booking response', () => {
  it('returns the reference on success', () => {
    assert.deepEqual(readBookingResponse(true, { success: true, id: 'abc' }), { reference: 'abc' });
    assert.deepEqual(readBookingResponse(true, { success: true }), {});
  });
  it('throws the API message, or a generic one', () => {
    assert.throws(() => readBookingResponse(false, { error: 'Date unavailable.' }), /Date unavailable\./);
    assert.throws(() => readBookingResponse(true, null), /could not be sent/);
  });
  it('hides network and timeout details from travelers', () => {
    assert.equal(failureMessage(new Error('Date unavailable.')), 'Date unavailable.');
    assert.match(failureMessage(new TypeError('Failed to fetch')), /could not be sent/);
    assert.match(failureMessage(Object.assign(new Error('t'), { name: 'TimeoutError' })), /could not be sent/);
  });
});

describe('todayInPeru', () => {
  it('uses the Lima calendar day around UTC midnight', () => {
    assert.equal(todayInPeru(new Date('2026-11-04T02:30:00Z')), '2026-11-03');
    assert.equal(todayInPeru(new Date('2026-11-04T05:30:00Z')), '2026-11-04');
  });
});

describe('price headline and breakdown', () => {
  it('takes the cheapest room per category and falls back to the tour price', () => {
    assert.equal(rateFromPrice(hotel, 650), 300);
    assert.equal(rateFromPrice(noHotel, 650), 650);
    assert.equal(rateFromPrice({ ...hotel, singlePrice: null, doublePrice: null }, 650), 650);
  });
  it('finds the lowest bookable price', () => {
    assert.equal(lowestPrice([hotel, noHotel], 650), 300);
    assert.equal(lowestPrice([], 650), 650);
    assert.equal(lowestPrice([], null), null);
  });
  it('spells out the per-person maths', () => {
    assert.equal(priceBreakdown(300, 2, 'USD').replace(/\s/g, ' '), 'USD 300 per person × 2 travelers');
    assert.equal(priceBreakdown(300, null, 'USD').replace(/\s/g, ' '), 'USD 300 per person');
    assert.equal(priceBreakdown(null, 2, 'USD'), 'Price on request');
  });
});

describe('validationMessage', () => {
  const valid = { valueMissing: false, typeMismatch: false, rangeUnderflow: false, rangeOverflow: false, badInput: false, stepMismatch: false, tooLong: false };
  it('explains each field in plain words', () => {
    assert.equal(validationMessage('departure', { ...valid, valueMissing: true }), 'Choose your departure date.');
    assert.equal(validationMessage('departure', { ...valid, rangeUnderflow: true }), 'Choose a date from today onwards.');
    assert.equal(validationMessage('email', { ...valid, typeMismatch: true }), 'Enter a valid email, like name@example.com.');
    assert.match(validationMessage('travelers', { ...valid, rangeOverflow: true }), /WhatsApp/);
    assert.equal(validationMessage('rateId', { ...valid, valueMissing: true }), 'Choose a hotel category.');
  });
});

describe('parseSavedTrip', () => {
  it('restores only valid trip choices', () => {
    const raw = JSON.stringify({ travelers: 3, departure: '2026-12-01', rateId: 3, room: 'double', name: 'Ana' });
    assert.deepEqual(parseSavedTrip(raw, [hotel], '2026-11-30'), { travelers: 3, departure: '2026-12-01', rateId: 3, room: 'double' });
  });
  it('drops past dates, unknown rates, bad values and broken JSON', () => {
    const raw = JSON.stringify({ travelers: 0, departure: '2026-11-01', rateId: 99, room: 'suite' });
    assert.deepEqual(parseSavedTrip(raw, [hotel], '2026-11-30'), {});
    assert.deepEqual(parseSavedTrip('{oops', [hotel], '2026-11-30'), {});
    assert.deepEqual(parseSavedTrip(null, [hotel], '2026-11-30'), {});
  });
});

describe('toClientRates', () => {
  it('labels categories and tells repeated ones apart', () => {
    const rates = toClientRates([
      { id: 1, category: '3 estrellas', singlePrice: 1, doublePrice: 2, triplePrice: null },
      { id: 2, category: '3 estrellas', singlePrice: 1, doublePrice: 2, triplePrice: null },
      { id: 3, category: 'Sin hotel', singlePrice: null, doublePrice: null, triplePrice: null },
    ]);
    assert.deepEqual(rates.map(({ label, noHotel }) => [label, noHotel]), [
      ['3-star hotel · Option 1', false], ['3-star hotel · Option 2', false], ['No hotel', true],
    ]);
  });
});
