import { z } from 'zod';
import { BadRequestException, ConflictException } from '@nestjs/common';

export const ORDER_STAGES = [
  'ORDER_PLACED',
  'DELIVERY_INITIATED',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
] as const;
export type OrderStage = (typeof ORDER_STAGES)[number];

const phone = z
  .string()
  .trim()
  .max(30)
  .refine((value) => {
    if (!/^\+?[\d ()-]+$/.test(value)) return false;
    const digits = value.replace(/\D/g, '');
    return digits.length >= 7 && digits.length <= 15;
  }, 'Enter a valid mobile number (7–15 digits, including country code if applicable)');

export const deliverySchema = z
  .object({
    recipientName: z.string().trim().min(2, 'Enter the recipient name').max(100),
    mobile: phone,
    alternateMobile: z.union([z.literal(''), phone]).default(''),
    addressLine1: z
      .string()
      .trim()
      .min(5, 'Enter a complete house and street address')
      .max(200),
    addressLine2: z.string().trim().max(150).default(''),
    landmark: z.string().trim().max(100).default(''),
    city: z.string().trim().min(2, 'Enter the city or town').max(100),
    state: z.string().trim().min(2, 'Enter the state or region').max(100),
    postalCode: z
      .string()
      .trim()
      .min(3, 'Enter the postal code')
      .max(15)
      .regex(/^[a-zA-Z0-9 -]+$/, 'Enter a valid postal code'),
    country: z.string().trim().min(2, 'Enter the country').max(80),
  })
  .superRefine((delivery, ctx) => {
    if (/^india$/i.test(delivery.country) && !/^[1-9]\d{5}$/.test(delivery.postalCode)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['postalCode'],
        message: 'Enter a valid 6-digit Indian PIN code',
      });
    }
  });

export const checkoutSchema = z.object({
  rewardId: z.string().min(1).max(100),
  requestId: z.string().uuid(),
  expectedCost: z.number().int().positive(),
  delivery: deliverySchema,
});

// Store a calendar date, not a delivery appointment or a guaranteed arrival time.
// Use the same business timezone for every checkout, regardless of server locale.
export function estimatedDeliveryDate(orderedAt: Date): Date {
  const fields = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(orderedAt);
  const number = (type: Intl.DateTimeFormatPartTypes) =>
    Number(fields.find((part) => part.type === type)?.value);
  return new Date(Date.UTC(number('year'), number('month') - 1, number('day') + 10));
}

export const shipmentSchema = z.object({
  version: z.number().int().nonnegative(),
  status: z.enum(ORDER_STAGES),
  courier: z.string().trim().max(100),
  trackingNumber: z.string().trim().max(100),
  shipmentNote: z.string().trim().max(300),
});

export function shipmentUpdate(
  current: { status: string; version: number },
  input: z.infer<typeof shipmentSchema>,
  now: Date,
) {
  if (current.version !== input.version) {
    throw new ConflictException('This order changed. Refresh and try again.');
  }
  const previous = current.status === 'PENDING' ? 'ORDER_PLACED' : current.status;
  const oldIndex = ORDER_STAGES.indexOf(previous as OrderStage);
  const nextIndex = ORDER_STAGES.indexOf(input.status);
  // Existing FULFILLED records did not establish an actual delivery. An admin may
  // explicitly confirm delivery now, without inventing dates for earlier milestones.
  const legacyDelivery = previous === 'FULFILLED' && input.status === 'DELIVERED';
  if (
    !legacyDelivery &&
    (oldIndex < 0 || nextIndex < oldIndex || nextIndex > oldIndex + 1)
  ) {
    throw new ConflictException('Select the current or next delivery stage.');
  }
  if (nextIndex >= 2 && !input.courier && !legacyDelivery) {
    throw new BadRequestException(
      'Enter the courier or self-delivery service before shipping.',
    );
  }
  const timestamps =
    previous === input.status
      ? {}
      : input.status === 'DELIVERY_INITIATED'
        ? { deliveryInitiatedAt: now }
        : input.status === 'SHIPPED'
          ? { shippedAt: now }
          : input.status === 'OUT_FOR_DELIVERY'
            ? { outForDeliveryAt: now }
            : input.status === 'DELIVERED'
              ? { deliveredAt: now }
              : {};
  return {
    status: input.status,
    courier: input.courier || null,
    trackingNumber: input.trackingNumber || null,
    shipmentNote: input.shipmentNote || null,
    ...timestamps,
    updatedAt: now,
    version: { increment: 1 },
  };
}
