import { z } from 'zod';
import { degreeEnum, optionalDate, optionalText } from './common.js';

export const checklistItem = z.object({
  id: z.string().trim().min(1).max(64).optional(),
  title: z.string().trim().min(1).max(200),
  completed: z.boolean().default(false),
});

export const createProgramBody = z.object({
  name: z.string().trim().min(1).max(200),
  degree: degreeEnum.optional(),
  language: optionalText(100),
  tuitionInfo: optionalText(5000),
  scholarshipInfo: optionalText(5000),
  openDate: optionalDate,
  deadline: optionalDate,
  requirementsNotes: optionalText(20_000),
  requiredDocs: z.array(checklistItem).max(100).optional(),
  minGpa: z.number().min(0).max(1000).nullable().optional(),
  minLanguageTest: optionalText(50),
  minLanguageScore: z.number().min(0).max(1000).nullable().optional(),
});

export const updateProgramBody = createProgramBody.partial();

export const universityIdParams = z.object({ universityId: z.uuid() });
