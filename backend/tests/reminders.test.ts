import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import { buildReminderMessage, dueInterval, localDayAndHour } from '../src/services/reminders.js';
import {
  createTestApp,
  fakeBotToken,
  FakeTelegram,
  randomChatId,
  registerUser,
  type TestUser,
} from './helpers.js';

/** 10:00 UTC on 1 March 2030 — after the default 09:00 send hour. */
const NOW = new Date('2030-03-01T10:00:00Z');
const at = (iso: string) => new Date(iso);

describe('dueInterval', () => {
  const days = [14, 7, 3, 1];
  it.each([
    [14, 14],
    [10, 14],
    [7, 7],
    [5, 7],
    [3, 3],
    [1, 1],
    [0, 1],
    [15, null],
    [-1, null],
  ])('%i days left → interval %s', (left, expected) => {
    expect(dueInterval(left, days)).toBe(expected);
  });
});

describe('localDayAndHour', () => {
  it('uses the user timezone for the calendar day and hour', () => {
    const t = at('2030-03-01T00:30:00Z');
    expect(localDayAndHour(t, 'UTC')).toEqual({ dayUtc: Date.UTC(2030, 2, 1), hour: 0 });
    expect(localDayAndHour(t, 'Asia/Tokyo')).toEqual({ dayUtc: Date.UTC(2030, 2, 1), hour: 9 });
    expect(localDayAndHour(t, 'America/New_York')).toEqual({
      dayUtc: Date.UTC(2030, 1, 28),
      hour: 19,
    });
    expect(localDayAndHour(t, 'Not/AZone')).toEqual({ dayUtc: Date.UTC(2030, 2, 1), hour: 0 });
  });
});

describe('buildReminderMessage', () => {
  it('escapes user-provided text', () => {
    const html = buildReminderMessage({
      daysLeft: 1,
      deadlineDay: Date.UTC(2030, 2, 2),
      university: 'A&M <script>',
      program: 'MSc <b>',
      degree: 'MASTER',
      status: 'PREPARING',
    });
    expect(html).toContain('Deadline is tomorrow');
    expect(html).toContain('A&amp;M &lt;script&gt;');
    expect(html).toContain('MSc &lt;b&gt; (Master)');
    expect(html).toContain('Sat, 2 Mar 2030');
  });
});

