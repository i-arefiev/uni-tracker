import fastifyMultipart from '@fastify/multipart';
import fastifyRateLimit from '@fastify/rate-limit';
import fastifySwagger from '@fastify/swagger';
import fastifySwaggerUi from '@fastify/swagger-ui';
import { Prisma, type PrismaClient } from '@prisma/client';
import Fastify, { type FastifyError, type FastifyServerOptions } from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { Env } from './config/env.js';
import { HttpError } from './lib/errors.js';
import { createPrismaClient } from './lib/prisma.js';
import authPlugin from './plugins/auth.js';
import schedulerPlugin from './plugins/scheduler.js';
import applicationRoutes from './routes/applications.js';
import authRoutes from './routes/auth.js';
import { commentRoutes, nestedCommentRoutes } from './routes/comments.js';
import { documentRoutes, nestedDocumentRoutes } from './routes/documents.js';
import { nestedProgramRoutes, programRoutes } from './routes/programs.js';
import profileRoutes from './routes/profile.js';
import scholarshipRoutes from './routes/scholarships.js';
import searchRoutes from './routes/search.js';
import settingsRoutes from './routes/settings.js';
import snippetRoutes from './routes/snippets.js';
import tagRoutes from './routes/tags.js';
import universityRoutes from './routes/universities.js';
import { SecretBox } from './services/crypto.js';
import { runReminderCheck } from './services/reminders.js';
import { StorageService } from './services/storage.js';
import { TelegramClient, type TelegramSender } from './services/telegram.js';

export interface BuildAppOptions {
  env: Env;
  prisma?: PrismaClient;
  /** Override the Telegram client (tests use a fake). */
  telegram?: TelegramSender;
  logger?: FastifyServerOptions['logger'];
}

