import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import { createTestApp, registerUser } from './helpers.js';

const uniqueEmail = (prefix: string) => `${prefix}-${randomUUID()}@example.com`;

describe('auth', () => {
  let app: App;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('registers a user, sets an httpOnly cookie and never returns the password hash', async () => {
    const email = uniqueEmail('Ada');
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email, password: 'super-secret-pw', name: 'Ada' },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.user).toMatchObject({ email: email.toLowerCase(), name: 'Ada' });
    expect(body.user.passwordHash).toBeUndefined();
    expect(typeof body.token).toBe('string');
    const cookie = res.cookies.find((c) => c.name === 'unitracker_token');
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe('Lax');
  });

  it('rejects duplicate emails', async () => {
    const payload = { email: uniqueEmail('dup'), password: 'super-secret-pw', name: 'Dup' };
    await app.inject({ method: 'POST', url: '/api/auth/register', payload });
    const res = await app.inject({ method: 'POST', url: '/api/auth/register', payload });
    expect(res.statusCode).toBe(409);
  });

  it('validates registration input', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'not-an-email', password: 'short', name: '' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('VALIDATION_ERROR');
  });

  it('logs in with correct credentials and rejects wrong ones', async () => {
    const email = uniqueEmail('login');
    await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email, password: 'super-secret-pw', name: 'Login' },
    });
    const ok = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: email.toUpperCase(), password: 'super-secret-pw' },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.cookies.some((c) => c.name === 'unitracker_token')).toBe(true);

    const bad = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email, password: 'wrong-password' },
    });
    expect(bad.statusCode).toBe(401);

    const unknown = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: uniqueEmail('nobody'), password: 'whatever-pw' },
    });
    expect(unknown.statusCode).toBe(401);
  });

  it('returns the current user via cookie or bearer token', async () => {
    const user = await registerUser(app, 'Me');
    const viaCookie = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: user.cookie },
    });
    expect(viaCookie.statusCode).toBe(200);
    expect(viaCookie.json().user).toMatchObject({ id: user.id, name: 'Me' });

    const viaBearer = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${user.token}` },
    });
    expect(viaBearer.statusCode).toBe(200);
  });

  it('protects routes from anonymous and forged requests', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/auth/me' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/universities' })).statusCode).toBe(401);
    const forged = await app.inject({
      method: 'GET',
      url: '/api/universities',
      headers: { authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.invalid' },
    });
    expect(forged.statusCode).toBe(401);
  });

  it('logout clears the cookie', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/auth/logout' });
    expect(res.statusCode).toBe(204);
    const cleared = res.cookies.find((c) => c.name === 'unitracker_token');
    expect(cleared?.value).toBe('');
  });

  it('exposes health and API docs', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/health' })).json()).toEqual({
      status: 'ok',
    });
    const spec = await app.inject({ method: 'GET', url: '/api/docs/json' });
    expect(spec.statusCode).toBe(200);
    expect(spec.json().paths['/api/universities/']).toBeDefined();
  });
});
