import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import {
  type EligibilityContext,
  evaluateEligibility,
  type ProgramRequirements,
} from '../src/services/eligibility.js';
import { createApplicationFixture, createTestApp, registerUser, type TestUser } from './helpers.js';

describe('evaluateEligibility', () => {
  const now = new Date('2026-12-07T12:00:00Z');
  const program = (over: Partial<ProgramRequirements> = {}): ProgramRequirements => ({
    minGpa: null,
    minLanguageTest: null,
    minLanguageScore: null,
    deadline: null,
    ...over,
  });
  const ctx = (over: Partial<EligibilityContext> = {}): EligibilityContext => ({
    gpa: null,
    gpaScale: 4,
    scores: [],
    ...over,
  });
  const ielts = (score: number, expiry?: string) => ({
    testType: 'IELTS',
    score,
    expiryDate: expiry ? new Date(expiry) : null,
  });

  it('returns NONE when the program has no requirements', () => {
    expect(evaluateEligibility(program(), ctx({ gpa: 3 }), now)).toEqual({
      status: 'NONE',
      checks: [],
    });
    // A minimum score without a test type is ignored.
    expect(evaluateEligibility(program({ minLanguageScore: 6 }), ctx(), now).status).toBe('NONE');
  });

  it('compares GPA on the user scale', () => {
    const p = program({ minGpa: 3 });
    expect(evaluateEligibility(p, ctx({ gpa: 3 }), now).status).toBe('MEETS');
    expect(evaluateEligibility(p, ctx({ gpa: 2.9 }), now).status).toBe('BELOW');
    const missing = evaluateEligibility(p, ctx(), now);
    expect(missing.status).toBe('INCOMPLETE');
    expect(missing.checks[0]).toMatchObject({ kind: 'GPA', result: 'MISSING' });
  });

  it('does not fail a GPA requirement written on a different scale', () => {
    const r = evaluateEligibility(program({ minGpa: 85 }), ctx({ gpa: 3.8, gpaScale: 4 }), now);
    expect(r.status).toBe('INCOMPLETE');
    expect(r.checks[0]!.message).toMatch(/different scale/);
    expect(
      evaluateEligibility(program({ minGpa: 85 }), ctx({ gpa: 90, gpaScale: 100 }), now).status,
    ).toBe('MEETS');
  });

  it('uses the best valid score of the matching test, case-insensitively', () => {
    const p = program({ minLanguageTest: ' ielts ', minLanguageScore: 6.5 });
    const scores = [ielts(6), ielts(7), { testType: 'TOEFL', score: 110, expiryDate: null }];
    const r = evaluateEligibility(p, ctx({ scores }), now);
    expect(r.status).toBe('MEETS');
    expect(r.checks[0]!.message).toContain('7');
    expect(evaluateEligibility(p, ctx({ scores: [ielts(6)] }), now).status).toBe('BELOW');
    expect(evaluateEligibility(p, ctx({ scores: [scores[2]!] }), now).checks[0]!.result).toBe(
      'MISSING',
    );
  });

  it('requires the score to be valid on the deadline (or today)', () => {
    const scores = [ielts(8, '2027-03-01')];
    const req = { minLanguageTest: 'IELTS', minLanguageScore: 6.5 };
    // Expires before the deadline: fails, with the reason.
    const late = evaluateEligibility(
      program({ ...req, deadline: new Date('2027-06-01') }),
      ctx({ scores }),
      now,
    );
    expect(late.status).toBe('BELOW');
    expect(late.checks[0]!.message).toMatch(/expires 2027-03-01, before the deadline/);
    // Valid through the deadline day itself.
    expect(
      evaluateEligibility(
        program({ ...req, deadline: new Date('2027-03-01') }),
        ctx({ scores }),
        now,
      ).status,
    ).toBe('MEETS');
    // No deadline: compared with today.
    expect(evaluateEligibility(program(req), ctx({ scores }), now).status).toBe('MEETS');
    // An expired low score does not hide a valid good one, and vice versa.
    expect(
      evaluateEligibility(
        program(req),
        ctx({ scores: [ielts(9, '2025-01-01'), ielts(7, '2028-01-01')] }),
        now,
      ).status,
    ).toBe('MEETS');
  });

  it('accepts any valid score when only the test type is required', () => {
    const p = program({ minLanguageTest: 'TestDaF' });
    const scores = [{ testType: 'testdaf', score: 16, expiryDate: null }];
    expect(evaluateEligibility(p, ctx({ scores }), now).status).toBe('MEETS');
  });

  it('BELOW wins over INCOMPLETE across checks', () => {
    const p = program({ minGpa: 3, minLanguageTest: 'IELTS', minLanguageScore: 7 });
    expect(evaluateEligibility(p, ctx({ scores: [ielts(6)] }), now).status).toBe('BELOW');
    expect(evaluateEligibility(p, ctx({ scores: [ielts(7)] }), now).status).toBe('INCOMPLETE');
    expect(evaluateEligibility(p, ctx({ gpa: 3.2, scores: [ielts(7)] }), now).status).toBe('MEETS');
  });
});

