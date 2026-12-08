import { Prisma, type PrismaClient } from '@prisma/client';
import type { FastifyBaseLogger } from 'fastify';
import { SCHOLARSHIP_STATUS_LABEL, STATUS_LABEL } from '../lib/labels.js';
import type { SecretBox } from './crypto.js';
import { escapeHtml, PERMANENT_TELEGRAM_ERRORS, type TelegramSender } from './telegram.js';

const DAY_MS = 86_400_000;
const INACTIVE_STATUSES = ['OFFER', 'REJECTED'] as const;
const INACTIVE_SCHOLARSHIP_STATUSES = ['AWARDED', 'REJECTED'] as const;
const DEGREE_LABEL = {
  BACHELOR: 'Bachelor',
  MASTER: 'Master',
  PHD: 'PhD',
  OTHER: 'Other',
} as const;

export interface ReminderDeps {
  prisma: PrismaClient;
  telegram: TelegramSender;
  secrets: SecretBox;
  log: FastifyBaseLogger;
  /** Local hour (in each user's timezone) from which reminders may be sent. */
  notifyHour: number;
  appUrl?: string;
}

export interface ReminderRunOptions {
  now?: Date;
  /** Restrict the run to these users (used by tests). */
  userIds?: string[];
}

export interface ReminderRunSummary {
  usersChecked: number;
  sent: number;
  failed: number;
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** The user's local calendar date (as a UTC-midnight timestamp) and hour. */
export function localDayAndHour(now: Date, timeZone: string): { dayUtc: number; hour: number } {
  const tz = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return {
    dayUtc: Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)),
    hour: Number(parts.hour),
  };
}

/** Deadlines are calendar dates stored at UTC midnight; ignore any time component. */
const deadlineDayUtc = (deadline: Date) =>
  Date.UTC(deadline.getUTCFullYear(), deadline.getUTCMonth(), deadline.getUTCDate());

/**
 * The reminder interval a deadline currently falls into: the smallest configured
 * N with daysLeft <= N. Sending (at most) one reminder per interval means a missed
 * run is caught up later, and a deadline added late yields one message, not a burst.
 */
export function dueInterval(daysLeft: number, reminderDays: number[]): number | null {
  if (daysLeft < 0) return null;
  const candidates = reminderDays.filter((n) => n >= daysLeft);
  return candidates.length ? Math.min(...candidates) : null;
}

function formatDeadline(day: number): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(day));
}

function headline(daysLeft: number, what = 'Deadline'): string {
  if (daysLeft === 0) return `🚨 <b>${what} is today</b>`;
  if (daysLeft === 1) return `⏰ <b>${what} is tomorrow</b>`;
  return `⏰ <b>${what} in ${daysLeft} days</b>`;
}

export function buildReminderMessage(input: {
  daysLeft: number;
  deadlineDay: number;
  university: string;
  program: string;
  degree: keyof typeof DEGREE_LABEL;
  status: keyof typeof STATUS_LABEL;
  applicationUrl?: string;
}): string {
  const lines = [
    headline(input.daysLeft),
    '',
    `🏛 <b>${escapeHtml(input.university)}</b>`,
    `🎓 ${escapeHtml(input.program)} (${DEGREE_LABEL[input.degree]})`,
    `📅 ${formatDeadline(input.deadlineDay)}`,
    `📌 Status: ${STATUS_LABEL[input.status]}`,
  ];
  if (input.applicationUrl)
    lines.push('', `<a href="${escapeHtml(input.applicationUrl)}">Open in UniTracker</a>`);
  return lines.join('\n');
}

export function buildScholarshipReminderMessage(input: {
  daysLeft: number;
  deadlineDay: number;
  name: string;
  provider: string | null;
  amount: string | null;
  status: keyof typeof SCHOLARSHIP_STATUS_LABEL;
  /** "University · Program" of the linked application, if any. */
  forApplication?: string;
  url?: string;
}): string {
  const lines = [
    headline(input.daysLeft, 'Scholarship deadline'),
    '',
    `🏅 <b>${escapeHtml(input.name)}</b>`,
  ];
  if (input.provider) lines.push(`🏢 ${escapeHtml(input.provider)}`);
  if (input.amount) lines.push(`💶 ${escapeHtml(input.amount)}`);
  if (input.forApplication) lines.push(`🏛 For ${escapeHtml(input.forApplication)}`);
  lines.push(
    `📅 ${formatDeadline(input.deadlineDay)}`,
    `📌 Status: ${SCHOLARSHIP_STATUS_LABEL[input.status]}`,
  );
  if (input.url) lines.push('', `<a href="${escapeHtml(input.url)}">Open in UniTracker</a>`);
  return lines.join('\n');
}

/** Something with a deadline that may need a reminder. */
interface DueItem {
  entityType: 'APPLICATION' | 'SCHOLARSHIP';
  entityId: string;
  deadline: Date;
  message: (daysLeft: number, deadlineDay: number) => string;
}

