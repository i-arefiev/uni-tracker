import { z } from 'zod';
import { booleanQuery, optionalText, optionalUrl, priorityEnum } from './common.js';

export const createUniversityBody = z.object({
  name: z.string().trim().min(1).max(200),
  country: optionalText(100),
  city: optionalText(100),
  websiteUrl: optionalUrl,
  portalUrl: optionalUrl,
  priority: priorityEnum.optional(),
  notes: z.string().max(100_000).optional(),
});

export const updateUniversityBody = createUniversityBody.partial().extend({
  isArchived: z.boolean().optional(),
});

export const listUniversitiesQuery = z.object({
  archived: z.enum(['true', 'false', 'all']).default('false'),
  q: z.string().trim().max(200).optional(),
});

export const universityDetailQuery = z.object({
  includeArchivedApps: booleanQuery.optional(),
});
