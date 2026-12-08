import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireApplication, requireDocument } from '../lib/access.js';
import { HttpError, notFound } from '../lib/errors.js';
import { publicDocument } from '../lib/serializers.js';
import { contentDisposition, isInlinePreviewable } from '../services/file-types.js';
import { parseMultipartUpload } from '../services/uploads.js';
import { documentCategoryEnum, idParams } from '../schemas/common.js';
import { downloadQuery, updateDocumentBody } from '../schemas/document.js';

const applicationIdParams = z.object({ applicationId: z.uuid() });
const uploadFields = z.object({ category: documentCategoryEnum.default('OTHER') });

/** /api/applications/:applicationId/documents */
export const nestedDocumentRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('onRequest', app.authenticate);
  const tags = ['documents'];

  app.get(
    '/',
    {
      schema: {
        tags,
        summary: 'All documents of an application',
        description:
          'Aggregates direct uploads and files attached to comments. `source` is `comment` or `direct`; comment attachments include a short excerpt of their comment.',
        params: applicationIdParams,
      },
    },
    async (request) => {
      await requireApplication(app.prisma, request.user.id, request.params.applicationId);
      const documents = await app.prisma.document.findMany({
        where: { applicationId: request.params.applicationId, userId: request.user.id },
        orderBy: { createdAt: 'desc' },
        include: { comment: { select: { id: true, content: true, createdAt: true } } },
      });
      return documents.map(({ comment, ...doc }) => ({
        ...publicDocument({ ...doc }),
        source: comment ? ('comment' as const) : ('direct' as const),
        comment: comment
          ? {
              id: comment.id,
              createdAt: comment.createdAt,
              excerpt:
                comment.content.length > 140
                  ? `${comment.content.slice(0, 140)}…`
                  : comment.content,
            }
          : null,
      }));
    },
  );

  app.post(
    '/',
    {
      schema: {
        tags,
        summary: 'Upload documents directly to an application',
        description:
          '`multipart/form-data` with an optional `category` field and one or more file parts (PDF, DOCX, PNG, JPG, TXT).',
        params: applicationIdParams,
        consumes: ['multipart/form-data'],
      },
    },
    async (request, reply) => {
      const { applicationId } = request.params;
      await requireApplication(app.prisma, request.user.id, applicationId);

      const { fields, files } = await parseMultipartUpload(
        request,
        app.storage,
        app.config.MAX_FILE_SIZE_MB,
      );
      const cleanup = () => app.storage.removeMany(files.map((f) => f.storedName));

      const parsed = uploadFields.safeParse(fields);
      if (!parsed.success) {
        await cleanup();
        throw new HttpError(400, 'Invalid document category', 'VALIDATION_ERROR');
      }
      if (files.length === 0) throw new HttpError(400, 'No files were uploaded', 'NO_FILES');

      try {
        const documents = await app.prisma.$transaction(
          files.map((f) =>
            app.prisma.document.create({
              data: {
                ...f,
                category: parsed.data.category,
                userId: request.user.id,
                applicationId,
              },
            }),
          ),
        );
        return reply.code(201).send(documents.map(publicDocument));
      } catch (err) {
        await cleanup();
        throw err;
      }
    },
  );
};

/** /api/documents/:id */
export const documentRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('onRequest', app.authenticate);
  const tags = ['documents'];

  app.get(
    '/:id',
    { schema: { tags, summary: 'Document metadata', params: idParams } },
    async (request) => {
      const doc = await requireDocument(app.prisma, request.user.id, request.params.id);
      return publicDocument(doc);
    },
  );

  app.get(
    '/:id/download',
    {
      schema: {
        tags,
        summary: 'Download a document (or view it inline with ?inline=true)',
        params: idParams,
        querystring: downloadQuery,
      },
    },
    async (request, reply) => {
      const doc = await requireDocument(app.prisma, request.user.id, request.params.id);
      if (!(await app.storage.exists(doc.storedName))) throw notFound('File');

      const inline = request.query.inline === true && isInlinePreviewable(doc.mimeType);
      reply
        .header('Content-Type', doc.mimeType)
        .header('Content-Length', String(doc.sizeBytes))
        .header(
          'Content-Disposition',
          contentDisposition(inline ? 'inline' : 'attachment', doc.originalName),
        )
        .header('X-Content-Type-Options', 'nosniff')
        .header('Cache-Control', 'private, no-store');
      return reply.send(app.storage.createReadStream(doc.storedName));
    },
  );

  app.patch(
    '/:id',
    {
      schema: {
        tags,
        summary: 'Change a document category',
        params: idParams,
        body: updateDocumentBody,
      },
    },
    async (request) => {
      await requireDocument(app.prisma, request.user.id, request.params.id);
      const doc = await app.prisma.document.update({
        where: { id: request.params.id },
        data: { category: request.body.category },
      });
      return publicDocument(doc);
    },
  );

  app.delete(
    '/:id',
    { schema: { tags, summary: 'Delete a document and its file', params: idParams } },
    async (request, reply) => {
      const doc = await requireDocument(app.prisma, request.user.id, request.params.id);
      await app.prisma.document.delete({ where: { id: doc.id } });
      try {
        await app.storage.remove(doc.storedName);
      } catch (err) {
        request.log.warn({ err, file: doc.storedName }, 'Could not remove file from disk');
      }
      return reply.code(204).send();
    },
  );
};