/**
 * One pass of the deadline reminder job. Safe to run concurrently or repeatedly:
 * a NotificationLog row is claimed (unique constraint) before each send and
 * released again if the send fails, so the next run retries it.
 */
export async function runReminderCheck(
  deps: ReminderDeps,
  { now = new Date(), userIds }: ReminderRunOptions = {},
): Promise<ReminderRunSummary> {
  const { prisma, telegram, secrets, log } = deps;
  const summary: ReminderRunSummary = { usersChecked: 0, sent: 0, failed: 0 };

  const settingsList = await prisma.notificationSettings.findMany({
    where: {
      telegramEnabled: true,
      telegramBotToken: { not: null },
      telegramChatId: { not: null },
      ...(userIds ? { userId: { in: userIds } } : {}),
    },
  });

  for (const settings of settingsList) {
    const reminderDays = [...new Set(settings.reminderDays)].filter((n) => n >= 0);
    if (reminderDays.length === 0) continue;

    const { dayUtc: today, hour } = localDayAndHour(now, settings.timezone);
    if (hour < deps.notifyHour) continue;

    const token = secrets.decrypt(settings.telegramBotToken!);
    if (!token) {
      log.warn(
        { userId: settings.userId },
        'Cannot decrypt Telegram bot token; the user must re-enter it',
      );
      continue;
    }
    summary.usersChecked++;

    const maxDays = Math.max(...reminderDays);
    const window = { gte: new Date(today), lt: new Date(today + (maxDays + 1) * DAY_MS) };
    const baseUrl = deps.appUrl?.replace(/\/$/, '');

    const [applications, scholarships] = await Promise.all([
      prisma.application.findMany({
        where: {
          userId: settings.userId,
          status: { notIn: [...INACTIVE_STATUSES] },
          program: { deadline: window, university: { isArchived: false } },
        },
        include: { program: { include: { university: { select: { name: true } } } } },
      }),
      prisma.scholarship.findMany({
        where: {
          userId: settings.userId,
          status: { notIn: [...INACTIVE_SCHOLARSHIP_STATUSES] },
          deadline: window,
        },
        include: {
          application: {
            select: { program: { select: { name: true, university: { select: { name: true } } } } },
          },
        },
      }),
    ]);

    const items: DueItem[] = [
      ...applications.map((a): DueItem => ({
        entityType: 'APPLICATION',
        entityId: a.id,
        deadline: a.program.deadline!,
        message: (daysLeft, deadlineDay) =>
          buildReminderMessage({
            daysLeft,
            deadlineDay,
            university: a.program.university.name,
            program: a.program.name,
            degree: a.program.degree,
            status: a.status,
            applicationUrl: baseUrl ? `${baseUrl}/applications/${a.id}` : undefined,
          }),
      })),
      ...scholarships.map((s): DueItem => ({
        entityType: 'SCHOLARSHIP',
        entityId: s.id,
        deadline: s.deadline!,
        message: (daysLeft, deadlineDay) =>
          buildScholarshipReminderMessage({
            daysLeft,
            deadlineDay,
            name: s.name,
            provider: s.provider,
            amount: s.amount,
            status: s.status,
            forApplication: s.application
              ? `${s.application.program.university.name} · ${s.application.program.name}`
              : undefined,
            url: baseUrl ? `${baseUrl}/scholarships` : undefined,
          }),
      })),
    ];

    // Earliest deadlines first.
    items.sort((a, b) => a.deadline.getTime() - b.deadline.getTime());

    for (const item of items) {
      const deadlineDay = deadlineDayUtc(item.deadline);
      const daysLeft = Math.round((deadlineDay - today) / DAY_MS);
      const interval = dueInterval(daysLeft, reminderDays);
      if (interval === null) continue;

      // Claim the reminder first; a unique-constraint violation means it was already sent.
      let logId: string;
      try {
        const claimed = await prisma.notificationLog.create({
          data: {
            userId: settings.userId,
            entityType: item.entityType,
            entityId: item.entityId,
            daysBefore: interval,
          },
        });
        logId = claimed.id;
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') continue;
        throw err;
      }

      const result = await telegram.sendMessage(
        token,
        settings.telegramChatId!,
        item.message(daysLeft, deadlineDay),
      );
      if (result.ok) {
        summary.sent++;
        continue;
      }

      summary.failed++;
      await prisma.notificationLog.delete({ where: { id: logId } }).catch(() => undefined);
      log.warn(
        {
          userId: settings.userId,
          entityType: item.entityType,
          entityId: item.entityId,
          code: result.code,
          description: result.description,
        },
        'Telegram reminder failed',
      );
      // Don't keep hammering Telegram with a token/chat that cannot work.
      if (PERMANENT_TELEGRAM_ERRORS.has(result.code) || result.code === 'RATE_LIMITED') break;
    }
  }

  return summary;
}
