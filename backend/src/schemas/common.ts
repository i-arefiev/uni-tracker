import { z } from 'zod';

export const idParams = z.object({ id: z.uuid() });

/** Optional free-text field: trims, maps "" to null. */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional();

/** Optional http(s) URL: rejects other schemes (e.g. javascript:), maps "" to null. */
export const optionalUrl = z
  .string()
  .trim()
  .max(2048)
  .refine((v) => v === '' || /^https?:\/\/[^\s]+$/i.test(v), 'Must be an http(s) URL')
  .transform((v) => (v === '' ? null : v))
  .nullable()
  .optional();

/** Accepts "YYYY-MM-DD" or a full ISO-8601 timestamp; "" or null clears the value. */
export const optionalDate = z
  .union([z.iso.date(), z.iso.datetime({ offset: true }), z.literal('')])
  .transform((v) => (v === '' ? null : new Date(v)))
  .nullable()
  .optional();

export const priorityEnum = z.enum(['LOW', 'MEDIUM', 'HIGH']);
export const degreeEnum = z.enum(['BACHELOR', 'MASTER', 'PHD', 'OTHER']);
export const applicationStatusEnum = z.enum([
  'INTERESTED',
  'PREPARING',
  'APPLIED',
  'INTERVIEW',
  'OFFER',
  'WAITLISTED',
  'REJECTED',
]);
export const documentCategoryEnum = z.enum([
  'CV',
  'MOTIVATION_LETTER',
  'TRANSCRIPT',
  'DIPLOMA',
  'LANGUAGE_CERT',
  'RECOMMENDATION',
  'OTHER',
]);

export const booleanQuery = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');
