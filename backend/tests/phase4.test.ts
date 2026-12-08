import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import { RELOCATION_DEFAULTS } from '../src/lib/checklist.js';
import { buildScholarshipReminderMessage } from '../src/services/reminders.js';
import {
  createApplicationFixture,
  createTestApp,
  fakeBotToken,
  FakeTelegram,
  randomChatId,
  registerUser,
  type TestUser,
} from './helpers.js';

let app: App;
let telegram: FakeTelegram;

beforeAll(async () => {
  telegram = new FakeTelegram();
  app = await createTestApp({ telegram });
});
afterAll(async () => {
  await app.close();
});

const as = (u: TestUser) => ({ cookie: u.cookie });
const req = (
  u: TestUser,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  url: string,
  payload?: object,
) => app.inject({ method, url, headers: as(u), ...(payload ? { payload } : {}) });

describe('scholarships', () => {
  it('supports CRUD, sorted by nearest deadline, with filters', async () => {
    const user = await registerUser(app);
    const { applicationId } = await createApplicationFixture(app, user);

    const later = await req(user, 'POST', '/api/scholarships', {
      name: 'DAAD',
      provider: 'DAAD',
      amount: '€934/month',
      deadline: '2099-10-01',
      url: 'https://daad.de',
      applicationId,
    });
    expect(later.statusCode).toBe(201);
    expect(later.json()).toMatchObject({
      status: 'RESEARCHING',
      application: { id: applicationId, program: { name: 'MSc Informatics' } },
    });
    await req(user, 'POST', '/api/scholarships', { name: 'Erasmus', deadline: '2099-02-01' });
    await req(user, 'POST', '/api/scholarships', { name: 'No deadline', status: 'APPLIED' });

    const list = (await req(user, 'GET', '/api/scholarships')).json();
    expect(list.map((s: { name: string }) => s.name)).toEqual(['Erasmus', 'DAAD', 'No deadline']);

    const applied = (await req(user, 'GET', '/api/scholarships?status=APPLIED,AWARDED')).json();
    expect(applied.map((s: { name: string }) => s.name)).toEqual(['No deadline']);
    const linked = (
      await req(user, 'GET', `/api/scholarships?applicationId=${applicationId}`)
    ).json();
    expect(linked.map((s: { name: string }) => s.name)).toEqual(['DAAD']);

    const id = later.json().id;
    const patched = await req(user, 'PATCH', `/api/scholarships/${id}`, {
      status: 'AWARDED',
      applicationId: null,
      url: '',
    });
    expect(patched.json()).toMatchObject({ status: 'AWARDED', applicationId: null, url: null });

    expect((await req(user, 'DELETE', `/api/scholarships/${id}`)).statusCode).toBe(204);
    expect((await req(user, 'GET', `/api/scholarships/${id}`)).statusCode).toBe(404);
  });

  it('isolates users and rejects linking another user’s application', async () => {
    const user = await registerUser(app);
    const other = await registerUser(app);
    const { applicationId: foreignApp } = await createApplicationFixture(app, other);

    const bad = await req(user, 'POST', '/api/scholarships', {
      name: 'X',
      applicationId: foreignApp,
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().code).toBe('UNKNOWN_APPLICATION');

    const mine = (await req(user, 'POST', '/api/scholarships', { name: 'Mine' })).json();
    for (const method of ['GET', 'PATCH', 'DELETE'] as const) {
      const res = await req(
        other,
        method,
        `/api/scholarships/${mine.id}`,
        method === 'PATCH' ? { name: 'hijack' } : undefined,
      );
      expect(res.statusCode).toBe(404);
    }
    expect((await req(other, 'GET', '/api/scholarships')).json()).toEqual([]);

    const badUrl = await req(user, 'POST', '/api/scholarships', {
      name: 'Y',
      url: 'javascript:alert(1)',
    });
    expect(badUrl.statusCode).toBe(400);
  });

  it('keeps the scholarship when its application is deleted', async () => {
    const user = await registerUser(app);
    const { applicationId } = await createApplicationFixture(app, user);
    const s = (
      await req(user, 'POST', '/api/scholarships', { name: 'Kept', applicationId })
    ).json();
    expect((await req(user, 'DELETE', `/api/applications/${applicationId}`)).statusCode).toBe(204);
    const after = (await req(user, 'GET', `/api/scholarships/${s.id}`)).json();
    expect(after).toMatchObject({ name: 'Kept', applicationId: null, application: null });
  });
});

describe('scholarship reminders', () => {
  const NOW = new Date('2030-03-01T10:00:00Z');

  async function telegramUser() {
    const user = await registerUser(app);
    const chatId = randomChatId();
    await req(user, 'PUT', '/api/settings/notifications', {
      telegramEnabled: true,
      telegramBotToken: fakeBotToken(),
      telegramChatId: chatId,
      reminderDays: [7, 1],
    });
    return { user, chatId };
  }
  const run = (user: TestUser, now = NOW) => app.runReminders({ now, userIds: [user.id] });

  it('sends scholarship reminders once, skipping finished ones', async () => {
    const { user, chatId } = await telegramUser();
    const { applicationId } = await createApplicationFixture(app, user);
    await req(user, 'POST', '/api/scholarships', {
      name: 'Deutschlandstipendium',
      provider: 'TUM',
      amount: '€300/month',
      deadline: '2030-03-08',
      applicationId,
    });
    await req(user, 'POST', '/api/scholarships', {
      name: 'Already awarded',
      deadline: '2030-03-08',
      status: 'AWARDED',
    });

    expect(await run(user)).toMatchObject({ sent: 1, failed: 0 });
    const [msg] = telegram.to(chatId);
    expect(msg!.html).toContain('Scholarship deadline in 7 days');
    expect(msg!.html).toContain('Deutschlandstipendium');
    expect(msg!.html).toContain('€300/month');
    expect(msg!.html).toContain('For TU Munich · MSc Informatics');

    expect(await run(user)).toMatchObject({ sent: 0 });
  });

  it('sends application and scholarship reminders together, earliest first', async () => {
    const { user, chatId } = await telegramUser();
    const { programId } = await createApplicationFixture(app, user);
    await req(user, 'PATCH', `/api/programs/${programId}`, { deadline: '2030-03-08' });
    await req(user, 'POST', '/api/scholarships', { name: 'Tomorrow', deadline: '2030-03-02' });

    expect(await run(user)).toMatchObject({ sent: 2 });
    const [first, second] = telegram.to(chatId);
    expect(first!.html).toContain('Scholarship deadline is tomorrow');
    expect(second!.html).toContain('Deadline in 7 days');
  });

  it('reminds again after the deadline moves, and forgets deleted scholarships', async () => {
    const { user, chatId } = await telegramUser();
    const s = (
      await req(user, 'POST', '/api/scholarships', { name: 'Moves', deadline: '2030-03-08' })
    ).json();
    await run(user);
    await req(user, 'PATCH', `/api/scholarships/${s.id}`, { deadline: '2030-03-07' });
    expect(await run(user)).toMatchObject({ sent: 1 });
    expect(telegram.to(chatId)).toHaveLength(2);

    await req(user, 'DELETE', `/api/scholarships/${s.id}`);
    const logs = await app.prisma.notificationLog.count({
      where: { entityType: 'SCHOLARSHIP', entityId: s.id },
    });
    expect(logs).toBe(0);
  });

  it('escapes user text in the message', () => {
    const html = buildScholarshipReminderMessage({
      daysLeft: 0,
      deadlineDay: Date.UTC(2030, 2, 1),
      name: '<b>Grant</b>',
      provider: 'A&B',
      amount: null,
      status: 'PREPARING',
    });
    expect(html).toContain('Scholarship deadline is today');
    expect(html).toContain('&lt;b&gt;Grant&lt;/b&gt;');
    expect(html).toContain('A&amp;B');
    expect(html).not.toContain('💶');
  });
});

describe('email snippets', () => {
  it('supports CRUD and isolation', async () => {
    const user = await registerUser(app);
    const other = await registerUser(app);
    const created = await req(user, 'POST', '/api/snippets', {
      title: 'Ask coordinator',
      subject: 'Question about {{program}}',
      body: 'Dear {{coordinator}},\n\nI applied to {{program}} at {{university}}.',
    });
    expect(created.statusCode).toBe(201);
    const id = created.json().id;
    await req(user, 'POST', '/api/snippets', { title: 'A first', body: 'x' });

    const list = (await req(user, 'GET', '/api/snippets')).json();
    expect(list.map((s: { title: string }) => s.title)).toEqual(['A first', 'Ask coordinator']);
    expect(list[0].subject).toBe('');

    const patched = await req(user, 'PATCH', `/api/snippets/${id}`, { subject: 'Hi' });
    expect(patched.json()).toMatchObject({ subject: 'Hi', title: 'Ask coordinator' });

    expect((await req(user, 'POST', '/api/snippets', { title: 'x', body: '   ' })).statusCode).toBe(
      400,
    );
    expect((await req(other, 'GET', '/api/snippets')).json()).toEqual([]);
    expect((await req(other, 'PATCH', `/api/snippets/${id}`, { title: 'x' })).statusCode).toBe(404);
    expect((await req(other, 'DELETE', `/api/snippets/${id}`)).statusCode).toBe(404);
    expect((await req(user, 'DELETE', `/api/snippets/${id}`)).statusCode).toBe(204);
  });
});

describe('relocation checklist', () => {
  it('starts with the defaults on the first offer and keeps edits', async () => {
    const user = await registerUser(app);
    const { applicationId } = await createApplicationFixture(app, user);
    const url = `/api/applications/${applicationId}`;

    expect((await req(user, 'GET', url)).json().relocationChecklist).toBeNull();

    const offer = (await req(user, 'PATCH', url, { status: 'OFFER' })).json();
    expect(offer.relocationChecklist.map((i: { title: string }) => i.title)).toEqual(
      RELOCATION_DEFAULTS,
    );

    const edited = [
      { ...offer.relocationChecklist[0], completed: true },
      { title: 'Sell the bike' },
    ];
    const saved = (await req(user, 'PATCH', url, { relocationChecklist: edited })).json();
    expect(saved.relocationChecklist).toHaveLength(2);
    expect(saved.relocationChecklist[0]).toMatchObject({ completed: true });
    expect(saved.relocationChecklist[1].id).toEqual(expect.any(String));

    // Moving away from OFFER and back keeps the user's list.
    await req(user, 'PATCH', url, { status: 'WAITLISTED' });
    const back = (await req(user, 'PATCH', url, { status: 'OFFER' })).json();
    expect(back.relocationChecklist.map((i: { title: string }) => i.title)).toEqual([
      RELOCATION_DEFAULTS[0],
      'Sell the bike',
    ]);
  });

  it('shows the defaults for an older offer without a saved checklist', async () => {
    const user = await registerUser(app);
    const { applicationId } = await createApplicationFixture(app, user);
    // Simulate data from before the column existed.
    await app.prisma.application.update({
      where: { id: applicationId },
      data: { status: 'OFFER' },
    });
    const detail = (await req(user, 'GET', `/api/applications/${applicationId}`)).json();
    expect(detail.relocationChecklist).toHaveLength(RELOCATION_DEFAULTS.length);
  });
});
