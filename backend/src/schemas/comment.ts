import { z } from 'zod';

export const commentContent = z.string().trim().max(20_000);

export const createCommentJsonBody = z.object({
  content: commentContent.min(1),
});

export const updateCommentBody = z.object({
  content: commentContent.min(1),
});
