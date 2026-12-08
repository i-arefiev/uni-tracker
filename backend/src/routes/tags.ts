import { Prisma } from '@prisma/client';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { HttpError, notFound } from '../lib/errors.js';
import { idParams } from '../schemas/common.js';

export const TAG_COLORS = [
  'gray',
  'red',
  'orange',
  'amber',
  'green',
  'teal',
  'blue',
  'indigo',
  'violet',
  'pink',
] as const;

const createTagBody = z.object({
  name: z.string().trim().min(1).max(40),
  color: z.enum(TAG_COLORS).default('gray'),
});
const updateTagBody = z.object({
  name: z.string().trim().min(1).max(40).optional(),
  color: z.enum(TAG_COLORS).optional(),
});

const duplicate = () => new HttpError(409, 'You already have a tag with this name', 'TAG_EXISTS');
const isUniqueViolation = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';

const tagRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('onRequest', app.authenticate);
  const tags = ['tags'];

  const requireTag = async (userId: string, id: string) => {
    const tag = await app.prisma.tag.findFirst({ where: { id, userId } });
    if (!tag) throw notFound('Tag');
    return tag;
  };

  app.get(
    '/',
    { schema: { tags, summary: 'List your tags with usage counts' } },
    async (request) => {
      const list = await app.prisma.tag.findMany({
        where: { userId: request.user.id },
        orderBy: { name: 'asc' },
        include: { _count: { select: { applications: true } } },
      });
      return list.map(({ _count, ...tag }) => ({ ...tag, applicationCount: _count.applications }));
    },
  );

  app.post(
    '/',
    { schema: { tags, summary: 'Create a tag', body: createTagBody } },
    async (request, reply) => {
      try {
        const tag = await app.prisma.tag.create({
          data: { ...request.body, userId: request.user.id },
        });
        return reply.code(201).send(tag);
      } catch (err) {
        if (isUniqueViolation(err)) throw duplicate();
        throw err;
      }
    },
  );

  app.patch(
    '/:id',
    { schema: { tags, summary: 'Rename or recolor a tag', params: idParams, body: updateTagBody } },
    async (request) => {
      await requireTag(request.user.id, request.params.id);
      try {
        return await app.prisma.tag.update({
          where: { id: request.params.id },
          data: request.body,
        });
      } catch (err) {
        if (isUniqueViolation(err)) throw duplicate();
        throw err;
      }
    },
  );

  app.delete(
    '/:id',
    {
      schema: {
        tags,
        summary: 'Delete a tag (removes it from all applications)',
        params: idParams,
      },
    },
    async (request, reply) => {
      await requireTag(request.user.id, request.params.id);
      await app.prisma.tag.delete({ where: { id: request.params.id } });
      return reply.code(204).send();
    },
  );
};

export default tagRoutes;
