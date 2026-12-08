import type { NotificationSettings } from '@prisma/client';
import type { FastifyReply } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { HttpError } from '../lib/errors.js';
import { isMaskedToken, maskBotToken, type SecretBox } from '../services/crypto.js';
import {
  BOT_TOKEN_RE,
  CHAT_ID_RE,
  describeTelegramError,
  escapeHtml,
  type TelegramError,
} from '../services/telegram.js';
import { findStartChat, TelegramConnectStore } from '../services/telegram-connect.js';
import {
  connectBody,
  testNotificationBody,
  updateNotificationSettingsBody,
} from '../schemas/settings.js';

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
      return sendTelegramError(reply, result);
    },
  );

  // ── Connect flow: no manual chat ID needed ─────────────────────────────────
  const connections = new TelegramConnectStore();

  app.post(
    '/notifications/connect',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: {
        tags,
        summary: 'Start connecting a Telegram bot',
        description:
          'Validates the bot token (body, or the saved one) and returns a one-time `t.me/<bot>?start=<code>` link. After the user presses Start in Telegram, poll `/notifications/connect/check`.',
        body: connectBody,
      },
    },
    async (request, reply) => {
      const bodyToken = request.body?.telegramBotToken;
      let token: string | null = null;
      if (bodyToken && !isMaskedToken(bodyToken)) {
        if (!BOT_TOKEN_RE.test(bodyToken)) {
          throw new HttpError(
            400,
            'That does not look like a bot token from @BotFather',
            'INVALID_BOT_TOKEN',
          );
        }
        token = bodyToken;
      } else {
        const current = await load(request.user.id);
        token = current?.telegramBotToken ? app.secrets.decrypt(current.telegramBotToken) : null;
      }
      if (!token) throw new HttpError(400, 'Paste your bot token first', 'TELEGRAM_NOT_CONFIGURED');

      const me = await app.telegram.getMe(token);
      if (!me.ok) return sendTelegramError(reply, me);

      const pending = connections.start(request.user.id, token, me.result.username);
      return {
        botUsername: me.result.username,
        botName: me.result.first_name,
        link: `https://t.me/${me.result.username}?start=${pending.code}`,
        expiresAt: new Date(pending.expiresAt).toISOString(),
      };
    },
  );

  app.post(
    '/notifications/connect/check',
    {
      // Polled every couple of seconds by the UI while waiting for "Start".
      config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
      schema: {
        tags,
        summary: 'Check whether the user messaged the bot',
        description:
          'Returns `{ connected: false }` until `/start <code>` (or any private message sent after `connect`) arrives; then saves the token and chat, enables notifications and returns the new settings.',
      },
    },
    async (request, reply) => {
      const pending = connections.get(request.user.id);
      if (!pending) {
        throw new HttpError(
          409,
          'The connection link expired. Click "Connect" again.',
          'CONNECT_EXPIRED',
        );
      }

      const updates = await app.telegram.getUpdates(pending.botToken);
      if (!updates.ok) return sendTelegramError(reply, updates);

      const chat = findStartChat(updates.result, pending.code, pending.startedAt);
      if (!chat) return { connected: false };

      const data = {
        telegramEnabled: true,
        telegramBotToken: app.secrets.encrypt(pending.botToken),
        telegramChatId: chat.chatId,
      };
      const saved = await app.prisma.notificationSettings.upsert({
        where: { userId: request.user.id },
        create: { ...data, userId: request.user.id },
        update: data,
      });
      connections.finish(request.user.id);

      const days = [...saved.reminderDays].sort((a, b) => b - a).join(', ');
      const welcome = await app.telegram.sendMessage(
        pending.botToken,
        chat.chatId,
        `✅ <b>UniTracker is connected</b>\n\nHi ${escapeHtml(chat.name)}! You'll get a message ${escapeHtml(days)} day(s) before each application deadline.`,
      );
      if (!welcome.ok) {
        request.log.warn({ code: welcome.code }, 'Telegram welcome message failed');
      }

      return {
        connected: true,
        chatName: chat.name,
        chatUsername: chat.username,
        settings: present(saved, app.secrets, app.config.NOTIFY_HOUR),
      };
    },
  );
};

function sendTelegramError(reply: FastifyReply, result: TelegramError) {
  const statusCode = result.code === 'NETWORK' || result.code === 'TIMEOUT' ? 502 : 400;
  return reply.code(statusCode).send({
    statusCode,
    error: 'Telegram Error',
    code: `TELEGRAM_${result.code}`,
    message: describeTelegramError(result),
    telegram: { code: result.code, description: result.description },
  });
}

export default settingsRoutes;
