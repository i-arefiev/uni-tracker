import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireApplication, requireComment } from '../lib/access.js';
import { HttpError } from '../lib/errors.js';
import { publicDocument } from '../lib/serializers.js';
import { deleteWithFiles } from '../services/cleanup.js';
import { parseMultipartUpload, type SavedUpload } from '../services/uploads.js';
import { commentContent, updateCommentBody } from '../schemas/comment.js';
import { documentCategoryEnum, idParams } from '../schemas/common.js';

const applicationIdParams = z.object({ applicationId: z.uuid() });

const multipartFields = z.object({
  content: commentContent.default(''),
  category: documentCategoryEnum.default('OTHER'),
});

const attachmentsInclude = { attachments: { orderBy: { createdAt: 'asc' as const } } };

/** /api/applications/:applicationId/comments */
export const nestedCommentRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('onRequest', app.authenticate);
  const tags = ['comments'];

  app.get(
    '/',
    {
      schema: {
        tags,
        summary: 'Activity feed of an application (oldest first)',
        params: applicationIdParams,
      },
    },
    async (request) => {
      await requireApplication(app.prisma, request.user.id, request.params.applicationId);
      const comments = await app.prisma.comment.findMany({
        where: { applicationId: request.params.applicationId },
        orderBy: { createdAt: 'asc' },
        include: attachmentsInclude,
      });
      return comments.map((c) => ({ ...c, attachments: c.attachments.map(publicDocument) }));
    },
  );

  app.post(
    '/',
    {
      schema: {
        tags,
        summary: 'Post a comment, optionally with file attachments',
        description:
          'Send `application/json` `{ "content": "..." }`, or `multipart/form-data` with a `content` field, an optional `category` field and one or more file parts. Allowed files: PDF, DOCX, PNG, JPG, TXT.',
        params: applicationIdParams,
        consumes: ['application/json', 'multipart/form-data'],
      },
    },
    async (request, reply) => {
      const { applicationId } = request.params;
      await requireApplication(app.prisma, request.user.id, applicationId);

      let content: string;
      let category: z.infer<typeof documentCategoryEnum> = 'OTHER';
      let files: SavedUpload[] = [];

      if (request.isMultipart()) {
        const parsed = await parseMultipartUpload(
          request,
          app.storage,
          app.config.MAX_FILE_SIZE_MB,
        );
        files = parsed.files;
        const fields = multipartFields.safeParse(parsed.fields);
        if (!fields.success) {
          await app.storage.removeMany(files.map((f) => f.storedName));
          throw new HttpError(
            400,
            fields.error.issues[0]?.message ?? 'Invalid fields',
            'VALIDATION_ERROR',
          );
        }
        content = fields.data.content;
        category = fields.data.category;
      } else {
        const body = z.object({ content: commentContent }).safeParse(request.body);
        if (!body.success) throw new HttpError(400, 'content is required', 'VALIDATION_ERROR');
        content = body.data.content;
      }

      if (!content && files.length === 0) {
        throw new HttpError(
          400,
          'A comment needs text or at least one attachment',
          'VALIDATION_ERROR',
        );
      }

      try {
        const comment = await app.prisma.comment.create({
          data: {
            applicationId,
            content,
            attachments: {
              create: files.map((f) => ({
                ...f,
                category,
                userId: request.user.id,
                applicationId,
              })),
            },
          },
          include: attachmentsInclude,
        });
        await app.prisma.application.update({
          where: { id: applicationId },
          data: { updatedAt: new Date() },
        });
        return reply
          .code(201)
          .send({ ...comment, attachments: comment.attachments.map(publicDocument) });
      } catch (err) {
        await app.storage.removeMany(files.map((f) => f.storedName));
        throw err;
      }
    },
  );
};

/** /api/comments/:id */
export const commentRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('onRequest', app.authenticate);
  const tags = ['comments'];

  app.patch(
    '/:id',
    { schema: { tags, summary: 'Edit a comment', params: idParams, body: updateCommentBody } },
    async (request) => {
      const existing = await requireComment(app.prisma, request.user.id, request.params.id);
      if (existing.isSystem) {
        throw new HttpError(400, 'Automatic activity entries cannot be edited', 'SYSTEM_COMMENT');
      }
      const comment = await app.prisma.comment.update({
        where: { id: request.params.id },
        data: { content: request.body.content },
        include: attachmentsInclude,
      });
      return { ...comment, attachments: comment.attachments.map(publicDocument) };
    },
  );

  app.delete(
    '/:id',
    { schema: { tags, summary: 'Delete a comment and its attachments', params: idParams } },
    async (request, reply) => {
      const { id } = request.params;
      await requireComment(app.prisma, request.user.id, id);
      await deleteWithFiles(app.prisma, app.storage, request.log, { commentId: id }, (tx) =>
        tx.comment.delete({ where: { id } }),
      );
      return reply.code(204).send();
    },
  );
};
