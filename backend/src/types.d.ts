import type { PrismaClient } from '@prisma/client';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Env } from './config/env.js';
import type { SecretBox } from './services/crypto.js';
import type { ReminderRunOptions, ReminderRunSummary } from './services/reminders.js';
import type { StorageService } from './services/storage.js';
import type { TelegramSender } from './services/telegram.js';

declare module 'fastify' {
  interface FastifyInstance {
    config: Env;
    prisma: PrismaClient;
    storage: StorageService;
    secrets: SecretBox;
    telegram: TelegramSender;
    runReminders: (options?: ReminderRunOptions) => Promise<ReminderRunSummary>;
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { sub: string };
    user: { id: string };
  }
}
