import { z } from 'zod';
import { booleanQuery, documentCategoryEnum } from './common.js';

export const updateDocumentBody = z.object({
  category: documentCategoryEnum,
});

export const downloadQuery = z.object({
  /** Render in the browser (PDF/images only) instead of forcing a download. */
  inline: booleanQuery.optional(),
});