describe('runReminderCheck', () => {
  let app: App;
  let telegram: FakeTelegram;

  beforeAll(async () => {
    telegram = new FakeTelegram();
    app = await createTestApp({ telegram });
  });
  afterAll(async () => {
    await app.close();
  });

  /** A user with Telegram enabled and a private chat id. */
  async function setupUser(settings: { reminderDays?: number[]; timezone?: string } = {}) {
    const user = await registerUser(app);
    const chatId = randomChatId();
    const res = await app.inject({
      method: 'PUT',
      url: '/api/settings/notifications',
      headers: { cookie: user.cookie },
      payload: {
        telegramEnabled: true,
        telegramBotToken: fakeBotToken(),
        telegramChatId: chatId,
        ...settings,
      },
    });
    expect(res.statusCode).toBe(200);
    return { user, chatId };
  }

  async function addApplication(
    user: TestUser,
    opts: { deadline: string | null; status?: string; archived?: boolean; university?: string },
  ) {
    const headers = { cookie: user.cookie };
    const uni = await app.inject({
      method: 'POST',
      url: '/api/universities',
      headers,
      payload: { name: opts.university ?? 'ETH Zürich' },
    });
    const universityId = uni.json().id as string;
    const program = await app.inject({
      method: 'POST',
      url: `/api/universities/${universityId}/programs`,
      headers,
      payload: { name: 'MSc Computer Science', degree: 'MASTER', deadline: opts.deadline },
    });
    const application = await app.inject({
      method: 'POST',
      url: '/api/applications',
      headers,
      payload: { programId: program.json().id, status: opts.status ?? 'PREPARING' },
    });
    if (opts.archived) {
      await app.inject({
        method: 'POST',
        url: `/api/universities/${universityId}/archive`,
        headers,
      });
    }
    return {
      universityId,
      programId: program.json().id as string,
      applicationId: application.json().id as string,
    };
  }

  const run = (user: TestUser, now: Date) => app.runReminders({ now, userIds: [user.id] });

  it('sends a reminder on the configured day, exactly once', async () => {
    const { user, chatId } = await setupUser();
    const { applicationId } = await addApplication(user, {
      deadline: '2030-03-08',
      university: 'TU Munich',
    });

    const first = await run(user, NOW);
    expect(first).toMatchObject({ sent: 1, failed: 0 });
    const [message] = telegram.to(chatId);
    expect(message!.html).toContain('Deadline in 7 days');
    expect(message!.html).toContain('TU Munich');
    expect(message!.html).toContain('MSc Computer Science (Master)');
    expect(message!.html).toContain('Status: Preparing');
    expect(message!.html).toContain('Fri, 8 Mar 2030');

    // Restarts / later ticks on the same day do not resend.
    expect((await run(user, at('2030-03-01T15:00:00Z'))).sent).toBe(0);
    expect((await run(user, at('2030-03-02T10:00:00Z'))).sent).toBe(0);
    expect(telegram.to(chatId)).toHaveLength(1);

    const logs = await app.prisma.notificationLog.findMany({ where: { userId: user.id } });
    expect(logs).toMatchObject([
      { entityType: 'APPLICATION', entityId: applicationId, daysBefore: 7 },
    ]);
  });

  it('catches up once instead of sending a burst, then continues with later intervals', async () => {
    const { user, chatId } = await setupUser();
    await addApplication(user, { deadline: '2030-03-06' }); // 5 days left: 14 and 7 already passed

    expect((await run(user, NOW)).sent).toBe(1);
    expect(telegram.to(chatId)[0]!.html).toContain('Deadline in 5 days');

    expect((await run(user, at('2030-03-02T10:00:00Z'))).sent).toBe(0); // 4 days: still the 7-day interval
    expect((await run(user, at('2030-03-03T10:00:00Z'))).sent).toBe(1); // 3 days
    expect((await run(user, at('2030-03-05T10:00:00Z'))).sent).toBe(1); // 1 day
    expect((await run(user, at('2030-03-06T10:00:00Z'))).sent).toBe(0); // due today, 1-day already sent
    expect((await run(user, at('2030-03-07T10:00:00Z'))).sent).toBe(0); // past deadline
    expect(telegram.to(chatId).map((m) => m.html.split('\n')[0])).toEqual([
      '⏰ <b>Deadline in 5 days</b>',
      '⏰ <b>Deadline in 3 days</b>',
      '⏰ <b>Deadline is tomorrow</b>',
    ]);
  });

  it('waits for the send hour in the user timezone and counts days locally', async () => {
    const { user, chatId } = await setupUser({ timezone: 'Asia/Tokyo', reminderDays: [1] });
    await addApplication(user, { deadline: '2030-03-02' });

    // 08:30 in Tokyo — too early.
    expect((await run(user, at('2030-02-28T23:30:00Z'))).sent).toBe(0);
    // 09:30 on 1 March in Tokyo (still 28 Feb … 00:30 UTC) → deadline is tomorrow locally.
    expect((await run(user, at('2030-03-01T00:30:00Z'))).sent).toBe(1);
    expect(telegram.to(chatId)[0]!.html).toContain('Deadline is tomorrow');
  });

  it('skips offers, rejections, archived universities and far-away deadlines', async () => {
    const { user, chatId } = await setupUser();
    await addApplication(user, { deadline: '2030-03-04', status: 'OFFER' });
    await addApplication(user, { deadline: '2030-03-04', status: 'REJECTED' });
    await addApplication(user, { deadline: '2030-03-04', archived: true });
    await addApplication(user, { deadline: '2030-04-30' });
    await addApplication(user, { deadline: '2030-02-20' });
    await addApplication(user, { deadline: null });
    await addApplication(user, {
      deadline: '2030-03-04',
      status: 'WAITLISTED',
      university: 'Included U',
    });

    expect((await run(user, NOW)).sent).toBe(1);
    expect(telegram.to(chatId)[0]!.html).toContain('Included U');
  });

  it('does nothing for users with notifications disabled', async () => {
    const { user, chatId } = await setupUser();
    await addApplication(user, { deadline: '2030-03-02' });
    await app.inject({
      method: 'PUT',
      url: '/api/settings/notifications',
      headers: { cookie: user.cookie },
      payload: { telegramEnabled: false },
    });
    expect(await run(user, NOW)).toMatchObject({ usersChecked: 0, sent: 0 });
    expect(telegram.to(chatId)).toHaveLength(0);
  });

  it('retries a failed send on the next run and stops early on permanent errors', async () => {
    const { user, chatId } = await setupUser();
    await addApplication(user, { deadline: '2030-03-02' });
    await addApplication(user, { deadline: '2030-03-04' });

    telegram.nextResults.push({ ok: false, code: 'BOT_BLOCKED', description: 'Forbidden' });
    expect(await run(user, NOW)).toMatchObject({ sent: 0, failed: 1 }); // second one not attempted
    expect(await app.prisma.notificationLog.count({ where: { userId: user.id } })).toBe(0);

    expect((await run(user, at('2030-03-01T11:00:00Z'))).sent).toBe(2);
    expect(telegram.to(chatId)).toHaveLength(2);
  });

  it('reminds again after the program deadline is moved', async () => {
    const { user, chatId } = await setupUser({ reminderDays: [7] });
    const { programId } = await addApplication(user, { deadline: '2030-03-05' });
    expect((await run(user, NOW)).sent).toBe(1);

    await app.inject({
      method: 'PATCH',
      url: `/api/programs/${programId}`,
      headers: { cookie: user.cookie },
      payload: { deadline: '2030-03-07' },
    });
    expect((await run(user, at('2030-03-01T12:00:00Z'))).sent).toBe(1);
    expect(telegram.to(chatId)[1]!.html).toContain('Deadline in 6 days');
  });
});
