import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type { checklistItem } from '../schemas/program.js';

// A type alias (not an interface) so it is assignable to Prisma's JSON input type.
export type ChecklistItem = { id: string; title: string; completed: boolean };

/** Gives every checklist item a stable id. */
export const normalizeChecklist = (items: z.infer<typeof checklistItem>[] | undefined) =>
  items?.map((item): ChecklistItem => ({
    id: item.id ?? randomUUID(),
    title: item.title,
    completed: item.completed,
  }));

/** Saved on an application the first time it reaches OFFER. */
export const RELOCATION_DEFAULTS: readonly string[] = [
  'Accept the offer / pay the deposit',
  'Apostille or legalize diplomas and transcripts',
  'Book a visa appointment',
  'Proof of funds (blocked account, bank statement or scholarship letter)',
  'Health insurance',
  'Find housing',
  'Book travel',
  'Register your address after arrival',
];

export const defaultRelocationChecklist = (): ChecklistItem[] =>
  RELOCATION_DEFAULTS.map((title, i) => ({ id: `default-${i + 1}`, title, completed: false }));
