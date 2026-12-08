import fastifyCookie from '@fastify/cookie';
import fastifyJwt from '@fastify/jwt';
import type { FastifyReply, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import { durationToSeconds } from '../config/env.js';

export const AUTH_COOKIE = 'unitracker_token';

/**
 * JWT authentication. Tokens are accepted from the httpOnly `unitracker_token`
 * cookie (used by the web UI) or from an `Authorization: Bearer <token>` header
 * (handy for scripts and the Swagger UI).
 */
export default fp(
  async (app) => {
    await app.register(fastifyCookie);
    await app.register(fastifyJwt, {
      secret: app.config.JWT_SECRET,
      sign: { expiresIn: app.config.JWT_EXPIRES_IN },
      cookie: { cookieName: AUTH_COOKIE, signed: false },
      formatUser: (payload) => ({ id: payload.sub }),
    });

    app.decorate('authenticate', async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        await request.jwtVerify();
      } catch {
        return reply.code(401).send({
          statusCode: 401,
          error: 'Unauthorized',
          message: 'Authentication required',
        });
      }
      // Reject tokens of users that no longer exist.
      const exists = await app.prisma.user.findUnique({
        where: { id: request.user.id },
        select: { id: true },
      });
      if (!exists) {
        reply.clearCookie(AUTH_COOKIE, { path: '/' });
        return reply.code(401).send({
          statusCode: 401,
          error: 'Unauthorized',
          message: 'Authentication required',
        });
      }
    });
  },
  { name: 'auth' },
);

export function authCookieOptions(config: { COOKIE_SECURE: boolean; JWT_EXPIRES_IN: string }) {
  return {
    path: '/',
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: config.COOKIE_SECURE,
    maxAge: durationToSeconds(config.JWT_EXPIRES_IN),
  };
}