export async function buildApp({ env, prisma, telegram, logger }: BuildAppOptions) {
  const app = Fastify({
    logger: logger ?? {
      level: env.LOG_LEVEL,
      redact: ['req.headers.authorization', 'req.headers.cookie'],
    },
    trustProxy: true,
    bodyLimit: 2 * 1024 * 1024,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  const prismaClient = prisma ?? createPrismaClient(env.DATABASE_URL);
  const storage = new StorageService(env.UPLOAD_DIR);
  await storage.init();

  app.decorate('config', env);
  app.decorate('prisma', prismaClient);
  app.decorate('storage', storage);
  app.decorate('secrets', SecretBox.fromEnv(env));
  app.decorate('telegram', telegram ?? new TelegramClient(env.TELEGRAM_API_URL));
  app.decorate('runReminders', (options = {}) =>
    runReminderCheck(
      {
        prisma: prismaClient,
        telegram: app.telegram,
        secrets: app.secrets,
        log: app.log,
        notifyHour: env.NOTIFY_HOUR,
        appUrl: env.APP_URL,
      },
      options,
    ),
  );
  if (!prisma) app.addHook('onClose', async () => prismaClient.$disconnect());

  // ── Error handling ─────────────────────────────────────────────────────────
  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (hasZodFastifySchemaValidationErrors(error)) {
      return reply.code(400).send({
        statusCode: 400,
        error: 'Bad Request',
        code: 'VALIDATION_ERROR',
        message: error.validation[0]?.message
          ? `Invalid ${error.validationContext ?? 'request'}: ${error.validation[0].message}`
          : 'Request validation failed',
        details: error.validation.map((v) => ({
          location: error.validationContext,
          path: v.instancePath.replace(/^\//, '').replaceAll('/', '.'),
          message: v.message,
        })),
      });
    }
    if (error instanceof HttpError) {
      return reply.code(error.statusCode).send({
        statusCode: error.statusCode,
        error: httpReason(error.statusCode),
        code: error.code,
        message: error.message,
      });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      return reply.code(404).send({ statusCode: 404, error: 'Not Found', message: 'Not found' });
    }
    const status = error.statusCode ?? 500;
    if (status >= 500) {
      request.log.error({ err: error }, 'Unhandled error');
      return reply
        .code(500)
        .send({ statusCode: 500, error: 'Internal Server Error', message: 'Something went wrong' });
    }
    return reply.code(status).send({
      statusCode: status,
      error: httpReason(status),
      code: error.code,
      message: error.message,
    });
  });

  // ── Plugins ────────────────────────────────────────────────────────────────
  await app.register(fastifyRateLimit, { global: false });

  await app.register(fastifyMultipart, {
    limits: {
      fileSize: Math.floor(env.MAX_FILE_SIZE_MB * 1024 * 1024),
      files: env.MAX_FILES_PER_REQUEST,
      fields: 20,
      fieldSize: 100 * 1024,
      parts: env.MAX_FILES_PER_REQUEST + 20,
    },
  });

  await app.register(fastifySwagger, {
    openapi: {
      info: {
        title: 'UniTracker API',
        description:
          'Self-hosted university application tracker. Authenticate via `POST /api/auth/login`; the response sets an httpOnly cookie and also returns a JWT usable as a Bearer token.',
        version: '1.0.0',
      },
      components: {
        securitySchemes: {
          bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
          cookieAuth: { type: 'apiKey', in: 'cookie', name: 'unitracker_token' },
        },
      },
      security: [{ bearerAuth: [] }, { cookieAuth: [] }],
      tags: [
        { name: 'auth' },
        { name: 'universities' },
        { name: 'programs' },
        { name: 'applications' },
        { name: 'comments' },
        { name: 'documents' },
        { name: 'tags' },
        { name: 'search' },
        { name: 'profile' },
        { name: 'scholarships' },
        { name: 'snippets' },
        { name: 'settings' },
        { name: 'system' },
      ],
    },
    transform: jsonSchemaTransform,
  });
  await app.register(fastifySwaggerUi, { routePrefix: '/api/docs' });

  await app.register(authPlugin);

  // ── Routes ─────────────────────────────────────────────────────────────────
  await app.register(
    async (api) => {
      api.get(
        '/health',
        { schema: { tags: ['system'], summary: 'Liveness and database check' } },
        async (_request, reply) => {
          try {
            await prismaClient.$queryRaw`SELECT 1`;
            return { status: 'ok' };
          } catch {
            return reply.code(503).send({ status: 'error', database: 'unreachable' });
          }
        },
      );
      await api.register(authRoutes, { prefix: '/auth' });
      await api.register(universityRoutes, { prefix: '/universities' });
      await api.register(nestedProgramRoutes, { prefix: '/universities/:universityId/programs' });
      await api.register(programRoutes, { prefix: '/programs' });
      await api.register(applicationRoutes, { prefix: '/applications' });
      await api.register(nestedCommentRoutes, { prefix: '/applications/:applicationId/comments' });
      await api.register(nestedDocumentRoutes, {
        prefix: '/applications/:applicationId/documents',
      });
      await api.register(commentRoutes, { prefix: '/comments' });
      await api.register(documentRoutes, { prefix: '/documents' });
      await api.register(settingsRoutes, { prefix: '/settings' });
      await api.register(tagRoutes, { prefix: '/tags' });
      await api.register(searchRoutes, { prefix: '/search' });
      await api.register(profileRoutes, { prefix: '/profile' });
      await api.register(scholarshipRoutes, { prefix: '/scholarships' });
      await api.register(snippetRoutes, { prefix: '/snippets' });
    },
    { prefix: '/api' },
  );

  await app.register(schedulerPlugin);

  return app;
}

export type App = Awaited<ReturnType<typeof buildApp>>;

function httpReason(status: number): string {
  const reasons: Record<number, string> = {
    400: 'Bad Request',
    401: 'Unauthorized',
    403: 'Forbidden',
    404: 'Not Found',
    406: 'Not Acceptable',
    409: 'Conflict',
    413: 'Payload Too Large',
    415: 'Unsupported Media Type',
    429: 'Too Many Requests',
  };
  return reasons[status] ?? 'Error';
}
