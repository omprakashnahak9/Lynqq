import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { Express } from 'express';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request, { type Response } from 'supertest';

process.env.NODE_ENV = 'test';
process.env.ACCESS_TOKEN_SECRET = 'test-secret-that-is-at-least-32-bytes-long!!';
process.env.COOKIE_SECURE = 'false';
process.env.COOKIE_SAMESITE = 'lax';
process.env.BCRYPT_COST = '10';
process.env.LOG_LEVEL = 'silent';
process.env.REQUIRE_EMAIL_VERIFICATION = 'false';
process.env.FRONTEND_URL = 'http://localhost:3000';
// Keep the suite offline: an unset Cloudinary config makes the avatar endpoint
// return 503 instead of attempting a real upload.
process.env.CLOUDINARY_CLOUD_NAME = '';
process.env.CLOUDINARY_API_KEY = '';
process.env.CLOUDINARY_API_SECRET = '';

let mongod: MongoMemoryServer;
let app: Express;
let disconnect: () => Promise<void>;

const password = 'TestPass123';
let counter = 0;
function nextEmail(): string {
  counter += 1;
  return `person.${Date.now()}.${counter}@example.com`;
}

function refreshCookieFrom(response: Response): string {
  const header = response.headers['set-cookie'];
  const cookies = Array.isArray(header) ? header : header ? [header] : [];
  const line = cookies.find((cookie: string) => cookie.startsWith('link_rt='));
  assert.ok(line, 'expected a refresh cookie');
  return line.split(';')[0]!;
}

async function signup(agent = request.agent(app), email = nextEmail()) {
  const response = await agent
    .post('/api/v1/auth/signup')
    .send({ name: 'Test Person', email, password, role: 'user' })
    .expect(201);

  return {
    agent,
    email,
    token: response.body.data.accessToken as string,
    userId: response.body.data.user.id as string,
    cookie: refreshCookieFrom(response),
  };
}

before(async () => {
  mongod = await MongoMemoryServer.create({ instance: { dbName: 'link-test' } });
  process.env.DATABASE_URL = mongod.getUri('link-test');

  const database = await import('../src/config/database.js');
  const { createApp } = await import('../src/app.js');

  await database.connectDatabase(process.env.DATABASE_URL);
  app = createApp();
  disconnect = database.disconnectDatabase;
});

after(async () => {
  await disconnect();
  await mongod.stop();
});

