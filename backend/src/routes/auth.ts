import bcrypt from 'bcryptjs';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { HttpError } from '../lib/errors.js';
import { publicUser } from '../lib/serializers.js';
import { AUTH_COOKIE, authCookieOptions } from '../plugins/auth.js';
import { loginBody, registerBody } from '../schemas/auth.js';

const BCRYPT_ROUNDS = 12;
// Used to keep login timing similar whether or not the email exists.
const DUMMY_HASH = bcrypt.hashSync('unitracker-timing-equaliser', BCRYPT_ROUNDS);

const authRoutes: FastifyPluginAsyncZod = async (app) => {
  const rateLimit = {
    max: app.config.AUTH_RATE_LIMIT,
    timeWindow: '1 minute',
  };

  app.post(
    '/register',
    {
      config: { rateLimit },
      schema: { tags: ['auth'], summary: 'Create an account and log in', body: registerBody },
    },
    async (request, reply) => {
      if (!app.config.ALLOW_REGISTRATION) {
        throw new HttpError(
          403,
          'Registration is disabled on this server',
          'REGISTRATION_DISABLED',
        );
      }
      const { email, password, name } = request.body;
      const existing = await app.prisma.user.findUnique({ where: { email } });
      if (existing)
        throw new HttpError(409, 'An account with this email already exists', 'EMAIL_TAKEN');

      const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
      const user = await app.prisma.user.create({ data: { email, name, passwordHash } });

      const token = await reply.jwtSign({ sub: user.id });
      reply.setCookie(AUTH_COOKIE, token, authCookieOptions(app.config));
      return reply.code(201).send({ user: publicUser(user), token });
    },
  );

  app.post(
    '/login',
    {
      config: { rateLimit },
      schema: { tags: ['auth'], summary: 'Log in with email and password', body: loginBody },
    },
    async (request, reply) => {
      const { email, password } = request.body;
      const user = await app.prisma.user.findUnique({ where: { email } });
      const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
      if (!user || !valid) {
        throw new HttpError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
      }
      const token = await reply.jwtSign({ sub: user.id });
      reply.setCookie(AUTH_COOKIE, token, authCookieOptions(app.config));
      return { user: publicUser(user), token };
    },
  );

  app.post(
    '/logout',
    { schema: { tags: ['auth'], summary: 'Clear the session cookie' } },
    async (_request, reply) => {
      reply.clearCookie(AUTH_COOKIE, { path: '/' });
      return reply.code(204).send();
    },
  );

  app.get(
    '/me',
    {
      onRequest: [app.authenticate],
      schema: {
        tags: ['auth'],
        summary: 'Current user',
        security: [{ bearerAuth: [] }, { cookieAuth: [] }],
      },
    },
    async (request) => {
      const user = await app.prisma.user.findUniqueOrThrow({ where: { id: request.user.id } });
      return { user: publicUser(user) };
    },
  );

  app.get(
    '/config',
    { schema: { tags: ['auth'], summary: 'Public server settings for the UI' } },
    async () => ({
      allowRegistration: app.config.ALLOW_REGISTRATION,
      maxFileSizeMb: app.config.MAX_FILE_SIZE_MB,
      maxFilesPerRequest: app.config.MAX_FILES_PER_REQUEST,
    }),
  );
};

export default authRoutes;
