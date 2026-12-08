import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../src/app.js';
import { maskBotToken, SecretBox } from '../src/services/crypto.js';
import { TelegramClient } from '../src/services/telegram.js';
import {
  createTestApp,
  fakeBotToken,
  FakeTelegram,
  randomChatId,
  registerUser,
  type TestUser,
} from './helpers.js';

describe('notification settings API', () => {
  let app: App;
  let telegram: FakeTelegram;
  let user: TestUser;
  let other: TestUser;

  beforeAll(async () => {
    telegram = new FakeTelegram();
    app = await createTestApp({ telegram });
    user = await registerUser(app);
    other = await registerUser(app);
  });
  afterAll(async () => {
    await app.close();
  });

  const as = (u: TestUser) => ({ cookie: u.cookie });
  const put = (u: TestUser, payload: object) =>
    app.inject({ method: 'PUT', url: '/api/settings/notifications', headers: as(u), payload });
  const get = (u: TestUser) =>
    app.inject({ method: 'GET', url: '/api/settings/notifications', headers: as(u) });

  it('returns defaults before anything is saved', async () => {
    const res = await get(user);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      telegramEnabled: false,
      hasBotToken: false,
      telegramBotTokenMasked: null,
      telegramChatId: null,
      reminderDays: [14, 7, 3, 1],
      timezone: 'UTC',
      notifyHour: 9,
    });
  });

  it('stores the token encrypted and only ever returns it masked', async () => {
    const token = fakeBotToken('555000111');
    const res = await put(user, {
      telegramEnabled: true,
      telegramBotToken: token,
      telegramChatId: '123456789',
      reminderDays: [1, 30, 7, 7],
      timezone: 'Europe/Berlin',
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({
      telegramEnabled: true,
      hasBotToken: true,
      telegramBotTokenMasked: '555000111:AAH...***',
      telegramChatId: '123456789',
      reminderDays: [30, 7, 1],
      timezone: 'Europe/Berlin',
    });
    expect(JSON.stringify(body)).not.toContain(token);

    const row = await app.prisma.notificationSettings.findUniqueOrThrow({
      where: { userId: user.id },
    });
    expect(row.telegramBotToken).toMatch(/^v1:/);
    expect(row.telegramBotToken).not.toContain(token);
    expect(app.secrets.decrypt(row.telegramBotToken!)).toBe(token);
  });

  it('keeps the saved token when the masked value or nothing is sent back', async () => {
    const before = (await get(user)).json();
    const masked = await put(user, {
      telegramBotToken: before.telegramBotTokenMasked,
      notifyOnStatusChange: true,
    });
    expect(masked.json()).toMatchObject({
      telegramBotTokenMasked: before.telegramBotTokenMasked,
      notifyOnStatusChange: true,
    });
    const empty = await put(user, { telegramBotToken: '' });
    expect(empty.json().telegramBotTokenMasked).toBe(before.telegramBotTokenMasked);
    const omitted = await put(user, { reminderDays: [3] });
    expect(omitted.json()).toMatchObject({ hasBotToken: true, reminderDays: [3] });
  });

  it('validates input', async () => {
    expect((await put(user, { telegramBotToken: 'not-a-token' })).json().code).toBe(
      'INVALID_BOT_TOKEN',
    );
    expect((await put(user, { telegramChatId: 'abc' })).json().code).toBe('INVALID_CHAT_ID');
    expect((await put(user, { timezone: 'Mars/Olympus' })).statusCode).toBe(400);
    expect((await put(user, { reminderDays: [365] })).statusCode).toBe(400);
  });

  it('refuses to enable notifications without a token and chat id', async () => {
    const cleared = await put(user, { telegramEnabled: false, telegramBotToken: null });
    expect(cleared.json()).toMatchObject({ hasBotToken: false, telegramEnabled: false });
    const res = await put(user, { telegramEnabled: true });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('TELEGRAM_NOT_CONFIGURED');
  });

  it('keeps settings private to each user', async () => {
    await put(user, { telegramBotToken: fakeBotToken(), telegramChatId: '42424242' });
    const res = await get(other);
    expect(res.json()).toMatchObject({ hasBotToken: false, telegramChatId: null });
  });

  it('flags a token that can no longer be decrypted', async () => {
    const stranger = await registerUser(app);
    await app.prisma.notificationSettings.create({
      data: {
        userId: stranger.id,
        telegramBotToken: new SecretBox('some-other-key-some-other-key-123').encrypt(
          fakeBotToken(),
        ),
      },
    });
    expect((await get(stranger)).json()).toMatchObject({
      hasBotToken: true,
      telegramBotTokenMasked: null,
      botTokenNeedsReentry: true,
    });
  });

  describe('test message', () => {
    const sendTest = (u: TestUser, payload?: object) =>
      app.inject({
        method: 'POST',
        url: '/api/settings/notifications/test',
        headers: as(u),
        payload,
      });

    it('sends with the saved settings', async () => {
      const chatId = randomChatId();
      const u = await registerUser(app, 'Ada');
      await put(u, { telegramBotToken: fakeBotToken('7770001'), telegramChatId: chatId });
      const res = await sendTest(u);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ ok: true });
      expect(telegram.to(chatId)).toHaveLength(1);
      expect(telegram.to(chatId)[0]).toMatchObject({ token: fakeBotToken('7770001') });
      expect(telegram.to(chatId)[0]!.html).toContain('Ada');
    });

    it('uses unsaved form values when provided', async () => {
      const chatId = randomChatId();
      const u = await registerUser(app);
      const res = await sendTest(u, {
        telegramBotToken: fakeBotToken('8880001'),
        telegramChatId: chatId,
      });
      expect(res.statusCode).toBe(200);
      expect(telegram.to(chatId)[0]?.token).toBe(fakeBotToken('8880001'));
    });

    it('reports Telegram errors clearly', async () => {
      const u = await registerUser(app);
      await put(u, { telegramBotToken: fakeBotToken(), telegramChatId: randomChatId() });
      telegram.nextResults.push({
        ok: false,
        code: 'CHAT_NOT_FOUND',
        description: 'Bad Request: chat not found',
      });
      const res = await sendTest(u);
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({
        code: 'TELEGRAM_CHAT_NOT_FOUND',
        telegram: { description: 'Bad Request: chat not found' },
      });
      expect(res.json().message).toMatch(/Reconnect/);

      telegram.nextResults.push({ ok: false, code: 'NETWORK', description: 'fetch failed' });
      expect((await sendTest(u)).statusCode).toBe(502);
    });

    it('requires a token and chat id', async () => {
      const u = await registerUser(app);
      expect((await sendTest(u)).json().code).toBe('TELEGRAM_NOT_CONFIGURED');
    });
  });

  describe('connect flow (no manual chat ID)', () => {
    const connect = (u: TestUser, payload?: object) =>
      app.inject({
        method: 'POST',
        url: '/api/settings/notifications/connect',
        headers: as(u),
        payload,
      });
    const check = (u: TestUser) =>
      app.inject({
        method: 'POST',
        url: '/api/settings/notifications/connect/check',
        headers: as(u),
      });
    const codeOf = (link: string) => new URL(link).searchParams.get('start')!;

    it('detects the chat after the user presses Start and saves everything', async () => {
      const u = await registerUser(app);
      const token = fakeBotToken('1010101');
      const started = await connect(u, { telegramBotToken: token });
      expect(started.statusCode).toBe(200);
      const { link, botUsername } = started.json();
      expect(botUsername).toBe('unitracker_test_bot');
      expect(link).toMatch(/^https:\/\/t\.me\/unitracker_test_bot\?start=[A-Za-z0-9_-]{16}$/);

      // Nothing yet: still waiting for Start.
      expect((await check(u)).json()).toEqual({ connected: false });

      // Messages from before "Connect" and deep links with another code are ignored.
      const anHourAgo = new Date(Date.now() - 3_600_000);
      telegram.receive(token, 111, 'hello from earlier', 'Old', anHourAgo);
      telegram.receive(token, 222, '/start wrong-code');
      expect((await check(u)).json()).toEqual({ connected: false });

      const chatId = Number(randomChatId());
      telegram.receive(token, chatId, `/start ${codeOf(link)}`, 'Grace');
      const done = await check(u);
      expect(done.statusCode).toBe(200);
      expect(done.json()).toMatchObject({
        connected: true,
        chatName: 'Grace',
        settings: {
          telegramEnabled: true,
          hasBotToken: true,
          telegramChatId: String(chatId),
          telegramBotTokenMasked: '1010101:AAH...***',
        },
      });
      // A welcome message is sent to the detected chat.
      expect(telegram.to(String(chatId))[0]!.html).toContain('Hi Grace');

      // The code is single-use.
      expect((await check(u)).statusCode).toBe(409);
    });

    it('reuses the saved token when reconnecting', async () => {
      const u = await registerUser(app);
      const token = fakeBotToken('2020202');
      await put(u, { telegramBotToken: token });
      const started = await connect(u, { telegramBotToken: '2020202:AAH...***' });
      expect(started.statusCode).toBe(200);
      const chatId = Number(randomChatId());
      telegram.receive(token, chatId, `/start ${codeOf(started.json().link)}`);
      expect((await check(u)).json().settings.telegramChatId).toBe(String(chatId));
    });

    it('rejects bad tokens and checks without a pending connection', async () => {
      const u = await registerUser(app);
      expect((await connect(u, { telegramBotToken: 'nope' })).json().code).toBe(
        'INVALID_BOT_TOKEN',
      );
      expect((await connect(u)).json().code).toBe('TELEGRAM_NOT_CONFIGURED');

      const revoked = fakeBotToken('3030303');
      telegram.invalidTokens.add(revoked);
      const res = await connect(u, { telegramBotToken: revoked });
      expect(res.statusCode).toBe(400);
      expect(res.json().code).toBe('TELEGRAM_INVALID_TOKEN');

      expect((await check(u)).json().code).toBe('CONNECT_EXPIRED');
    });

    it('connects when the user simply texts the bot after clicking Connect', async () => {
      const u = await registerUser(app);
      const token = fakeBotToken('5050505');
      expect((await connect(u, { telegramBotToken: token })).statusCode).toBe(200);
      const chatId = Number(randomChatId());
      telegram.receive(token, chatId, 'hi!', 'Linus');
      expect((await check(u)).json()).toMatchObject({
        connected: true,
        chatName: 'Linus',
        settings: { telegramChatId: String(chatId), telegramEnabled: true },
      });
    });

    it('keeps pending connections separate per user', async () => {
      const a = await registerUser(app);
      const b = await registerUser(app);
      const token = fakeBotToken('4040404');
      const linkA = (await connect(a, { telegramBotToken: token })).json().link;
      await connect(b, { telegramBotToken: token });
      telegram.receive(token, 999000111, `/start ${codeOf(linkA)}`);
      expect((await check(b)).json()).toEqual({ connected: false });
      expect((await check(a)).json().connected).toBe(true);
    });
  });
});