describe('auth: signup', () => {
  it('creates an account and starts a session', async () => {
    const agent = request.agent(app);
    const email = nextEmail();

    const response = await agent
      .post('/api/v1/auth/signup')
      .send({ name: 'Alex Morgan', email, password, role: 'user' })
      .expect(201);

    assert.equal(response.body.data.user.email, email);
    assert.equal(response.body.data.user.role, 'user');
    assert.equal(response.body.data.user.emailVerified, false);
    assert.equal(typeof response.body.data.accessToken, 'string');
    assert.equal(response.body.data.refreshToken, undefined, 'refresh token must not be in the body');

    const me = await agent
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${response.body.data.accessToken}`)
      .expect(200);

    assert.equal(me.body.data.user.email, email);
  });

  it('rejects duplicate emails, weak passwords, and unknown fields', async () => {
    const email = nextEmail();
    await signup(request.agent(app), email);

    await request(app)
      .post('/api/v1/auth/signup')
      .send({ name: 'Someone', email, password, role: 'user' })
      .expect(409);

    const weak = await request(app)
      .post('/api/v1/auth/signup')
      .send({ name: 'Someone', email: nextEmail(), password: 'abcdefgh', role: 'user' })
      .expect(422);
    assert.equal(weak.body.error.code, 'VALIDATION_ERROR');

    await request(app)
      .post('/api/v1/auth/signup')
      .send({ name: 'Someone', email: nextEmail(), password, role: 'user', isAdmin: true })
      .expect(422);

    await request(app)
      .post('/api/v1/auth/signup')
      .send({ name: 'Someone', email: nextEmail(), password, role: 'admin' })
      .expect(422);
  });

  it('rejects NoSQL operator injection', async () => {
    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: { $gt: '' }, password: 'whatever' })
      .expect(400);

    assert.equal(response.body.error.code, 'VALIDATION_ERROR');
  });
});

describe('auth: login', () => {
  it('returns a generic error for a wrong password', async () => {
    const { email } = await signup();

    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'WrongPass123' })
      .expect(401);

    assert.equal(response.body.error.message, 'Incorrect email or password.');
  });

  it('logs in with a normalized email', async () => {
    const { email } = await signup();

    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: email.toUpperCase(), password })
      .expect(200);

    assert.equal(response.body.data.user.email, email);
  });

  it('locks the account after repeated failures', async () => {
    const { email } = await signup();

    for (let attempt = 0; attempt < 10; attempt += 1) {
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email, password: 'WrongPass123' })
        .expect(401);
    }

    const locked = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(423);

    assert.equal(locked.body.error.code, 'ACCOUNT_LOCKED');
  });
});

describe('auth: refresh rotation', () => {
  it('rotates the cookie and revokes the family on reuse', async () => {
    const { agent, cookie } = await signup();

    const rotated = await agent.post('/api/v1/auth/refresh').send({}).expect(200);
    assert.equal(typeof rotated.body.data.accessToken, 'string');
    const rotatedCookie = refreshCookieFrom(rotated);
    assert.notEqual(rotatedCookie, cookie);

    // Replaying the old token must fail...
    await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie)
      .send({})
      .expect(401);

    // ...and revoke the whole family, including the newest token.
    await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', rotatedCookie)
      .send({})
      .expect(401);
  });

  it('revokes the session on logout', async () => {
    const { agent, token } = await signup();

    await agent.post('/api/v1/auth/logout').set('Authorization', `Bearer ${token}`).expect(204);
    await agent.post('/api/v1/auth/refresh').send({}).expect(401);
  });
});

describe('users', () => {
  it('never exposes emails on public profiles', async () => {
    const { email, userId } = await signup();

    const response = await request(app).get(`/api/v1/users/${userId}`).expect(200);
    assert.equal(response.body.data.user.name, 'Test Person');
    assert.equal(response.body.data.user.email, undefined);
    assert.equal(JSON.stringify(response.body).includes(email), false);
  });

  it('persists onboarding answers and derives completion', async () => {
    const { agent, token } = await signup();
    const auth = { Authorization: `Bearer ${token}` };

    const partial = await agent
      .patch('/api/v1/users/me')
      .set(auth)
      .send({ industries: ['Technology & AI'] })
      .expect(200);
    assert.equal(partial.body.data.user.onboardingCompleted, false);

    const completed = await agent
      .patch('/api/v1/users/me')
      .set(auth)
      .send({
        persona: 'Student',
        industries: ['Technology & AI', 'Technology & AI', 'Education'],
        topics: ['Career Growth', 'Artificial Intelligence'],
        language: 'English',
        location: 'Bhubaneswar, India',
      })
      .expect(200);

    assert.equal(completed.body.data.user.onboardingCompleted, true);
    assert.deepEqual(completed.body.data.user.industries, ['Technology & AI', 'Education']);
    assert.deepEqual(completed.body.data.user.topics, [
      'Career Growth',
      'Artificial Intelligence',
    ]);

    const me = await agent.get('/api/v1/auth/me').set(auth).expect(200);
    assert.equal(me.body.data.user.persona, 'Student');
    assert.equal(me.body.data.user.language, 'English');
    assert.equal(me.body.data.user.location, 'Bhubaneswar, India');
  });

  it('validates avatar uploads and reports missing storage configuration', async () => {
    const { agent, token } = await signup();

    await agent
      .post('/api/v1/users/me/avatar')
      .set('Authorization', `Bearer ${token}`)
      .expect(400);

    const response = await agent
      .post('/api/v1/users/me/avatar')
      .set('Authorization', `Bearer ${token}`)
      .attach('avatar', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]), {
        filename: 'avatar.png',
        contentType: 'image/png',
      })
      .expect(503);

    assert.equal(response.body.error.code, 'SERVICE_UNAVAILABLE');
  });

  it('rejects non-image avatar uploads', async () => {
    const { agent, token } = await signup();

    const response = await agent
      .post('/api/v1/users/me/avatar')
      .set('Authorization', `Bearer ${token}`)
      .attach('avatar', Buffer.from('not an image'), {
        filename: 'notes.txt',
        contentType: 'text/plain',
      })
      .expect(422);

    assert.equal(response.body.error.code, 'VALIDATION_ERROR');
  });
});
