import type { NotificationSettings } from '@prisma/client';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { HttpError } from '../lib/errors.js';
import { isMaskedToken, maskBotToken, type SecretBox } from '../services/crypto.js';
import {
  BOT_TOKEN_RE,
  CHAT_ID_RE,
  describeTelegramError,
  escapeHtml,
} from '../services/telegram.js';
import { testNotificationBody, updateNotificationSettingsBody } from '../schemas/settings.js';

const DEFAULTS = {
  telegramEnabled: false,
  telegramBotToken: null,
  telegramChatId: null,
  reminderDays: [14, 7, 3, 1],
  notifyOnStatusChange: false,
  timezone: 'UTC',
} satisfies Partial<NotificationSettings>;

type StoredSettings = Pick<NotificationSettings, keyof typeof DEFAULTS> & { updatedAt?: Date };

/** Public view of the settings: the bot token is only ever returned masked. */
function present(settings: StoredSettings, secrets: SecretBox, notifyHour: number) {
  const token = settings.telegramBotToken ? secrets.decrypt(settings.telegramBotToken) : null;
  return {
    telegramEnabled: settings.telegramEnabled,
    hasBotToken: settings.telegramBotToken !== null,
    telegramBotTokenMasked: token ? maskBotToken(token) : null,
    /** True when a token is stored but can no longer be decrypted (encryption key changed). */
    botTokenNeedsReentry: settings.telegramBotToken !== null && token === null,
    telegramChatId: settings.telegramChatId,
    reminderDays: [...settings.reminderDays].sort((a, b) => b - a),
    notifyOnStatusChange: settings.notifyOnStatusChange,
    timezone: settings.timezone,
    notifyHour,
    updatedAt: settings.updatedAt ?? null,
  };
}

const settingsRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('onRequest', app.authenticate);
  const tags = ['settings'];

  const load = (userId: string) =>
    app.prisma.notificationSettings.findUnique({ where: { userId } });

  app.get(
    '/notifications',
    { schema: { tags, summary: 'Telegram notification settings (token masked)' } },
    async (request) => {
      const settings = (await load(request.user.id)) ?? DEFAULTS;
      return present(settings, app.secrets, app.config.NOTIFY_HOUR);
    },
  );

  app.put(
    '/notifications',
    {
      schema: {
        tags,
        summary: 'Update Telegram notification settings',
        description:
          'Omitting `telegramBotToken`, sending an empty string or the masked value keeps the saved token; `null` removes it.',
        body: updateNotificationSettingsBody,
      },
    },
    async (request) => {
      const body = request.body;
      const current = (await load(request.user.id)) ?? DEFAULTS;

      let encryptedToken = current.telegramBotToken;
      if (body.telegramBotToken === null) {
        encryptedToken = null;
      } else if (body.telegramBotToken && !isMaskedToken(body.telegramBotToken)) {
        if (!BOT_TOKEN_RE.test(body.telegramBotToken)) {
          throw new HttpError(
            400,
            'That does not look like a bot token from @BotFather',
            'INVALID_BOT_TOKEN',
          );
        }
        encryptedToken = app.secrets.encrypt(body.telegramBotToken);
      }

      const chatId =
        body.telegramChatId === undefined ? current.telegramChatId : body.telegramChatId;
      if (chatId && !CHAT_ID_RE.test(chatId)) {
        throw new HttpError(
          400,
          'Chat ID must be a number (e.g. 123456789) or an @channel name',
          'INVALID_CHAT_ID',
        );
      }

      const telegramEnabled = body.telegramEnabled ?? current.telegramEnabled;
      if (telegramEnabled && (!encryptedToken || !chatId)) {
        throw new HttpError(
          400,
          'Add a bot token and chat ID before enabling notifications',
          'TELEGRAM_NOT_CONFIGURED',
        );
      }

      const data = {
        telegramEnabled,
        telegramBotToken: encryptedToken,
        telegramChatId: chatId,
        reminderDays: body.reminderDays ?? current.reminderDays,
        notifyOnStatusChange: body.notifyOnStatusChange ?? current.notifyOnStatusChange,
        timezone: body.timezone ?? current.timezone,
      };
      const saved = await app.prisma.notificationSettings.upsert({
        where: { userId: request.user.id },
        create: { ...data, userId: request.user.id },
        update: data,
      });
      return present(saved, app.secrets, app.config.NOTIFY_HOUR);
    },
  );

  app.post(
    '/notifications/test',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: {
        tags,
        summary: 'Send a test message',
        description:
          'Uses the token / chat ID from the body when given (so the form can be tested before saving), otherwise the saved ones. Returns the Telegram error on failure.',
        body: testNotificationBody,
      },
    },
    async (request, reply) => {
      const current = await load(request.user.id);
      const bodyToken = request.body?.telegramBotToken;
      const token =
        bodyToken && !isMaskedToken(bodyToken)
          ? bodyToken
          : current?.telegramBotToken
            ? app.secrets.decrypt(current.telegramBotToken)
            : null;
      const chatId = request.body?.telegramChatId || current?.telegramChatId;

      if (!token) throw new HttpError(400, 'Enter your bot token first', 'TELEGRAM_NOT_CONFIGURED');
      if (!chatId) throw new HttpError(400, 'Enter your chat ID first', 'TELEGRAM_NOT_CONFIGURED');
      if (!CHAT_ID_RE.test(chatId)) {
        throw new HttpError(
          400,
          'Chat ID must be a number (e.g. 123456789) or an @channel name',
          'INVALID_CHAT_ID',
        );
      }

      const user = await app.prisma.user.findUniqueOrThrow({ where: { id: request.user.id } });
      const result = await app.telegram.sendMessage(
        token,
        chatId,
        `✅ <b>UniTracker is connected</b>\n\nHi ${escapeHtml(user.name)}! Deadline reminders will be delivered to this chat.`,
      );
      if (result.ok) return { ok: true };

      return reply.code(result.code === 'NETWORK' || result.code === 'TIMEOUT' ? 502 : 400).send({
        statusCode: result.code === 'NETWORK' || result.code === 'TIMEOUT' ? 502 : 400,
        error: 'Telegram Error',
        code: `TELEGRAM_${result.code}`,
        message: describeTelegramError(result),
        telegram: { code: result.code, description: result.description },
      });
    },
  );
};

export default settingsRoutes;
