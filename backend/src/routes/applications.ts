import type { Prisma } from '@prisma/client';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { requireApplication, requireProgram } from '../lib/access.js';
import { defaultRelocationChecklist, normalizeChecklist } from '../lib/checklist.js';
import { HttpError } from '../lib/errors.js';
import { STATUS_LABEL } from '../lib/labels.js';
import { deleteWithFiles } from '../services/cleanup.js';
import { evaluateEligibility, loadEligibilityContext } from '../services/eligibility.js';
import { notifyStatusChange } from '../services/status-notify.js';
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
  tags: { select: { id: true, name: true, color: true }, orderBy: { name: 'asc' } },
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
      const {
        status,
        country,
        q,
        universityId,
        includeArchived,
        sort,
        tags: tagIds,
      } = request.query;
      const universityWhere: Prisma.UniversityWhereInput = {};
      if (!includeArchived) universityWhere.isArchived = false;
      if (country) universityWhere.country = { equals: country, mode: 'insensitive' };
      if (universityId) universityWhere.id = universityId;

      const where: Prisma.ApplicationWhereInput = {
        userId: request.user.id,
        program: { university: universityWhere },
      };
      if (status) where.status = { in: status };
      if (tagIds) where.tags = { some: { id: { in: tagIds }, userId: request.user.id } };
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
      const ctx = await loadEligibilityContext(app.prisma, request.user.id);
      const application = await app.prisma.application.findUniqueOrThrow({
        where: { id: request.params.id },
        include: {
          program: { include: { university: true } },
          tags: { select: { id: true, name: true, color: true }, orderBy: { name: 'asc' } },
          _count: { select: { comments: true, documents: true } },
        },
      });
      return {
        ...application,
        // Offers from before the checklist existed get the defaults until first edited.
        relocationChecklist:
          application.relocationChecklist ??
          (application.status === 'OFFER' ? defaultRelocationChecklist() : null),
        eligibility: evaluateEligibility(application.program, ctx),
      };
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
      const userId = request.user.id;
      const current = await requireApplication(app.prisma, userId, request.params.id);
      const { tagIds, relocationChecklist, ...data } = request.body;
      // Record the submission date automatically the first time the status becomes APPLIED.
      if (data.status === 'APPLIED' && data.appliedAt === undefined && !current.appliedAt) {
        data.appliedAt = new Date();
      }

      if (tagIds) {
        const owned = await app.prisma.tag.count({ where: { id: { in: tagIds }, userId } });
        if (owned !== new Set(tagIds).size) throw new HttpError(400, 'Unknown tag', 'UNKNOWN_TAG');
      }

      const statusChanged = data.status !== undefined && data.status !== current.status;
      // The first offer starts the relocation checklist; later edits replace it wholesale.
      const checklist =
        normalizeChecklist(relocationChecklist) ??
        (data.status === 'OFFER' && current.relocationChecklist === null
          ? defaultRelocationChecklist()
          : undefined);
      const updated = await app.prisma.$transaction(async (tx) => {
        const application = await tx.application.update({
          where: { id: current.id },
          data: {
            ...data,
            ...(checklist ? { relocationChecklist: checklist } : {}),
            ...(tagIds ? { tags: { set: tagIds.map((id) => ({ id })) } } : {}),
          },
          include: {
            tags: { select: { id: true, name: true, color: true }, orderBy: { name: 'asc' } },
          },
        });
        if (statusChanged) {
          await tx.comment.create({
            data: {
              applicationId: current.id,
              isSystem: true,
              content: `Status changed from **${STATUS_LABEL[current.status]}** to **${STATUS_LABEL[data.status!]}**`,
            },
          });
        }
        return application;
      });

      if (statusChanged) {
        // Fire and forget: Telegram latency or errors must not slow down or fail the update.
        void notifyStatusChange(app, userId, current.id, current.status, data.status!).catch(
          (err) => request.log.warn({ err }, 'Status change notification failed'),
        );
      }
      return updated;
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
      await deleteWithFiles(
        app.prisma,
        app.storage,
        request.log,
        { applicationId: id },
        async (tx) => {
          await tx.notificationLog.deleteMany({
            where: { entityType: 'APPLICATION', entityId: id },
          });
          await tx.application.delete({ where: { id } });
        },
      );
      return reply.code(204).send();
    },
  );
};

export default applicationRoutes;
