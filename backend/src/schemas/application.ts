import { z } from 'zod';
import { applicationStatusEnum, booleanQuery, optionalDate, optionalText } from './common.js';

export const createApplicationBody = z.object({
  programId: z.uuid(),
  status: applicationStatusEnum.optional(),
  appliedAt: optionalDate,
  applicationNumber: optionalText(200),
  coordinatorContact: optionalText(2000),
  resultNotes: optionalText(20_000),
});

export const updateApplicationBody = createApplicationBody.omit({ programId: true }).partial();

export const listApplicationsQuery = z.object({
  /** One status or a comma-separated list, e.g. `APPLIED,INTERVIEW`. */
  status: z
    .string()
    .trim()
    .optional()
    .transform((v, ctx) => {
      if (!v) return undefined;
      const parts = v
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      const parsed = z.array(applicationStatusEnum).safeParse(parts);
      if (!parsed.success) {
        ctx.addIssue({ code: 'custom', message: 'Invalid status filter' });
        return z.NEVER;
      }
      return parsed.data;
    }),
  country: z.string().trim().max(100).optional(),
  q: z.string().trim().max(200).optional(),
  universityId: z.uuid().optional(),
  includeArchived: booleanQuery.optional(),
  sort: z.enum(['deadline', 'updated', 'created', 'university', 'status']).default('deadline'),
});
