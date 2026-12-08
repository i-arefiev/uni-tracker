import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../src/app.js';
import {
  createApplicationFixture,
  createTestApp,
  fakeBotToken,
  FakeTelegram,
  multipart,
  randomChatId,
  registerUser,
  samplePdf,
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
const patchApp = (u: TestUser, id: string, payload: object) =>
  app.inject({ method: 'PATCH', url: `/api/applications/${id}`, headers: as(u), payload });
const feed = async (u: TestUser, id: string) =>
  (
    await app.inject({ method: 'GET', url: `/api/applications/${id}/comments`, headers: as(u) })
  ).json();

describe('status history', () => {
  it('logs every status change as a read-only system comment', async () => {
    const user = await registerUser(app);
    const { applicationId } = await createApplicationFixture(app, user);

    await patchApp(user, applicationId, { status: 'PREPARING' });
    await patchApp(user, applicationId, { status: 'PREPARING', applicationNumber: 'X-1' }); // no change
    await patchApp(user, applicationId, { status: 'APPLIED' });
    await patchApp(user, applicationId, { resultNotes: 'n/a' }); // status untouched

    const comments = await feed(user, applicationId);
    expect(
      comments.map((c: { content: string; isSystem: boolean }) => [c.isSystem, c.content]),
    ).toEqual([
      [true, 'Status changed from **Interested** to **Preparing**'],
      [true, 'Status changed from **Preparing** to **Applied**'],
    ]);

    const edit = await app.inject({
      method: 'PATCH',
      url: `/api/comments/${comments[0].id}`,
      headers: as(user),
      payload: { content: 'tampered' },
    });
    expect(edit.statusCode).toBe(400);
    expect(edit.json().code).toBe('SYSTEM_COMMENT');

    const del = await app.inject({
      method: 'DELETE',
      url: `/api/comments/${comments[0].id}`,
      headers: as(user),
    });
    expect(del.statusCode).toBe(204);
  });

  it('sends a Telegram message on status change only when enabled', async () => {
    const user = await registerUser(app);
    const chatId = randomChatId();
    await app.inject({
      method: 'PUT',
      url: '/api/settings/notifications',
      headers: as(user),
      payload: { telegramEnabled: true, telegramBotToken: fakeBotToken(), telegramChatId: chatId },
    });
    const { applicationId } = await createApplicationFixture(app, user);

    await patchApp(user, applicationId, { status: 'APPLIED' });
    // notifyOnStatusChange is off by default.
    await new Promise((r) => setTimeout(r, 100));
    expect(telegram.to(chatId)).toHaveLength(0);

    await app.inject({
      method: 'PUT',
      url: '/api/settings/notifications',
      headers: as(user),
      payload: { notifyOnStatusChange: true },
    });
    await patchApp(user, applicationId, { status: 'OFFER' });
    await vi.waitFor(() => expect(telegram.to(chatId)).toHaveLength(1));
    const html = telegram.to(chatId)[0]!.html;
    expect(html).toContain('Applied → Offer');
    expect(html).toContain('TU Munich');
  });

  it('does not fail the update when Telegram fails', async () => {
    const user = await registerUser(app);
    await app.inject({
      method: 'PUT',
      url: '/api/settings/notifications',
      headers: as(user),
      payload: {
        telegramEnabled: true,
        notifyOnStatusChange: true,
        telegramBotToken: fakeBotToken(),
        telegramChatId: randomChatId(),
      },
    });
    const { applicationId } = await createApplicationFixture(app, user);
    telegram.nextResults.push({ ok: false, code: 'NETWORK', description: 'down' });
    const res = await patchApp(user, applicationId, { status: 'INTERVIEW' });
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe('INTERVIEW');
  });

  it('cleans up reminder logs when an application is deleted', async () => {
    const user = await registerUser(app);
    const { applicationId } = await createApplicationFixture(app, user);
    await app.prisma.notificationLog.create({
      data: { userId: user.id, entityType: 'APPLICATION', entityId: applicationId, daysBefore: 7 },
    });
    await app.inject({
      method: 'DELETE',
      url: `/api/applications/${applicationId}`,
      headers: as(user),
    });
    expect(await app.prisma.notificationLog.count({ where: { entityId: applicationId } })).toBe(0);
  });
});

describe('tags', () => {
  const createTag = (u: TestUser, payload: object) =>
    app.inject({ method: 'POST', url: '/api/tags', headers: as(u), payload });

  it('supports CRUD with unique names per user', async () => {
    const user = await registerUser(app);
    const res = await createTag(user, { name: 'Dream school', color: 'violet' });
    expect(res.statusCode).toBe(201);
    const tag = res.json();
    expect(tag).toMatchObject({ name: 'Dream school', color: 'violet' });

    expect((await createTag(user, { name: 'Dream school' })).statusCode).toBe(409);
    expect((await createTag(user, { name: 'x', color: 'neon' })).statusCode).toBe(400);
    // Another user may use the same name.
    expect((await createTag(await registerUser(app), { name: 'Dream school' })).statusCode).toBe(
      201,
    );

    const renamed = await app.inject({
      method: 'PATCH',
      url: `/api/tags/${tag.id}`,
      headers: as(user),
      payload: { name: 'Top choice', color: 'green' },
    });
    expect(renamed.json()).toMatchObject({ name: 'Top choice', color: 'green' });

    const list = await app.inject({ method: 'GET', url: '/api/tags', headers: as(user) });
    expect(list.json()).toEqual([
      expect.objectContaining({ name: 'Top choice', applicationCount: 0 }),
    ]);

    const del = await app.inject({
      method: 'DELETE',
      url: `/api/tags/${tag.id}`,
      headers: as(user),
    });
    expect(del.statusCode).toBe(204);
  });

  it('attaches tags to applications and filters the dashboard by them', async () => {
    const user = await registerUser(app);
    const scholarship = (await createTag(user, { name: 'Scholarship', color: 'amber' })).json();
    const safety = (await createTag(user, { name: 'Safety', color: 'green' })).json();
    const a = await createApplicationFixture(app, user);
    const b = await createApplicationFixture(app, user);
    await createApplicationFixture(app, user);

    const updated = await patchApp(user, a.applicationId, { tagIds: [scholarship.id, safety.id] });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().tags.map((t: { name: string }) => t.name)).toEqual([
      'Safety',
      'Scholarship',
    ]);
    await patchApp(user, b.applicationId, { tagIds: [safety.id] });

    const list = (tags: string) =>
      app.inject({ method: 'GET', url: `/api/applications?tags=${tags}`, headers: as(user) });
    expect((await list(scholarship.id)).json().map((x: { id: string }) => x.id)).toEqual([
      a.applicationId,
    ]);
    expect((await list(`${scholarship.id},${safety.id}`)).json()).toHaveLength(2);
    expect((await list('not-a-uuid')).statusCode).toBe(400);

    const detail = await app.inject({
      method: 'GET',
      url: `/api/applications/${a.applicationId}`,
      headers: as(user),
    });
    expect(detail.json().tags).toHaveLength(2);

    // Removing all tags.
    const cleared = await patchApp(user, a.applicationId, { tagIds: [] });
    expect(cleared.json().tags).toEqual([]);
  });

  it("rejects another user's tags", async () => {
    const user = await registerUser(app);
    const other = await registerUser(app);
    const foreign = (await createTag(other, { name: 'Theirs' })).json();
    const { applicationId } = await createApplicationFixture(app, user);
    const res = await patchApp(user, applicationId, { tagIds: [foreign.id] });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('UNKNOWN_TAG');
    expect(
      (await app.inject({ method: 'DELETE', url: `/api/tags/${foreign.id}`, headers: as(user) }))
        .statusCode,
    ).toBe(404);
  });
});

