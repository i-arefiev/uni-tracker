import { randomUUID } from 'node:crypto';
import { buildApp, type App } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import type {
  TelegramBotInfo,
  TelegramCallResult,
  TelegramResult,
  TelegramSender,
  TelegramUpdate,
} from '../src/services/telegram.js';

/** Records messages instead of calling Telegram; can be told to fail. */
export class FakeTelegram implements TelegramSender {
  sent: Array<{ token: string; chatId: string; html: string }> = [];
  nextResults: TelegramResult[] = [];
  /** Messages users "sent" to each bot token, returned by getUpdates. */
  inbox = new Map<string, TelegramUpdate[]>();
  invalidTokens = new Set<string>();

  async sendMessage(token: string, chatId: string, html: string): Promise<TelegramResult> {
    const result = this.nextResults.shift() ?? { ok: true };
    if (result.ok) this.sent.push({ token, chatId, html });
    return result;
  }

  async getMe(token: string): Promise<TelegramCallResult<TelegramBotInfo>> {
    if (this.invalidTokens.has(token)) {
      return { ok: false, code: 'INVALID_TOKEN', description: 'Unauthorized' };
    }
    return { ok: true, result: { id: 1, username: 'unitracker_test_bot', first_name: 'Test Bot' } };
  }

  async getUpdates(token: string): Promise<TelegramCallResult<TelegramUpdate[]>> {
    return { ok: true, result: this.inbox.get(token) ?? [] };
  }

  /** Simulates a user pressing Start on a deep link (or typing a message). */
  receive(token: string, chatId: number, text: string, firstName = 'Ada', date = new Date()) {
    const list = this.inbox.get(token) ?? [];
    list.push({
      update_id: list.length + 1,
      message: {
        date: Math.floor(date.getTime() / 1000),
        text,
        chat: { id: chatId, type: 'private', first_name: firstName },
      },
    });
    this.inbox.set(token, list);
  }

  to(chatId: string) {
    return this.sent.filter((m) => m.chatId === chatId);
  }
}

export async function createTestApp(options: { telegram?: TelegramSender } = {}): Promise<App> {
  const app = await buildApp({ env: loadEnv(), logger: false, telegram: options.telegram });
  await app.ready();
  return app;
}

/** A syntactically valid (fake) bot token. */
export const fakeBotToken = (id = '123456789') => `${id}:AAH${'x'.repeat(32)}`;
/** A random numeric chat id, so tests can find their own messages. */
export const randomChatId = () => String(Math.floor(1e9 + Math.random() * 9e9));

export interface TestUser {
  id: string;
  email: string;
  cookie: string;
  token: string;
}

/** Registers a fresh user and returns its auth cookie. */
export async function registerUser(app: App, name = 'Test User'): Promise<TestUser> {
  const email = `user-${randomUUID()}@example.com`;
  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/register',
    payload: { email, password: 'correct-horse-battery', name },
  });
  if (res.statusCode !== 201) throw new Error(`register failed: ${res.body}`);
  const cookie = res.cookies.find((c) => c.name === 'unitracker_token');
  if (!cookie) throw new Error('no auth cookie');
  const body = res.json<{ user: { id: string }; token: string }>();
  return { id: body.user.id, email, cookie: `unitracker_token=${cookie.value}`, token: body.token };
}

export interface UploadFile {
  name: string;
  type: string;
  content: Buffer | string;
}

/** Encodes fields and files as a multipart/form-data payload for `app.inject`. */
export async function multipart(fields: Record<string, string>, files: UploadFile[] = []) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  for (const file of files) {
    const data = typeof file.content === 'string' ? Buffer.from(file.content) : file.content;
    form.append('files', new Blob([new Uint8Array(data)], { type: file.type }), file.name);
  }
  const request = new Request('http://localhost/', { method: 'POST', body: form });
  return {
    payload: Buffer.from(await request.arrayBuffer()),
    headers: { 'content-type': request.headers.get('content-type')! },
  };
}

export const samplePdf = () =>
  Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');

export const samplePng = () =>
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    'base64',
  );

/** Creates university → program → application and returns their ids. */
export async function createApplicationFixture(app: App, user: TestUser) {
  const uni = await app.inject({
    method: 'POST',
    url: '/api/universities',
    headers: { cookie: user.cookie },
    payload: { name: 'TU Munich', country: 'Germany', city: 'Munich' },
  });
  const universityId = uni.json<{ id: string }>().id;
  const prog = await app.inject({
    method: 'POST',
    url: `/api/universities/${universityId}/programs`,
    headers: { cookie: user.cookie },
    payload: { name: 'MSc Informatics', degree: 'MASTER', deadline: '2099-05-31' },
  });
  const programId = prog.json<{ id: string }>().id;
  const appRes = await app.inject({
    method: 'POST',
    url: '/api/applications',
    headers: { cookie: user.cookie },
    payload: { programId },
  });
  const applicationId = appRes.json<{ id: string }>().id;
  return { universityId, programId, applicationId };
}