describe('profile API and eligibility in responses', () => {
  let app: App;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });
  const as = (u: TestUser) => ({ cookie: u.cookie });

  it('returns defaults before the first save and upserts the profile', async () => {
    const user = await registerUser(app);
    const empty = await app.inject({ method: 'GET', url: '/api/profile', headers: as(user) });
    expect(empty.json()).toEqual({ gpa: null, gpaScale: 4, notes: null, testScores: [] });

    const put = await app.inject({
      method: 'PUT',
      url: '/api/profile',
      headers: as(user),
      payload: { gpa: 3.6, gpaScale: 4, notes: 'BSc CS' },
    });
    expect(put.statusCode).toBe(200);
    expect(put.json()).toMatchObject({ gpa: 3.6, gpaScale: 4, notes: 'BSc CS' });

    // Partial update keeps the other fields; GPA above the scale is rejected.
    const partial = await app.inject({
      method: 'PUT',
      url: '/api/profile',
      headers: as(user),
      payload: { notes: '' },
    });
    expect(partial.json()).toMatchObject({ gpa: 3.6, gpaScale: 4, notes: null });
    const bad = await app.inject({
      method: 'PUT',
      url: '/api/profile',
      headers: as(user),
      payload: { gpaScale: 3 },
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().code).toBe('GPA_ABOVE_SCALE');
  });

  it('creates, updates and deletes test scores, scoped to the user', async () => {
    const user = await registerUser(app);
    const other = await registerUser(app);
    const created = await app.inject({
      method: 'POST',
      url: '/api/profile/test-scores',
      headers: as(user),
      payload: {
        testType: 'IELTS',
        score: 7,
        subscores: { Listening: 7.5, Reading: 7, Writing: 6.5, Speaking: 7 },
        testDate: '2026-01-10',
        expiryDate: '2028-01-10',
        institutionCodeNotes: 'Sent to TUM',
      },
    });
    expect(created.statusCode).toBe(201);
    const id = created.json().id;
    expect(created.json().subscores).toEqual({
      Listening: 7.5,
      Reading: 7,
      Writing: 6.5,
      Speaking: 7,
    });

    const updated = await app.inject({
      method: 'PATCH',
      url: `/api/profile/test-scores/${id}`,
      headers: as(user),
      payload: { score: 7.5, subscores: null },
    });
    expect(updated.json()).toMatchObject({ score: 7.5, subscores: null, testType: 'IELTS' });

    const badDates = await app.inject({
      method: 'PATCH',
      url: `/api/profile/test-scores/${id}`,
      headers: as(user),
      payload: { expiryDate: '2025-01-01' },
    });
    expect(badDates.json().code).toBe('INVALID_DATES');

    for (const method of ['PATCH', 'DELETE'] as const) {
      const res = await app.inject({
        method,
        url: `/api/profile/test-scores/${id}`,
        headers: as(other),
        ...(method === 'PATCH' ? { payload: { score: 1 } } : {}),
      });
      expect(res.statusCode).toBe(404);
    }
    const otherView = await app.inject({ method: 'GET', url: '/api/profile', headers: as(other) });
    expect(otherView.json().testScores).toEqual([]);

    const del = await app.inject({
      method: 'DELETE',
      url: `/api/profile/test-scores/${id}`,
      headers: as(user),
    });
    expect(del.statusCode).toBe(204);
  });

  it('attaches eligibility to programs and applications', async () => {
    const user = await registerUser(app);
    const { universityId, programId, applicationId } = await createApplicationFixture(app, user);
    const setReq = await app.inject({
      method: 'PATCH',
      url: `/api/programs/${programId}`,
      headers: as(user),
      payload: { minGpa: 3, minLanguageTest: 'IELTS', minLanguageScore: 6.5 },
    });
    expect(setReq.json()).toMatchObject({ minGpa: 3, minLanguageTest: 'IELTS' });

    const statusEverywhere = async () => {
      const [uni, list, prog, appl] = await Promise.all(
        [
          `/api/universities/${universityId}`,
          `/api/universities/${universityId}/programs`,
          `/api/programs/${programId}`,
          `/api/applications/${applicationId}`,
        ].map((url) => app.inject({ method: 'GET', url, headers: as(user) })),
      );
      return [
        uni!.json().programs[0].eligibility.status,
        list!.json()[0].eligibility.status,
        prog!.json().eligibility.status,
        appl!.json().eligibility.status,
      ];
    };

    expect(await statusEverywhere()).toEqual(Array(4).fill('INCOMPLETE'));

    await app.inject({
      method: 'PUT',
      url: '/api/profile',
      headers: as(user),
      payload: { gpa: 3.4 },
    });
    await app.inject({
      method: 'POST',
      url: '/api/profile/test-scores',
      headers: as(user),
      payload: { testType: 'ielts', score: 6 },
    });
    expect(await statusEverywhere()).toEqual(Array(4).fill('BELOW'));

    await app.inject({
      method: 'POST',
      url: '/api/profile/test-scores',
      headers: as(user),
      payload: { testType: 'IELTS', score: 7 },
    });
    expect(await statusEverywhere()).toEqual(Array(4).fill('MEETS'));

    // Clearing the requirements removes the badge.
    await app.inject({
      method: 'PATCH',
      url: `/api/programs/${programId}`,
      headers: as(user),
      payload: { minGpa: null, minLanguageTest: '' },
    });
    expect(await statusEverywhere()).toEqual(Array(4).fill('NONE'));
  });

  it('validates input', async () => {
    const user = await registerUser(app);
    const res = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/api/profile/test-scores',
        headers: as(user),
        payload: { testType: '', score: 7 },
      }),
      app.inject({
        method: 'POST',
        url: '/api/profile/test-scores',
        headers: as(user),
        payload: { testType: 'GRE', score: -1 },
      }),
      app.inject({ method: 'PUT', url: '/api/profile', headers: as(user), payload: { gpa: -2 } }),
      app.inject({ method: 'GET', url: '/api/profile' }),
    ]);
    expect(res.map((r) => r.statusCode)).toEqual([400, 400, 400, 401]);
  });
});
