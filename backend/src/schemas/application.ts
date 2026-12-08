import { z } from 'zod';
import { applicationStatusEnum, booleanQuery, optionalDate, optionalText } from './common.js';
import { checklistItem } from './program.js';

export const createApplicationBody = z.object({
  programId: z.uuid(),
  status: applicationStatusEnum.optional(),
  appliedAt: optionalDate,
  applicationNumber: optionalText(200),
  coordinatorContact: optionalText(2000),
  resultNotes: optionalText(20_000),
});

export const updateApplicationBody = createApplicationBody
  .omit({ programId: true })
  .partial()
  .extend({
    /** Replaces the application's tags with exactly these (all must belong to the user). */
    tagIds: z.array(z.uuid()).max(50).optional(),
    /** Replaces the relocation & visa checklist. */
    relocationChecklist: z.array(checklistItem).max(100).optional(),
  });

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
  /** Comma-separated tag IDs; matches applications with any of them. */
  tags: z
    .string()
    .optional()
    .transform((v, ctx) => {
      if (!v) return undefined;
      const parsed = z.array(z.uuid()).max(50).safeParse(v.split(',').filter(Boolean));
      if (!parsed.success) {
        ctx.addIssue({ code: 'custom', message: 'Invalid tag filter' });
        return z.NEVER;
      }
      return parsed.data;
    }),
  sort: z.enum(['deadline', 'updated', 'created', 'university', 'status']).default('deadline'),
});