describe('global search', () => {
  it('finds universities, programs, applications, comments and files', async () => {
    const user = await registerUser(app);
    const uni = await app.inject({
      method: 'POST',
      url: '/api/universities',
      headers: as(user),
      payload: {
        name: 'Zephyr Institute',
        city: 'Oslo',
        notes: 'Great **quantum** optics lab here',
      },
    });
    const prog = await app.inject({
      method: 'POST',
      url: `/api/universities/${uni.json().id}/programs`,
      headers: as(user),
      payload: { name: 'MSc Quantum Engineering' },
    });
    const application = await app.inject({
      method: 'POST',
      url: '/api/applications',
      headers: as(user),
      payload: { programId: prog.json().id, applicationNumber: 'QX-2030' },
    });
    const applicationId = application.json().id;
    const body = await multipart(
      { content: 'Asked about the quantum scholarship', category: 'OTHER' },
      [{ name: 'quantum-essay.pdf', type: 'application/pdf', content: samplePdf() }],
    );
    await app.inject({
      method: 'POST',
      url: `/api/applications/${applicationId}/comments`,
      headers: { ...as(user), ...body.headers },
      payload: body.payload,
    });

    const res = await app.inject({
      method: 'GET',
      url: '/api/search?q=QUANTUM',
      headers: as(user),
    });
    expect(res.statusCode).toBe(200);
    const r = res.json();
    expect(r.universities).toEqual([
      expect.objectContaining({
        name: 'Zephyr Institute',
        snippet: expect.stringContaining('quantum optics'),
      }),
    ]);
    expect(r.programs).toEqual([
      expect.objectContaining({
        name: 'MSc Quantum Engineering',
        universityName: 'Zephyr Institute',
      }),
    ]);
    expect(r.applications).toEqual([expect.objectContaining({ id: applicationId })]);
    expect(r.comments).toEqual([
      expect.objectContaining({
        applicationId,
        snippet: expect.stringContaining('quantum scholarship'),
      }),
    ]);
    expect(r.documents).toEqual([
      expect.objectContaining({ originalName: 'quantum-essay.pdf', applicationId }),
    ]);

    const byNumber = await app.inject({
      method: 'GET',
      url: '/api/search?q=qx-20',
      headers: as(user),
    });
    expect(byNumber.json().applications).toHaveLength(1);
  });

  it("never returns another user's data and validates the query", async () => {
    const owner = await registerUser(app);
    const other = await registerUser(app);
    await app.inject({
      method: 'POST',
      url: '/api/universities',
      headers: as(owner),
      payload: { name: 'Secretive Polytechnic' },
    });
    const res = await app.inject({
      method: 'GET',
      url: '/api/search?q=Secretive',
      headers: as(other),
    });
    const r = res.json();
    expect([
      ...r.universities,
      ...r.programs,
      ...r.applications,
      ...r.comments,
      ...r.documents,
    ]).toEqual([]);

    expect(
      (await app.inject({ method: 'GET', url: '/api/search?q=a', headers: as(owner) })).statusCode,
    ).toBe(400);
    expect((await app.inject({ method: 'GET', url: '/api/search?q=abc' })).statusCode).toBe(401);
  });
});
