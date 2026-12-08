import type { Prisma } from '@prisma/client';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { HttpError, notFound } from '../lib/errors.js';
import { idParams, optionalDate, optionalText, optionalUrl } from '../schemas/common.js';

export const scholarshipStatusEnum = z.enum([
  'RESEARCHING',
  'PREPARING',
  'APPLIED',
  'AWARDED',
  'REJECTED',
]);

const createScholarshipBody = z.object({
  name: z.string().trim().min(1).max(200),
  provider: optionalText(200),
  amount: optionalText(200),
  deadline: optionalDate,
  status: scholarshipStatusEnum.optional(),
  url: optionalUrl,
  notes: optionalText(20_000),
  applicationId: z.uuid().nullable().optional(),
});
const updateScholarshipBody = createScholarshipBody.partial();

const listQuery = z.object({
  status: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(',').filter(Boolean) : undefined))
    .pipe(z.array(scholarshipStatusEnum).optional()),
  applicationId: z.uuid().optional(),
});

/** Enough of the linked application to label it. */
const include = {
  application: {
    select: {
      id: true,
      status: true,
      program: { select: { name: true, university: { select: { name: true } } } },
    },
  },
} satisfies Prisma.ScholarshipInclude;

const scholarshipRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('onRequest', app.authenticate);
  const tags = ['scholarships'];

  const requireScholarship = async (userId: string, id: string) => {
    const found = await app.prisma.scholarship.findFirst({ where: { id, userId } });
    if (!found) throw notFound('Scholarship');
    return found;
  };

  const assertOwnApplication = async (userId: string, applicationId: string | null | undefined) => {
    if (!applicationId) return;
    const owned = await app.prisma.application.count({ where: { id: applicationId, userId } });
    if (!owned) throw new HttpError(400, 'Unknown application', 'UNKNOWN_APPLICATION');
  };

  app.get(
    '/',
    {
      schema: {
        tags,
        summary: 'List scholarships, nearest deadline first',
        querystring: listQuery,
      },
    },
    async (request) => {
      const { status, applicationId } = request.query;
      return app.prisma.scholarship.findMany({
        where: {
          userId: request.user.id,
          ...(status ? { status: { in: status } } : {}),
          ...(applicationId ? { applicationId } : {}),
        },
        orderBy: [{ deadline: { sort: 'asc', nulls: 'last' } }, { name: 'asc' }],
        include,
      });
    },
  );

  app.post(
    '/',
    { schema: { tags, summary: 'Add a scholarship', body: createScholarshipBody } },
    async (request, reply) => {
      await assertOwnApplication(request.user.id, request.body.applicationId);
      const created = await app.prisma.scholarship.create({
        data: { ...request.body, userId: request.user.id },
        include,
      });
      return reply.code(201).send(created);
    },
  );

  app.get(
    '/:id',
    { schema: { tags, summary: 'Get a scholarship', params: idParams } },
    async (request) => {
      await requireScholarship(request.user.id, request.params.id);
      return app.prisma.scholarship.findUniqueOrThrow({
        where: { id: request.params.id },
        include,
      });
    },
  );

  app.patch(
    '/:id',
    {
      schema: {
        tags,
        summary: 'Update a scholarship',
        params: idParams,
        body: updateScholarshipBody,
      },
    },
    async (request) => {
      const current = await requireScholarship(request.user.id, request.params.id);
      await assertOwnApplication(request.user.id, request.body.applicationId);
      const { deadline } = request.body;
      const deadlineChanged =
        deadline !== undefined &&
        (deadline?.getTime() ?? null) !== (current.deadline?.getTime() ?? null);

      return app.prisma.$transaction(async (tx) => {
        if (deadlineChanged) {
          // Reminders follow the new deadline: forget the ones sent for the old date.
          await tx.notificationLog.deleteMany({
            where: { entityType: 'SCHOLARSHIP', entityId: current.id },
          });
        }
        return tx.scholarship.update({ where: { id: current.id }, data: request.body, include });
      });
    },
  );

  app.delete(
    '/:id',
    { schema: { tags, summary: 'Delete a scholarship', params: idParams } },
    async (request, reply) => {
      const current = await requireScholarship(request.user.id, request.params.id);
      await app.prisma.$transaction([
        app.prisma.notificationLog.deleteMany({
          where: { entityType: 'SCHOLARSHIP', entityId: current.id },
        }),
        app.prisma.scholarship.delete({ where: { id: current.id } }),
      ]);
      return reply.code(204).send();
    },
  );
};

export default scholarshipRoutes;
