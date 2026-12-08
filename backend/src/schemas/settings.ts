import { z } from 'zod';
import { isValidTimeZone } from '../services/reminders.js';

export const reminderDaysSchema = z
  .array(z.number().int().min(0).max(90))
  .max(10)
  .transform((days) => [...new Set(days)].sort((a, b) => b - a));

export const updateNotificationSettingsBody = z.object({
  telegramEnabled: z.boolean().optional(),
  /**
   * Omitted, empty or still-masked → keep the saved token; `null` → remove it;
   * anything else → validate and store (encrypted).
   */
  telegramBotToken: z.string().trim().max(200).nullable().optional(),
  telegramChatId: z
    .string()
    .trim()
    .max(64)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional(),
  reminderDays: reminderDaysSchema.optional(),
  notifyOnStatusChange: z.boolean().optional(),
  timezone: z.string().trim().max(64).refine(isValidTimeZone, 'Unknown timezone').optional(),
});

export const testNotificationBody = z
  .object({
    /** Optional unsaved values from the form; fall back to the saved settings. */
    telegramBotToken: z.string().trim().max(200).optional(),
    telegramChatId: z.string().trim().max(64).optional(),
  })
  .nullish();

export const connectBody = z
  .object({
    /** A new token from the form; omitted, empty or masked → the saved token. */
    telegramBotToken: z.string().trim().max(200).optional(),
  })
  .nullish();
