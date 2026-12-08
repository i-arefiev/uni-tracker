import type { ApplicationStatus } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { STATUS_LABEL } from '../lib/labels.js';
import { escapeHtml } from './telegram.js';

const STATUS_EMOJI: Record<ApplicationStatus, string> = {
  INTERESTED: '👀',
  PREPARING: '📝',
  APPLIED: '📨',
  INTERVIEW: '🎤',
  OFFER: '🎉',
  WAITLISTED: '⏳',
  REJECTED: '❌',
};

/**
 * Sends a short Telegram message when an application's status changes, if the
 * user enabled `notifyOnStatusChange`. Returns whether a message was sent; never
 * throws for Telegram errors (they are logged).
 */
export async function notifyStatusChange(
  app: FastifyInstance,
  userId: string,
  applicationId: string,
  from: ApplicationStatus,
  to: ApplicationStatus,
): Promise<boolean> {
  const settings = await app.prisma.notificationSettings.findUnique({ where: { userId } });
  if (
    !settings?.telegramEnabled ||
    !settings.notifyOnStatusChange ||
    !settings.telegramBotToken ||
    !settings.telegramChatId
  ) {
    return false;
  }
  const token = app.secrets.decrypt(settings.telegramBotToken);
  if (!token) return false;

  const application = await app.prisma.application.findUniqueOrThrow({
    where: { id: applicationId },
    include: { program: { include: { university: { select: { name: true } } } } },
  });

  const lines = [
    `${STATUS_EMOJI[to]} <b>${STATUS_LABEL[from]} → ${STATUS_LABEL[to]}</b>`,
    '',
    `🏛 <b>${escapeHtml(application.program.university.name)}</b>`,
    `🎓 ${escapeHtml(application.program.name)}`,
  ];
  if (app.config.APP_URL) {
    const url = `${app.config.APP_URL.replace(/\/$/, '')}/applications/${application.id}`;
    lines.push('', `<a href="${escapeHtml(url)}">Open in UniTracker</a>`);
  }

  const result = await app.telegram.sendMessage(token, settings.telegramChatId, lines.join('\n'));
  if (!result.ok) {
    app.log.warn({ userId, code: result.code }, 'Status change Telegram message failed');
  }
  return result.ok;
}
