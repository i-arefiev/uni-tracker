import { Prisma } from '@prisma/client';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { HttpError, notFound } from '../lib/errors.js';
import { idParams, optionalDate, optionalText } from '../schemas/common.js';

const score = z.number().min(0).max(1000);

const updateProfileBody = z.object({
  gpa: score.nullable().optional(),
  gpaScale: z.number().positive().max(1000).optional(),
  notes: optionalText(5000),
});

const subscores = z
  .record(z.string().trim().min(1).max(40), score)
  .refine((v) => Object.keys(v).length <= 12, 'At most 12 subscores')
  .nullable()
  .optional();

const createTestScoreBody = z.object({
  testType: z.string().trim().min(1).max(40),
  score,
  subscores,
  testDate: optionalDate,
  expiryDate: optionalDate,
  institutionCodeNotes: optionalText(2000),
});
const updateTestScoreBody = createTestScoreBody.partial();

/** Prisma needs DbNull, not null, to clear a nullable JSON column. */
const jsonOrNull = (v: Record<string, number> | null | undefined) =>
  v === null ? Prisma.DbNull : v;

const assertDates = (testDate?: Date | null, expiryDate?: Date | null) => {
  if (testDate && expiryDate && expiryDate < testDate) {
    throw new HttpError(400, 'The expiry date is before the test date', 'INVALID_DATES');
  }
};

const profileRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('onRequest', app.authenticate);
  const tags = ['profile'];

  const getProfile = async (userId: string) => {
    const [profile, testScores] = await Promise.all([
      app.prisma.academicProfile.findUnique({ where: { userId } }),
      app.prisma.testScore.findMany({
        where: { userId },
        orderBy: [{ testType: 'asc' }, { testDate: { sort: 'desc', nulls: 'last' } }],
      }),
    ]);
    return {
      gpa: profile?.gpa ?? null,
      gpaScale: profile?.gpaScale ?? 4,
      notes: profile?.notes ?? null,
      testScores,
    };
  };

  app.get(
    '/',
    { schema: { tags, summary: 'Your academic profile and test scores' } },
    async (request) => getProfile(request.user.id),
  );

  app.put(
    '/',
    { schema: { tags, summary: 'Update your academic profile', body: updateProfileBody } },
    async (request) => {
      const userId = request.user.id;
      const current = await app.prisma.academicProfile.findUnique({ where: { userId } });
      const gpa = request.body.gpa === undefined ? (current?.gpa ?? null) : request.body.gpa;
      const gpaScale = request.body.gpaScale ?? current?.gpaScale ?? 4;
      if (gpa !== null && gpa > gpaScale) {
        throw new HttpError(400, 'Your GPA cannot be above the GPA scale', 'GPA_ABOVE_SCALE');
      }
      await app.prisma.academicProfile.upsert({
        where: { userId },
        create: { userId, gpa, gpaScale, notes: request.body.notes ?? null },
        update: { gpa, gpaScale, notes: request.body.notes },
      });
      return getProfile(userId);
    },
  );

  const requireScore = async (userId: string, id: string) => {
    const found = await app.prisma.testScore.findFirst({ where: { id, userId } });
    if (!found) throw notFound('Test score');
    return found;
  };

  app.post(
    '/test-scores',
    { schema: { tags, summary: 'Add a test score', body: createTestScoreBody } },
    async (request, reply) => {
      const { subscores: subs, ...rest } = request.body;
      assertDates(rest.testDate, rest.expiryDate);
      const created = await app.prisma.testScore.create({
        data: { ...rest, subscores: jsonOrNull(subs), userId: request.user.id },
      });
      return reply.code(201).send(created);
    },
  );

  app.patch(
    '/test-scores/:id',
    {
      schema: { tags, summary: 'Update a test score', params: idParams, body: updateTestScoreBody },
    },
    async (request) => {
      const current = await requireScore(request.user.id, request.params.id);
      const { subscores: subs, ...rest } = request.body;
      assertDates(
        rest.testDate === undefined ? current.testDate : rest.testDate,
        rest.expiryDate === undefined ? current.expiryDate : rest.expiryDate,
      );
      return app.prisma.testScore.update({
        where: { id: current.id },
        data: { ...rest, subscores: jsonOrNull(subs) },
      });
    },
  );

  app.delete(
    '/test-scores/:id',
    { schema: { tags, summary: 'Delete a test score', params: idParams } },
    async (request, reply) => {
      const current = await requireScore(request.user.id, request.params.id);
      await app.prisma.testScore.delete({ where: { id: current.id } });
      return reply.code(204).send();
    },
  );
};

export default profileRoutes;
