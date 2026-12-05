import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { isTestDatabaseReachable, resetDatabase } from './helpers/db.js';

describe('Auth & Setup API integration', async () => {
  const dbReady = await isTestDatabaseReachable();
  const app = createApp({ authRateLimitMax: 20 });

  beforeAll(async () => {
    if (!dbReady) {
      throw new Error('PostgreSQL 17 test database is not reachable. Check DATABASE_URL / TEST_DATABASE_URL.');
    }
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  it('GET /api/health returns connected status without secrets', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('connected');
    expect(JSON.stringify(res.body)).not.toContain('postgresql://');
  });

  it('rejects unauthenticated requests to private routes', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('allows one-time setup, locks subsequent setup, supports login/me/logout and CSRF protection', async () => {
    const statusBefore = await request(app).get('/api/auth/setup-status');
    expect(statusBefore.status).toBe(200);
    expect(statusBefore.body.setupAvailable).toBe(true);

    const setupRes = await request(app).post('/api/auth/setup').send({
      email: 'owner@example.com',
      displayName: 'Owner',
      password: 'StrongPassword123!',
    });
    expect(setupRes.status).toBe(201);
    expect(setupRes.body.user.email).toBe('owner@example.com');
    expect(setupRes.body.user.passwordHash).toBeUndefined();
    expect(setupRes.body.csrfToken).toBeTypeOf('string');
    expect(setupRes.headers['set-cookie']).toBeDefined();

    // Verify 14 default categories seeded
    const catCount = await prisma.category.count();
    expect(catCount).toBe(14);

    // Second setup attempt must be rejected
    const secondSetup = await request(app).post('/api/auth/setup').send({
      email: 'attacker@example.com',
      displayName: 'Attacker',
      password: 'AnotherPassword123!',
    });
    expect(secondSetup.status).toBe(409);

    const statusAfter = await request(app).get('/api/auth/setup-status');
    expect(statusAfter.body.setupAvailable).toBe(false);

    // Login using cookie jar
    const agent = request.agent(app);
    const loginRes = await agent.post('/api/auth/login').send({
      email: 'owner@example.com',
      password: 'StrongPassword123!',
    });
    expect(loginRes.status).toBe(200);
    const csrf = loginRes.body.csrfToken as string;

    const meRes = await agent.get('/api/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe('owner@example.com');

    // Logout without CSRF token fails
    const logoutNoCsrf = await agent.post('/api/auth/logout');
    expect(logoutNoCsrf.status).toBe(403);

    // Logout with CSRF token revokes session
    const logoutOk = await agent.post('/api/auth/logout').set('X-CSRF-Token', csrf);
    expect(logoutOk.status).toBe(200);

    const meAfterLogout = await agent.get('/api/auth/me');
    expect(meAfterLogout.status).toBe(401);
  });

  it('rate limits repeated login attempts', async () => {
    const limitedApp = createApp({ authRateLimitMax: 3 });
    for (let i = 0; i < 3; i++) {
      const r = await request(limitedApp).post('/api/auth/login').send({
        email: 'owner@example.com',
        password: 'wrong-password',
      });
      expect(r.status).toBe(401);
    }
    const blocked = await request(limitedApp).post('/api/auth/login').send({
      email: 'owner@example.com',
      password: 'wrong-password',
    });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
  });
});
