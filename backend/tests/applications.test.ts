import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import { createTestApp, registerUser, type TestUser } from './helpers.js';

describe('applications', () => {
  let app: App;
  let user: TestUser;
  let other: TestUser;

  beforeAll(async () => {
    app = await createTestApp();
    user = await registerUser(app);
    other = await registerUser(app);
  });
  afterAll(async () => {
    await app.close();
  });

  const as = (u: TestUser) => ({ cookie: u.cookie });

  async function program(uniName: string, country: string, deadline: string | null) {
    const uni = await app.inject({
      method: 'POST',
      url: '/api/universities',
      headers: as(user),
      payload: { name: uniName, country },
    });
    const prog = await app.inject({
      method: 'POST',
      url: `/api/universities/${uni.json().id}/programs`,
      headers: as(user),
      payload: { name: `${uniName} Program`, deadline },
    });
    return { universityId: uni.json().id as string, programId: prog.json().id as string };
  }

  it('supports CRUD and status changes', async () => {
    const { programId } = await program('Lund University', 'Sweden', '2099-01-15');
    const created = await app.inject({
      method: 'POST',
      url: '/api/applications',
      headers: as(user),
      payload: { programId, applicationNumber: 'LU-123' },
    });
    expect(created.statusCode).toBe(201);
    const application = created.json();
    expect(application.status).toBe('INTERESTED');

    const applied = await app.inject({
      method: 'PATCH',
      url: `/api/applications/${application.id}`,
      headers: as(user),
      payload: { status: 'APPLIED' },
    });
    expect(applied.json().status).toBe('APPLIED');
    expect(applied.json().appliedAt).not.toBeNull();

    const offer = await app.inject({
      method: 'PATCH',
      url: `/api/applications/${application.id}`,
      headers: as(user),
      payload: { status: 'OFFER', resultNotes: 'Accepted with scholarship' },
    });
    expect(offer.json()).toMatchObject({
      status: 'OFFER',
      resultNotes: 'Accepted with scholarship',
    });

    const invalid = await app.inject({
      method: 'PATCH',
      url: `/api/applications/${application.id}`,
      headers: as(user),
      payload: { status: 'ACCEPTED' },
    });
    expect(invalid.statusCode).toBe(400);

    const detail = await app.inject({
      method: 'GET',
      url: `/api/applications/${application.id}`,
      headers: as(user),
    });
    expect(detail.json().program.university.name).toBe('Lund University');

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/api/applications/${application.id}`,
          headers: as(other),
        })
      ).statusCode,
    ).toBe(404);

    const del = await app.inject({
      method: 'DELETE',
      url: `/api/applications/${application.id}`,
      headers: as(user),
    });
    expect(del.statusCode).toBe(204);
  });

  it('cannot create an application for another user’s program', async () => {
    const { programId } = await program('Foreign U', 'Italy', null);
    const res = await app.inject({
      method: 'POST',
      url: '/api/applications',
      headers: as(other),
      payload: { programId },
    });
    expect(res.statusCode).toBe(404);
  });

  it('filters and sorts the dashboard by nearest upcoming deadline', async () => {
    const fresh = await registerUser(app);
    const make = async (
      name: string,
      country: string,
      deadline: string | null,
      status?: string,
    ) => {
      const uni = await app.inject({
        method: 'POST',
        url: '/api/universities',
        headers: as(fresh),
        payload: { name, country },
      });
      const prog = await app.inject({
        method: 'POST',
        url: `/api/universities/${uni.json().id}/programs`,
        headers: as(fresh),
        payload: { name: `${name} MSc`, deadline },
      });
      await app.inject({
        method: 'POST',
        url: '/api/applications',
        headers: as(fresh),
        payload: { programId: prog.json().id, status },
      });
      return uni.json().id as string;
    };

    await make('Later', 'Germany', '2099-12-01');
    await make('Soonest', 'France', '2099-01-01', 'PREPARING');
    await make('Past', 'Germany', '2000-01-01', 'REJECTED');
    await make('NoDeadline', 'Spain', null);
    const archivedId = await make('Archived', 'Germany', '2099-02-01');
    await app.inject({
      method: 'POST',
      url: `/api/universities/${archivedId}/archive`,
      headers: as(fresh),
    });

    const names = (res: { json: () => Array<{ program: { university: { name: string } } }> }) =>
      res.json().map((a) => a.program.university.name);

    const all = await app.inject({ method: 'GET', url: '/api/applications', headers: as(fresh) });
    expect(names(all)).toEqual(['Soonest', 'Later', 'NoDeadline', 'Past']);

    const germany = await app.inject({
      method: 'GET',
      url: '/api/applications?country=germany',
      headers: as(fresh),
    });
    expect(names(germany)).toEqual(['Later', 'Past']);

    const byStatus = await app.inject({
      method: 'GET',
      url: '/api/applications?status=PREPARING,REJECTED',
      headers: as(fresh),
    });
    expect(names(byStatus)).toEqual(['Soonest', 'Past']);

    const search = await app.inject({
      method: 'GET',
      url: '/api/applications?q=soon',
      headers: as(fresh),
    });
    expect(names(search)).toEqual(['Soonest']);

    const withArchived = await app.inject({
      method: 'GET',
      url: '/api/applications?includeArchived=true',
      headers: as(fresh),
    });
    expect(names(withArchived)).toEqual(['Soonest', 'Archived', 'Later', 'NoDeadline', 'Past']);

    const badStatus = await app.inject({
      method: 'GET',
      url: '/api/applications?status=NOPE',
      headers: as(fresh),
    });
    expect(badStatus.statusCode).toBe(400);
  });
});
