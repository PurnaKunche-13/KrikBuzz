import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkoutSchema,
  estimatedDeliveryDate,
  shipmentUpdate,
  shipmentSchema,
} from './delivery';

test('delivery estimate uses Indian calendar day + 10, including month and year rollover', () => {
  assert.equal(
    estimatedDeliveryDate(new Date('2026-12-25T04:00:00Z')).toISOString(),
    '2027-01-04T00:00:00.000Z',
  );
  // 20:00 UTC on December 31 is already January 1 in India.
  assert.equal(
    estimatedDeliveryDate(new Date('2026-12-31T20:00:00Z')).toISOString(),
    '2027-01-11T00:00:00.000Z',
  );
  assert.equal(
    estimatedDeliveryDate(new Date('2028-02-24T00:00:00Z')).toISOString(),
    '2028-03-05T00:00:00.000Z',
  );
});
const valid = {
  rewardId: 'reward',
  requestId: 'd93bcde8-5c3c-46d6-9bd1-2ef4026dd356',
  expectedCost: 300,
  delivery: {
    recipientName: 'Test Fan',
    mobile: '+91 90000 00000',
    addressLine1: '12 Example Street',
    city: 'Example City',
    state: 'Andhra Pradesh',
    postalCode: '534001',
    country: 'India',
  },
};
test('checkout rejects missing delivery information, invalid phone and invalid Indian PIN', () => {
  assert.ok(checkoutSchema.safeParse(valid).success);
  assert.ok(!checkoutSchema.safeParse({ ...valid, delivery: undefined }).success);
  assert.ok(
    !checkoutSchema.safeParse({
      ...valid,
      delivery: { ...valid.delivery, mobile: 'abc' },
    }).success,
  );
  assert.ok(
    !checkoutSchema.safeParse({
      ...valid,
      delivery: { ...valid.delivery, postalCode: '123' },
    }).success,
  );
  assert.ok(!checkoutSchema.safeParse({ ...valid, expectedCost: 0 }).success);
  assert.ok(
    checkoutSchema.safeParse({
      ...valid,
      delivery: { ...valid.delivery, country: 'United Kingdom', postalCode: 'SW1A 1AA' },
    }).success,
  );
});
test('shipment stages advance in sequence, preserve timestamps and reject stale writes', () => {
  const now = new Date('2026-12-25T00:00:00Z');
  const input = shipmentSchema.parse({
    version: 0,
    status: 'DELIVERY_INITIATED',
    courier: '',
    trackingNumber: '',
    shipmentNote: 'Packed',
  });
  const current = { status: 'ORDER_PLACED', version: 0 };
  const update = shipmentUpdate(current, input, now);
  assert.equal(update.deliveryInitiatedAt, now);
  assert.deepEqual(update.version, { increment: 1 });
  assert.throws(
    () => shipmentUpdate(current, { ...input, status: 'DELIVERED' }, now),
    /current or next/,
  );
  assert.throws(
    () => shipmentUpdate({ status: 'DELIVERY_INITIATED', version: 1 }, input, now),
    /changed/,
  );
  const initiated = { status: 'DELIVERY_INITIATED', version: 1 };
  assert.throws(
    () => shipmentUpdate(initiated, { ...input, status: 'SHIPPED', version: 1 }, now),
    /courier/,
  );
  const shipped = shipmentUpdate(
    initiated,
    { ...input, status: 'SHIPPED', version: 1, courier: 'Self delivery' },
    now,
  );
  assert.equal(shipped.shippedAt, now);
  assert.equal(shipped.deliveryInitiatedAt, undefined);
  const same = shipmentUpdate(
    { status: 'SHIPPED', version: 2 },
    {
      ...input,
      status: 'SHIPPED',
      version: 2,
      courier: 'Self delivery',
      trackingNumber: 'TEST-001',
    },
    new Date(),
  );
  assert.equal(same.shippedAt, undefined);
  assert.throws(
    () =>
      shipmentUpdate({ status: 'SHIPPED', version: 2 }, { ...input, version: 2 }, now),
    /current or next/,
  );
  assert.equal(
    shipmentUpdate(
      { status: 'FULFILLED', version: 0 },
      { ...input, status: 'DELIVERED' },
      now,
    ).deliveredAt,
    now,
  );
});
