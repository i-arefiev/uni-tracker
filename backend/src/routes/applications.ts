import type { Prisma } from '@prisma/client';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { requireApplication, requireProgram } from '../lib/access.js';
import { deleteWithFiles } from '../services/cleanup.js';
import {
  createApplicationBody,
  listApplicationsQuery,
  updateApplicationBody,
} from '../schemas/application.js';
import { idParams } from '../schemas/common.js';

const STATUS_ORDER = [
  'INTERESTED',
  'PREPARING',
  'APPLIED',
  'INTERVIEW',
  'OFFER',
  'WAITLISTED',
  'REJECTED',
] as const;

const listInclude = {
  program: {
    select: {
      id: true,
      name: true,
      degree: true,
      deadline: true,
      openDate: true,
      requiredDocs: true,
      university: {
        select: {
          id: true,
          name: true,
          country: true,
          city: true,
          priority: true,
          isArchived: true,
        },
      },
    },
  },
  _count: { select: { comments: true, documents: true } },
} satisfies Prisma.ApplicationInclude;

type ListedApplication = Prisma.ApplicationGetPayload<{ include: typeof listInclude }>;

function checklistProgress(requiredDocs: Prisma.JsonValue) {
  const items = Array.isArray(requiredDocs) ? requiredDocs : [];
  const completed = items.filter(
    (i) => typeof i === 'object' && i !== null && !Array.isArray(i) && i.completed === true,
  ).length;
  return { total: items.length, completed };
}

/**
 * "Nearest upcoming deadline first": future deadlines ascending, then applications
 * without a deadline, then past deadlines (most recent first).
 */
function compareByDeadline(a: ListedApplication, b: ListedApplication, now: number): number {
  const bucket = (d: Date | null) => (d === null ? 1 : d.getTime() >= now ? 0 : 2);
  const da = a.program.deadline;
  const db = b.program.deadline;
  const ba = bucket(da);
  const bb = bucket(db);
  if (ba !== bb) return ba - bb;
  if (ba === 0) return da!.getTime() - db!.getTime();
  if (ba === 2) return db!.getTime() - da!.getTime();
  return b.updatedAt.getTime() - a.updatedAt.getTime();
}

const applicationRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('onRequest', app.authenticate);
  const tags = ['applications'];

  app.get(
    '/',
    {
      schema: {
        tags,
        summary: 'List applications (dashboard)',
        description:
          'Filter by status (comma-separated), country and free-text query. Sorted by the nearest upcoming deadline by default.',
        querystring: listApplicationsQuery,
      },
    },
    async (request) => {
      const { status, country, q, universityId, includeArchived, sort } = request.query;
      const universityWhere: Prisma.UniversityWhereInput = {};
      if (!includeArchived) universityWhere.isArchived = false;
      if (country) universityWhere.country = { equals: country, mode: 'insensitive' };
      if (universityId) universityWhere.id = universityId;

      const where: Prisma.ApplicationWhereInput = {
        userId: request.user.id,
        program: { university: universityWhere },
      };
      if (status) where.status = { in: status };
      if (q) {
        where.OR = [
          { program: { name: { contains: q, mode: 'insensitive' } } },
          { program: { university: { name: { contains: q, mode: 'insensitive' } } } },
          { program: { university: { city: { contains: q, mode: 'insensitive' } } } },
          { program: { university: { country: { contains: q, mode: 'insensitive' } } } },
          { applicationNumber: { contains: q, mode: 'insensitive' } },
        ];
      }

      const applications = await app.prisma.application.findMany({ where, include: listInclude });

      const startOfToday = new Date();
      startOfToday.setUTCHours(0, 0, 0, 0);
      const now = startOfToday.getTime();

      applications.sort((a, b) => {
        switch (sort) {
          case 'updated':
            return b.updatedAt.getTime() - a.updatedAt.getTime();
          case 'created':
            return b.createdAt.getTime() - a.createdAt.getTime();
          case 'university':
            return (
              a.program.university.name.localeCompare(b.program.university.name) ||
              a.program.name.localeCompare(b.program.name)
            );
          case 'status':
            return (
              STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) ||
              compareByDeadline(a, b, now)
            );
          default:
            return compareByDeadline(a, b, now);
        }
      });

      return applications.map(({ program, ...rest }) => {
        const { requiredDocs, ...programRest } = program;
        return { ...rest, program: programRest, checklist: checklistProgress(requiredDocs) };
      });
    },
  );

  app.post(
    '/',
    {
      schema: { tags, summary: 'Create an application for a program', body: createApplicationBody },
    },
    async (request, reply) => {
      await requireProgram(app.prisma, request.user.id, request.body.programId);
      const application = await app.prisma.application.create({
        data: { ...request.body, userId: request.user.id },
      });
      return reply.code(201).send(application);
    },
  );

  app.get(
    '/:id',
    { schema: { tags, summary: 'Get an application', params: idParams } },
    async (request) => {
      await requireApplication(app.prisma, request.user.id, request.params.id);
      return app.prisma.application.findUniqueOrThrow({
        where: { id: request.params.id },
        include: {
          program: { include: { university: true } },
          _count: { select: { comments: true, documents: true } },
        },
      });
    },
  );

  app.patch(
    '/:id',
    {
      schema: {
        tags,
        summary: 'Update an application (status, details)',
        params: idParams,
        body: updateApplicationBody,
      },
    },
    async (request) => {
      const current = await requireApplication(app.prisma, request.user.id, request.params.id);
      const data = { ...request.body };
      // Record the submission date automatically the first time the status becomes APPLIED.
      if (data.status === 'APPLIED' && data.appliedAt === undefined && !current.appliedAt) {
        data.appliedAt = new Date();
      }
      return app.prisma.application.update({ where: { id: request.params.id }, data });
    },
  );

  app.delete(
    '/:id',
    {
      schema: {
        tags,
        summary: 'Delete an application with its comments and files',
        params: idParams,
      },
    },
    async (request, reply) => {
      const { id } = request.params;
      await requireApplication(app.prisma, request.user.id, id);
      await deleteWithFiles(app.prisma, app.storage, request.log, { applicationId: id }, (tx) =>
        tx.application.delete({ where: { id } }),
      );
      return reply.code(204).send();
    },
  );
};

export default applicationRoutes;
