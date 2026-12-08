import { randomUUID } from 'node:crypto';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { z } from 'zod';
import { requireProgram, requireUniversity } from '../lib/access.js';
import { deleteWithFiles } from '../services/cleanup.js';
import { loadEligibilityContext, withEligibility } from '../services/eligibility.js';
import { idParams } from '../schemas/common.js';
import {
  type checklistItem,
  createProgramBody,
  universityIdParams,
  updateProgramBody,
} from '../schemas/program.js';

type ChecklistInput = z.infer<typeof checklistItem>[];

/** Gives every checklist item a stable id. */
const normalizeChecklist = (items: ChecklistInput | undefined) =>
  items?.map((item) => ({
    id: item.id ?? randomUUID(),
    title: item.title,
    completed: item.completed,
  }));

/** Programs nested under a university: /api/universities/:universityId/programs */
export const nestedProgramRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('onRequest', app.authenticate);
  const tags = ['programs'];

  app.get(
    '/',
    { schema: { tags, summary: 'List programs of a university', params: universityIdParams } },
    async (request) => {
      await requireUniversity(app.prisma, request.user.id, request.params.universityId);
      const [programs, ctx] = await Promise.all([
        app.prisma.program.findMany({
          where: { universityId: request.params.universityId },
          orderBy: [{ deadline: { sort: 'asc', nulls: 'last' } }, { name: 'asc' }],
        }),
        loadEligibilityContext(app.prisma, request.user.id),
      ]);
      return programs.map((p) => withEligibility(p, ctx));
    },
  );

  app.post(
    '/',
    {
      schema: {
        tags,
        summary: 'Add a program to a university',
        params: universityIdParams,
        body: createProgramBody,
      },
    },
    async (request, reply) => {
      await requireUniversity(app.prisma, request.user.id, request.params.universityId);
      const { requiredDocs, ...rest } = request.body;
      const program = await app.prisma.program.create({
        data: {
          ...rest,
          requiredDocs: normalizeChecklist(requiredDocs) ?? [],
          universityId: request.params.universityId,
        },
      });
      return reply.code(201).send(program);
    },
  );
};

/** Program resources addressed directly: /api/programs/:id */
export const programRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('onRequest', app.authenticate);
  const tags = ['programs'];

  app.get(
    '/:id',
    { schema: { tags, summary: 'Get a program', params: idParams } },
    async (request) => {
      await requireProgram(app.prisma, request.user.id, request.params.id);
      const [program, ctx] = await Promise.all([
        app.prisma.program.findUniqueOrThrow({
          where: { id: request.params.id },
          include: {
            university: true,
            applications: { orderBy: { createdAt: 'asc' } },
          },
        }),
        loadEligibilityContext(app.prisma, request.user.id),
      ]);
      return withEligibility(program, ctx);
    },
  );

  app.patch(
    '/:id',
    { schema: { tags, summary: 'Update a program', params: idParams, body: updateProgramBody } },
    async (request) => {
      const current = await requireProgram(app.prisma, request.user.id, request.params.id);
      const { requiredDocs, ...rest } = request.body;
      const deadlineChanged =
        rest.deadline !== undefined &&
        (rest.deadline?.getTime() ?? null) !== (current.deadline?.getTime() ?? null);

      return app.prisma.$transaction(async (tx) => {
        if (deadlineChanged) {
          // Reminders follow the new deadline: forget the ones sent for the old date.
          const applications = await tx.application.findMany({
            where: { programId: current.id },
            select: { id: true },
          });
          await tx.notificationLog.deleteMany({
            where: { entityType: 'APPLICATION', entityId: { in: applications.map((a) => a.id) } },
          });
        }
        return tx.program.update({
          where: { id: request.params.id },
          data: { ...rest, requiredDocs: normalizeChecklist(requiredDocs) },
        });
      });
    },
  );

  app.delete(
    '/:id',
    {
      schema: {
        tags,
        summary: 'Delete a program with its applications and files',
        params: idParams,
      },
    },
    async (request, reply) => {
      const { id } = request.params;
      await requireProgram(app.prisma, request.user.id, id);
      await deleteWithFiles(
        app.prisma,
        app.storage,
        request.log,
        { application: { programId: id } },
        (tx) => tx.program.delete({ where: { id } }),
      );
      return reply.code(204).send();
    },
  );
};
