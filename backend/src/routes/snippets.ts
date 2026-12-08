import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { notFound } from '../lib/errors.js';
import { idParams } from '../schemas/common.js';

const createSnippetBody = z.object({
  title: z.string().trim().min(1).max(120),
  subject: z.string().trim().max(300).default(''),
  body: z
    .string()
    .max(20_000)
    .refine((v) => v.trim().length > 0, 'Body is required'),
});
const updateSnippetBody = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  subject: z.string().trim().max(300).optional(),
  body: z
    .string()
    .max(20_000)
    .refine((v) => v.trim().length > 0, 'Body is required')
    .optional(),
});

/** Email templates; placeholders such as {{university}} are filled in by the client. */
const snippetRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('onRequest', app.authenticate);
  const tags = ['snippets'];

  const requireSnippet = async (userId: string, id: string) => {
    const found = await app.prisma.emailSnippet.findFirst({ where: { id, userId } });
    if (!found) throw notFound('Snippet');
    return found;
  };

  app.get('/', { schema: { tags, summary: 'List your email templates' } }, async (request) =>
    app.prisma.emailSnippet.findMany({
      where: { userId: request.user.id },
      orderBy: { title: 'asc' },
    }),
  );

  app.post(
    '/',
    { schema: { tags, summary: 'Create an email template', body: createSnippetBody } },
    async (request, reply) => {
      const created = await app.prisma.emailSnippet.create({
        data: { ...request.body, userId: request.user.id },
      });
      return reply.code(201).send(created);
    },
  );

  app.patch(
    '/:id',
    {
      schema: {
        tags,
        summary: 'Update an email template',
        params: idParams,
        body: updateSnippetBody,
      },
    },
    async (request) => {
      const current = await requireSnippet(request.user.id, request.params.id);
      return app.prisma.emailSnippet.update({ where: { id: current.id }, data: request.body });
    },
  );

  app.delete(
    '/:id',
    { schema: { tags, summary: 'Delete an email template', params: idParams } },
    async (request, reply) => {
      const current = await requireSnippet(request.user.id, request.params.id);
      await app.prisma.emailSnippet.delete({ where: { id: current.id } });
      return reply.code(204).send();
    },
  );
};

export default snippetRoutes;
