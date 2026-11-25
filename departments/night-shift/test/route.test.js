import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deliveryOrder, nextStop } from '../src/route.js';

const at = (iso) => Date.parse(iso);

test('deliveryOrder groups zones that share a midnight and sorts the names in each group', () => {
  const order = deliveryOrder(
    ['UTC', 'Europe/Paris', 'Europe/London', 'Europe/Berlin', 'Africa/Lagos', 'Africa/Abidjan'],
    '2024-12-25',
  );
  assert.deepEqual(order, [
    { at: at('2024-12-24T23:00:00Z'), zones: ['Africa/Lagos', 'Europe/Berlin', 'Europe/Paris'] },
    { at: at('2024-12-25T00:00:00Z'), zones: ['Africa/Abidjan', 'Europe/London', 'UTC'] },
  ]);
});

test('deliveryOrder follows the daylight saving rules of the requested date', () => {
  const zones = ['UTC', 'Europe/London', 'Europe/Berlin', 'Africa/Lagos'];
  assert.deepEqual(deliveryOrder(zones, '2024-07-01'), [
    { at: at('2024-06-30T22:00:00Z'), zones: ['Europe/Berlin'] },
    { at: at('2024-06-30T23:00:00Z'), zones: ['Africa/Lagos', 'Europe/London'] },
    { at: at('2024-07-01T00:00:00Z'), zones: ['UTC'] },
  ]);
  assert.deepEqual(deliveryOrder(zones, '2024-12-25'), [
    { at: at('2024-12-24T23:00:00Z'), zones: ['Africa/Lagos', 'Europe/Berlin'] },
    { at: at('2024-12-25T00:00:00Z'), zones: ['Europe/London', 'UTC'] },
  ]);
});

test('deliveryOrder keeps zones whose midnights differ by minutes as separate stops', () => {
  const order = deliveryOrder(
    ['Asia/Kolkata', 'Pacific/Tongatapu', 'Asia/Kathmandu', 'Pacific/Chatham', 'Pacific/Auckland', 'Pacific/Kiritimati'],
    '2024-12-25',
  );
  assert.deepEqual(order, [
    { at: at('2024-12-24T10:00:00Z'), zones: ['Pacific/Kiritimati'] },
    { at: at('2024-12-24T10:15:00Z'), zones: ['Pacific/Chatham'] },
    { at: at('2024-12-24T11:00:00Z'), zones: ['Pacific/Auckland', 'Pacific/Tongatapu'] },
    { at: at('2024-12-24T18:15:00Z'), zones: ['Asia/Kathmandu'] },
    { at: at('2024-12-24T18:30:00Z'), zones: ['Asia/Kolkata'] },
  ]);
});

test('deliveryOrder plans a full run from the date line eastwards to the west', () => {
  const order = deliveryOrder(
    [
      'America/Los_Angeles',
      'Pacific/Pago_Pago',
      'Europe/Berlin',
      'Asia/Tokyo',
      'America/St_Johns',
      'UTC',
      'Pacific/Fiji',
      'Pacific/Auckland',
      'Asia/Kolkata',
      'America/New_York',
      'Pacific/Kiritimati',
    ],
    '2024-12-25',
  );
  assert.deepEqual(
    order.map((stop) => [new Date(stop.at).toISOString(), stop.zones]),
    [
      ['2024-12-24T10:00:00.000Z', ['Pacific/Kiritimati']],
      ['2024-12-24T11:00:00.000Z', ['Pacific/Auckland']],
      ['2024-12-24T12:00:00.000Z', ['Pacific/Fiji']],
      ['2024-12-24T15:00:00.000Z', ['Asia/Tokyo']],
      ['2024-12-24T18:30:00.000Z', ['Asia/Kolkata']],
      ['2024-12-24T23:00:00.000Z', ['Europe/Berlin']],
      ['2024-12-25T00:00:00.000Z', ['UTC']],
      ['2024-12-25T03:30:00.000Z', ['America/St_Johns']],
      ['2024-12-25T05:00:00.000Z', ['America/New_York']],
      ['2024-12-25T08:00:00.000Z', ['America/Los_Angeles']],
      ['2024-12-25T11:00:00.000Z', ['Pacific/Pago_Pago']],
    ],
  );
});

test('deliveryOrder does not modify its input, collapses repeated zones and accepts an empty list', () => {
  const zones = Object.freeze(['UTC', 'Europe/London', 'UTC']);
  assert.deepEqual(deliveryOrder(zones, '2024-12-25'), [
    { at: at('2024-12-25T00:00:00Z'), zones: ['Europe/London', 'UTC'] },
  ]);
  assert.deepEqual(zones, ['UTC', 'Europe/London', 'UTC']);
  assert.deepEqual(deliveryOrder([], '2024-12-25'), []);
  assert.throws(() => deliveryOrder(['Nowhere/Land'], '2024-12-25'), RangeError);
  assert.throws(() => deliveryOrder(['UTC'], '2024-12-32'), RangeError);
});

test('nextStop returns the first stop strictly after now, with the wait and a copy of the zones', () => {
  const order = deliveryOrder(['Asia/Tokyo', 'Europe/Berlin', 'America/New_York'], '2024-12-25');
  const before = at('2024-12-24T12:00:00Z');
  const next = nextStop(order, before);
  assert.deepEqual(next, { at: at('2024-12-24T15:00:00Z'), zones: ['Asia/Tokyo'], waitMs: 3 * 3_600_000 });
  assert.notEqual(next.zones, order[0].zones);
  assert.deepEqual(nextStop(order, at('2024-12-24T15:00:00.001Z')), {
    at: at('2024-12-24T23:00:00Z'),
    zones: ['Europe/Berlin'],
    waitMs: 8 * 3_600_000 - 1,
  });
});

test('nextStop treats a stop at exactly now as reached, returns null after the last one and ignores input order', () => {
  const order = deliveryOrder(['Asia/Tokyo', 'Europe/Berlin', 'America/New_York'], '2024-12-25');
  assert.equal(nextStop(order, at('2024-12-24T15:00:00Z')).at, at('2024-12-24T23:00:00Z'));
  assert.equal(nextStop(order, at('2024-12-25T05:00:00Z')), null);
  assert.equal(nextStop([], 0), null);
  const shuffled = [order[2], order[0], order[1]];
  assert.equal(nextStop(shuffled, at('2024-12-24T16:00:00Z')).at, at('2024-12-24T23:00:00Z'));
  assert.deepEqual(
    shuffled.map((stop) => stop.at),
    [order[2].at, order[0].at, order[1].at],
  );
});