describe('TelegramClient', () => {
  const respond = (status: number, body: object) =>
    vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(body), { status }));

  it('posts HTML messages to the Bot API', async () => {
    const fetchMock = respond(200, { ok: true, result: {} });
    const client = new TelegramClient('https://tg.example', 1000, fetchMock);
    expect(await client.sendMessage(fakeBotToken(), '1', '<b>hi</b>')).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`https://tg.example/bot${fakeBotToken()}/sendMessage`);
    expect(JSON.parse(String(init!.body))).toMatchObject({
      chat_id: '1',
      text: '<b>hi</b>',
      parse_mode: 'HTML',
    });
  });

  it('maps API errors without throwing', async () => {
    const cases: Array<[number, object, string]> = [
      [401, { ok: false, description: 'Unauthorized' }, 'INVALID_TOKEN'],
      [404, { ok: false, description: 'Not Found' }, 'INVALID_TOKEN'],
      [403, { ok: false, description: 'Forbidden: bot was blocked by the user' }, 'BOT_BLOCKED'],
      [400, { ok: false, description: 'Bad Request: chat not found' }, 'CHAT_NOT_FOUND'],
      [
        429,
        { ok: false, description: 'Too Many Requests', parameters: { retry_after: 5 } },
        'RATE_LIMITED',
      ],
      [500, { ok: false, description: 'Internal' }, 'UNKNOWN'],
    ];
    for (const [status, body, code] of cases) {
      const client = new TelegramClient('https://tg.example', 1000, respond(status, body));
      expect(await client.sendMessage(fakeBotToken(), '1', 'x')).toMatchObject({ ok: false, code });
    }
  });

  it('handles network failures and timeouts', async () => {
    const network = new TelegramClient(
      'https://tg.example',
      1000,
      vi.fn<typeof fetch>().mockRejectedValue(new TypeError('fetch failed')),
    );
    expect(await network.sendMessage(fakeBotToken(), '1', 'x')).toMatchObject({ code: 'NETWORK' });

    const hanging = vi.fn<typeof fetch>((_url, init) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
      });
    });
    const slow = new TelegramClient('https://tg.example', 20, hanging);
    expect(await slow.sendMessage(fakeBotToken(), '1', 'x')).toMatchObject({ code: 'TIMEOUT' });
  });

  it('rejects malformed tokens before building a URL', async () => {
    const fetchMock = respond(200, { ok: true });
    const client = new TelegramClient('https://tg.example', 1000, fetchMock);
    expect(await client.sendMessage('../../evil', '1', 'x')).toMatchObject({
      code: 'INVALID_TOKEN',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('SecretBox', () => {
  it('round-trips and fails closed with a different key', () => {
    const box = new SecretBox('a'.repeat(32));
    const encrypted = box.encrypt('secret value');
    expect(encrypted).not.toContain('secret');
    expect(box.decrypt(encrypted)).toBe('secret value');
    expect(new SecretBox('b'.repeat(32)).decrypt(encrypted)).toBeNull();
    expect(box.decrypt('garbage')).toBeNull();
  });

  it('masks tokens', () => {
    expect(maskBotToken('123456:ABCdefghijkl')).toBe('123456:ABC...***');
  });
});
