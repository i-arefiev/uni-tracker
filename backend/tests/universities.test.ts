import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import { createTestApp, registerUser, type TestUser } from './helpers.js';

describe('universities & programs', () => {
  let app: App;
  let user: TestUser;
  let other: TestUser;

  beforeAll(async () => {
    app = await createTestApp();
    user = await registerUser(app, 'Owner');
    other = await registerUser(app, 'Intruder');
  });
  afterAll(async () => {
    await app.close();
  });

  const as = (u: TestUser) => ({ cookie: u.cookie });

  it('supports full CRUD, archive and unarchive', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/universities',
      headers: as(user),
      payload: {
        name: 'ETH Zürich',
        country: 'Switzerland',
        city: 'Zürich',
        websiteUrl: 'https://ethz.ch',
        priority: 'HIGH',
        notes: '# Notes\n\n- strong CS',
      },
    });
    expect(created.statusCode).toBe(201);
    const uni = created.json();
    expect(uni).toMatchObject({ name: 'ETH Zürich', priority: 'HIGH', isArchived: false });

    const list = await app.inject({ method: 'GET', url: '/api/universities', headers: as(user) });
    expect(list.json()).toHaveLength(1);
    expect(list.json()[0]).toMatchObject({ programCount: 0, applicationCount: 0 });

    const updated = await app.inject({
      method: 'PATCH',
      url: `/api/universities/${uni.id}`,
      headers: as(user),
      payload: { notes: 'Updated **notes**', city: '' },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({ notes: 'Updated **notes**', city: null });

    const archived = await app.inject({
      method: 'POST',
      url: `/api/universities/${uni.id}/archive`,
      headers: as(user),
    });
    expect(archived.json().isArchived).toBe(true);
    const active = await app.inject({ method: 'GET', url: '/api/universities', headers: as(user) });
    expect(active.json()).toHaveLength(0);
    const archivedList = await app.inject({
      method: 'GET',
      url: '/api/universities?archived=true',
      headers: as(user),
    });
    expect(archivedList.json()).toHaveLength(1);

    const restored = await app.inject({
      method: 'POST',
      url: `/api/universities/${uni.id}/unarchive`,
      headers: as(user),
    });
    expect(restored.json().isArchived).toBe(false);

    const del = await app.inject({
      method: 'DELETE',
      url: `/api/universities/${uni.id}`,
      headers: as(user),
    });
    expect(del.statusCode).toBe(204);
    const gone = await app.inject({
      method: 'GET',
      url: `/api/universities/${uni.id}`,
      headers: as(user),
    });
    expect(gone.statusCode).toBe(404);
  });

  it('rejects unsafe URLs', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/universities',
      headers: as(user),
      payload: { name: 'Evil U', websiteUrl: 'javascript:alert(1)' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('isolates data between users', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/universities',
      headers: as(user),
      payload: { name: 'Private University' },
    });
    const id = created.json().id;

    const list = await app.inject({ method: 'GET', url: '/api/universities', headers: as(other) });
    expect(list.json().find((u: { id: string }) => u.id === id)).toBeUndefined();
    for (const [method, url] of [
      ['GET', `/api/universities/${id}`],
      ['PATCH', `/api/universities/${id}`],
      ['DELETE', `/api/universities/${id}`],
      ['POST', `/api/universities/${id}/programs`],
    ] as const) {
      const res = await app.inject({
        method,
        url,
        headers: as(other),
        payload: method === 'GET' || method === 'DELETE' ? undefined : { name: 'Hijack' },
      });
      expect(res.statusCode, `${method} ${url}`).toBe(404);
    }
  });

  it('manages programs with a required-documents checklist', async () => {
    const uni = (
      await app.inject({
        method: 'POST',
        url: '/api/universities',
        headers: as(user),
        payload: { name: 'University of Amsterdam', country: 'Netherlands' },
      })
    ).json();

    const created = await app.inject({
      method: 'POST',
      url: `/api/universities/${uni.id}/programs`,
      headers: as(user),
      payload: {
        name: 'MSc Artificial Intelligence',
        degree: 'MASTER',
        language: 'English',
        tuitionInfo: '€2,530 / year (EU)',
        openDate: '2099-10-01',
        deadline: '2100-01-15',
        requiredDocs: [{ title: 'CV' }, { title: 'Transcript', completed: true }],
      },
    });
    expect(created.statusCode).toBe(201);
    const program = created.json();
    expect(program.requiredDocs).toHaveLength(2);
    expect(program.requiredDocs[0]).toMatchObject({ title: 'CV', completed: false });
    expect(typeof program.requiredDocs[0].id).toBe('string');
    expect(program.deadline).toBe('2100-01-15T00:00:00.000Z');

    const patched = await app.inject({
      method: 'PATCH',
      url: `/api/programs/${program.id}`,
      headers: as(user),
      payload: {
        requiredDocs: program.requiredDocs.map((d: { completed: boolean }) => ({
          ...d,
          completed: true,
        })),
        deadline: null,
      },
    });
    expect(patched.statusCode).toBe(200);
    expect(patched.json().deadline).toBeNull();
    expect(patched.json().requiredDocs.every((d: { completed: boolean }) => d.completed)).toBe(
      true,
    );

    const detail = await app.inject({
      method: 'GET',
      url: `/api/universities/${uni.id}`,
      headers: as(user),
    });
    expect(detail.json().programs).toHaveLength(1);

    const foreign = await app.inject({
      method: 'PATCH',
      url: `/api/programs/${program.id}`,
      headers: as(other),
      payload: { name: 'nope' },
    });
    expect(foreign.statusCode).toBe(404);

    const del = await app.inject({
      method: 'DELETE',
      url: `/api/programs/${program.id}`,
      headers: as(user),
    });
    expect(del.statusCode).toBe(204);
  });
});
