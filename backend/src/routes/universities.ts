import type { Prisma } from '@prisma/client';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { requireUniversity } from '../lib/access.js';
import { deleteWithFiles } from '../services/cleanup.js';
import { loadEligibilityContext, withEligibility } from '../services/eligibility.js';
import { idParams } from '../schemas/common.js';
import {
  createUniversityBody,
  listUniversitiesQuery,
  updateUniversityBody,
} from '../schemas/university.js';

const universityRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('onRequest', app.authenticate);
  const tags = ['universities'];

  app.get(
    '/',
    { schema: { tags, summary: 'List universities', querystring: listUniversitiesQuery } },
    async (request) => {
      const { archived, q } = request.query;
      const where: Prisma.UniversityWhereInput = { userId: request.user.id };
      if (archived !== 'all') where.isArchived = archived === 'true';
      if (q) {
        where.OR = [
          { name: { contains: q, mode: 'insensitive' } },
          { country: { contains: q, mode: 'insensitive' } },
          { city: { contains: q, mode: 'insensitive' } },
        ];
      }
      const universities = await app.prisma.university.findMany({
        where,
        orderBy: [{ isArchived: 'asc' }, { priority: 'desc' }, { name: 'asc' }],
        include: {
          programs: {
            select: {
              id: true,
              deadline: true,
              _count: { select: { applications: true } },
            },
          },
        },
      });

      const now = Date.now();
      return universities.map(({ programs, ...u }) => {
        const upcoming = programs
          .map((p) => p.deadline)
          .filter((d): d is Date => !!d && d.getTime() >= now)
          .sort((a, b) => a.getTime() - b.getTime());
        return {
          ...u,
          programCount: programs.length,
          applicationCount: programs.reduce((sum, p) => sum + p._count.applications, 0),
          nextDeadline: upcoming[0] ?? null,
        };
      });
    },
  );

  app.post(
    '/',
    { schema: { tags, summary: 'Create a university', body: createUniversityBody } },
    async (request, reply) => {
      const university = await app.prisma.university.create({
        data: { ...request.body, userId: request.user.id },
      });
      return reply.code(201).send(university);
    },
  );

  app.get(
    '/:id',
    {
      schema: {
        tags,
        summary: 'University with its programs and applications',
        params: idParams,
      },
    },
    async (request) => {
      await requireUniversity(app.prisma, request.user.id, request.params.id);
      const ctx = await loadEligibilityContext(app.prisma, request.user.id);
      const university = await app.prisma.university.findUniqueOrThrow({
        where: { id: request.params.id },
        include: {
          programs: {
            orderBy: [{ deadline: { sort: 'asc', nulls: 'last' } }, { name: 'asc' }],
            include: {
              applications: {
                where: { userId: request.user.id },
                orderBy: { createdAt: 'asc' },
                include: { _count: { select: { comments: true, documents: true } } },
              },
            },
          },
        },
      });
      return {
        ...university,
        programs: university.programs.map((p) => withEligibility(p, ctx)),
      };
    },
  );

  app.patch(
    '/:id',
    {
      schema: {
        tags,
        summary: 'Update a university',
        params: idParams,
        body: updateUniversityBody,
      },
    },
    async (request) => {
      await requireUniversity(app.prisma, request.user.id, request.params.id);
      return app.prisma.university.update({
        where: { id: request.params.id },
        data: request.body,
      });
    },
  );

  app.post(
    '/:id/archive',
    { schema: { tags, summary: 'Archive a university', params: idParams } },
    async (request) => {
      await requireUniversity(app.prisma, request.user.id, request.params.id);
      return app.prisma.university.update({
        where: { id: request.params.id },
        data: { isArchived: true },
      });
    },
  );

  app.post(
    '/:id/unarchive',
    { schema: { tags, summary: 'Restore an archived university', params: idParams } },
    async (request) => {
      await requireUniversity(app.prisma, request.user.id, request.params.id);
      return app.prisma.university.update({
        where: { id: request.params.id },
        data: { isArchived: false },
      });
    },
  );

  app.delete(
    '/:id',
    {
      schema: {
        tags,
        summary: 'Delete a university with all programs, applications and files',
        params: idParams,
      },
    },
    async (request, reply) => {
      const { id } = request.params;
      await requireUniversity(app.prisma, request.user.id, id);
      await deleteWithFiles(
        app.prisma,
        app.storage,
        request.log,
        { application: { program: { universityId: id } } },
        (tx) => tx.university.delete({ where: { id } }),
      );
      return reply.code(204).send();
    },
  );
};

export default universityRoutes;
