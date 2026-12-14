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
process.env.SMTP_HOST = '';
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
  const line = cookies.find((cookie: string) => cookie.startsWith('lynqq_rt='));
  assert.ok(line, 'expected a refresh cookie');
  return line.split(';')[0]!;
}

async function signup(agent = request.agent(app), email = nextEmail()) {
  const response = await agent
    .post('/api/v1/auth/signup')
    .send({ name: 'Test Person', email, password, role: 'user', phoneCountry: 'IN', phoneNumber: '9876543210' })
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
  mongod = await MongoMemoryServer.create({ instance: { dbName: 'lynqq-test' } });
  process.env.DATABASE_URL = mongod.getUri('lynqq-test');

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
      .send({ name: 'Alex Morgan', email, password, role: 'user', phoneCountry: 'IN', phoneNumber: '9876543210' })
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

  it('requires verification before issuing a session and keeps resend responses generic', async () => {
    const { env } = await import('../src/config/env.js');
    const previousRequirement = env.REQUIRE_EMAIL_VERIFICATION;
    env.REQUIRE_EMAIL_VERIFICATION = true;
    const email = nextEmail();

    try {
      const signupResponse = await request(app)
        .post('/api/v1/auth/signup')
        .send({ name: 'Alex Morgan', email, password, role: 'user', phoneCountry: 'IN', phoneNumber: '9876543210' })
        .expect(202);

      assert.deepEqual(signupResponse.body.data, {
        verificationRequired: true,
        email,
      });
      assert.equal(signupResponse.body.data.accessToken, undefined);
      assert.equal(signupResponse.headers['set-cookie'], undefined);

      const { User } = await import('../src/models/User.js');
      const { PendingSignup } = await import('../src/models/PendingSignup.js');
      assert.equal(await User.exists({ email }), null, 'no account exists before verification');
      const pending = await PendingSignup.findOne({ email }).lean();
      assert.ok(pending, 'signup should be held as a pending record');
      const initialCodeHash = pending.codeHash;

      await request(app)
        .post('/api/v1/auth/login')
        .send({ email, password })
        .expect(403);

      const cooldownResponse = await request(app)
        .post('/api/v1/auth/resend-verification')
        .send({ email })
        .expect(200);
      assert.equal(cooldownResponse.body.data.status, 'cooldown');
      assert.ok(cooldownResponse.body.data.retryAfterSeconds > 0);
      await request(app)
        .post('/api/v1/auth/resend-verification')
        .send({ email: nextEmail() })
        .expect(200)
        .expect((res) => assert.equal(res.body.data.status, 'sent'));

      const afterCooldown = await PendingSignup.findById(pending._id).lean();
      assert.equal(
        afterCooldown?.codeHash,
        initialCodeHash,
        'resends during the cooldown must not issue another code',
      );

      await PendingSignup.updateOne(
        { _id: pending._id },
        { $set: { lastSentAt: new Date(Date.now() - 61_000) } },
      );
      const sentResponse = await request(app)
        .post('/api/v1/auth/resend-verification')
        .send({ email })
        .expect(200);
      assert.equal(sentResponse.body.data.status, 'sent');
      const afterResend = await PendingSignup.findById(pending._id).lean();
      assert.notEqual(afterResend?.codeHash, initialCodeHash, 'resend issues a new code');
    } finally {
      env.REQUIRE_EMAIL_VERIFICATION = previousRequirement;
    }
  });

  it('rejects duplicate emails, weak passwords, and unknown fields', async () => {
    const email = nextEmail();
    await signup(request.agent(app), email);

    await request(app)
      .post('/api/v1/auth/signup')
      .send({ name: 'Someone', email, password, role: 'user', phoneCountry: 'IN', phoneNumber: '9876543210' })
      .expect(409);

    const weak = await request(app)
      .post('/api/v1/auth/signup')
      .send({ name: 'Someone', email: nextEmail(), password: 'abcdefgh', role: 'user', phoneCountry: 'IN', phoneNumber: '9876543210' })
      .expect(422);
    assert.equal(weak.body.error.code, 'VALIDATION_ERROR');

    await request(app)
      .post('/api/v1/auth/signup')
      .send({ name: 'Someone', email: nextEmail(), password, role: 'user', phoneCountry: 'IN', phoneNumber: '9876543210', isAdmin: true })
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

describe('auth: enforced email verification', () => {
  it('verifies a single-use email code and allows sign-in afterward', async () => {
    const { env } = await import('../src/config/env.js');
    const previousRequirement = env.REQUIRE_EMAIL_VERIFICATION;
    env.REQUIRE_EMAIL_VERIFICATION = true;
    const email = nextEmail();

    try {
      await request(app)
        .post('/api/v1/auth/signup')
        .send({ name: 'OTP Person', email, password, role: 'user', phoneCountry: 'IN', phoneNumber: '9876543210' })
        .expect(202);

      const { User } = await import('../src/models/User.js');
      const { PendingSignup } = await import('../src/models/PendingSignup.js');
      const { issuePendingVerificationCode } = await import('../src/services/auth.service.js');
      assert.equal(await User.exists({ email }), null);
      const pending = await PendingSignup.findOne({ email }).lean();
      assert.ok(pending);
      const code = await issuePendingVerificationCode(String(pending._id));
      const wrongCode = `${code[0] === '0' ? '1' : '0'}${code.slice(1)}`;

      await request(app)
        .post('/api/v1/auth/verify-email')
        .send({ email, code: 'not-a-code' })
        .expect(422);

      await request(app)
        .post('/api/v1/auth/verify-email')
        .send({ email, code: wrongCode })
        .expect(400);

      const verified = await request(app)
        .post('/api/v1/auth/verify-email')
        .send({ email, code })
        .expect(200);
      assert.equal(verified.body.data.user.emailVerified, true);
      assert.ok(verified.body.data.accessToken);
      await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${verified.body.data.accessToken}`)
        .expect(200);

      const createdUser = await User.findOne({ email }).lean();
      assert.ok(createdUser, 'the account is created only after verification');
      assert.equal(createdUser.emailVerified, true);
      assert.equal(await PendingSignup.exists({ email }), null);

      await request(app)
        .post('/api/v1/auth/verify-email')
        .send({ email, code })
        .expect(400);
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email, password })
        .expect(200);
    } finally {
      env.REQUIRE_EMAIL_VERIFICATION = previousRequirement;
    }
  });

  it('locks a code after five incorrect attempts', async () => {
    const { env } = await import('../src/config/env.js');
    const previousRequirement = env.REQUIRE_EMAIL_VERIFICATION;
    env.REQUIRE_EMAIL_VERIFICATION = true;
    const email = nextEmail();

    try {
      await request(app)
        .post('/api/v1/auth/signup')
        .send({ name: 'OTP Person', email, password, role: 'user', phoneCountry: 'IN', phoneNumber: '9876543210' })
        .expect(202);

      const { User } = await import('../src/models/User.js');
      const { PendingSignup } = await import('../src/models/PendingSignup.js');
      const { issuePendingVerificationCode } = await import('../src/services/auth.service.js');
      const pending = await PendingSignup.findOne({ email }).lean();
      assert.ok(pending);
      const code = await issuePendingVerificationCode(String(pending._id));
      const wrongCode = `${code[0] === '0' ? '1' : '0'}${code.slice(1)}`;

      for (let attempt = 0; attempt < 5; attempt += 1) {
        await request(app)
          .post('/api/v1/auth/verify-email')
          .send({ email, code: wrongCode })
          .expect(400);
      }

      await request(app)
        .post('/api/v1/auth/verify-email')
        .send({ email, code })
        .expect(400);
      assert.equal(await User.exists({ email }), null, 'no account is created by a bad code');
      const lockedPending = await PendingSignup.findOne({ email }).lean();
      assert.ok(lockedPending);
      assert.ok(lockedPending.attempts >= 5);
    } finally {
      env.REQUIRE_EMAIL_VERIFICATION = previousRequirement;
    }
  });

  it('blocks existing unverified access tokens and refresh sessions', async () => {
    const { agent, token } = await signup();
    const { env } = await import('../src/config/env.js');
    const previousRequirement = env.REQUIRE_EMAIL_VERIFICATION;
    env.REQUIRE_EMAIL_VERIFICATION = true;

    try {
      await agent
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
      await agent.post('/api/v1/auth/refresh').send({}).expect(403);
    } finally {
      env.REQUIRE_EMAIL_VERIFICATION = previousRequirement;
    }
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

describe('professional applications', () => {
  const application = {
    roleTitle: 'Head of Product',
    company: 'LYNQQ Labs',
    sector: 'Product & AI',
    experienceYears: '5–8 years',
    hourlyRate: 300,
    expertise: ['Product Strategy', 'Pricing & Packaging'],
    availabilitySlots: ['Weekday Evenings'],
    portfolioUrl: 'https://example.com/profile',
    pitch: 'I have led product teams and coached founders through multiple launches.',
  };

  it('requires both verification documents before accepting submission', async () => {
    const { agent, token } = await signup();
    const response = await agent
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${token}`)
      .field('application', JSON.stringify(application))
      .expect(422);

    assert.equal(response.body.error.code, 'VALIDATION_ERROR');
    assert.match(response.body.error.message, /government ID and proof of role/i);
    const none = await agent
      .get('/api/v1/applications/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    assert.equal(none.body.data.application, null);
  });

  it('reads the signed-in user’s persisted application and retains it if storage cleanup fails', async () => {
    const { agent, token, userId } = await signup();
    const { ProfessionalApplication } = await import('../src/models/ProfessionalApplication.js');
    await ProfessionalApplication.create({
      userId,
      ...application,
      headlineRole: 'Head of Product · LYNQQ Labs',
      documents: [
        {
          id: 'gov_id',
          label: 'Government-Issued ID',
          required: true,
          fileName: 'identity.pdf',
          fileSize: '24 KB',
          cloudinaryUrl: 'https://example.invalid/private-id',
          cloudinaryPublicId: 'test/private-id',
          cloudinaryResourceType: 'raw',
          fileFormat: 'pdf',
        },
        {
          id: 'role_proof',
          label: 'Proof of Role or Experience',
          required: true,
          fileName: 'employment.pdf',
          fileSize: '42 KB',
          cloudinaryUrl: 'https://example.invalid/private-role-proof',
          cloudinaryPublicId: 'test/private-role-proof',
          cloudinaryResourceType: 'raw',
          fileFormat: 'pdf',
        },
      ],
    });

    const auth = { Authorization: `Bearer ${token}` };
    const response = await agent.get('/api/v1/applications/me').set(auth).expect(200);
    assert.equal(response.body.data.application.roleTitle, application.roleTitle);
    assert.equal(response.body.data.application.status, 'Pending Approval');
    assert.equal(response.body.data.application.documents.length, 2);
    assert.equal(
      JSON.stringify(response.body).includes('example.invalid'),
      false,
      'private document URLs must not be exposed',
    );

    const withdraw = await agent.delete('/api/v1/applications/me').set(auth).expect(503);
    assert.equal(withdraw.body.error.code, 'SERVICE_UNAVAILABLE');
    await agent.get('/api/v1/applications/me').set(auth).expect(200);
  });
});

describe('admin API', () => {
  async function createAdminSession() {
    const { User } = await import('../src/models/User.js');
    const { signAccessToken } = await import('../src/services/token.service.js');
    const admin = await User.create({
      name: 'LYNQQ Admin',
      email: nextEmail(),
      provider: 'email',
      role: 'admin',
      emailVerified: true,
    });
    const token = await signAccessToken({
      userId: String(admin._id),
      role: 'admin',
      tokenVersion: admin.tokenVersion,
    });
    return { token, userId: String(admin._id) };
  }

  it('protects the dashboard APIs from anonymous and regular user accounts', async () => {
    await request(app).get('/api/v1/admin/overview').expect(401);
    const { token } = await signup();
    await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
  });

  it('rejects access tokens issued before an account role change', async () => {
    const { token, userId } = await signup();
    const { User } = await import('../src/models/User.js');
    await User.updateOne({ _id: userId }, { $set: { role: 'admin' } });

    await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', `Bearer ${token}`)
      .expect(401);
  });

  it('returns paginated account details only to admins', async () => {
    const { token } = await createAdminSession();
    const auth = { Authorization: `Bearer ${token}` };

    const overview = await request(app).get('/api/v1/admin/overview').set(auth).expect(200);
    assert.ok(overview.body.data.userCount > 0);

    const users = await request(app).get('/api/v1/admin/users?page=1&limit=10').set(auth).expect(200);
    assert.equal(users.body.data.page, 1);
    assert.equal(users.body.data.limit, 10);
    assert.ok(users.body.data.items.some((user: { role: string }) => user.role === 'admin'));
    assert.equal(JSON.stringify(users.body).includes('passwordHash'), false);
  });

  it('approves an application and promotes its applicant to mentor', async () => {
    const { token, userId: reviewerId } = await createAdminSession();
    const { userId: applicantId } = await signup();
    const { ProfessionalApplication } = await import('../src/models/ProfessionalApplication.js');
    const application = await ProfessionalApplication.create({
      userId: applicantId,
      roleTitle: 'Head of Product',
      company: 'LYNQQ Labs',
      headlineRole: 'Head of Product · LYNQQ Labs',
      sector: 'Product & AI',
      experienceYears: '5–8 years',
      hourlyRate: 300,
      expertise: ['Product Strategy'],
      availabilitySlots: ['Weekday Evenings'],
      portfolioUrl: '',
      pitch: 'I have led product teams and coached founders through multiple launches.',
      documents: [
        {
          id: 'gov_id',
          label: 'Government-Issued ID',
          required: true,
          fileName: 'identity.pdf',
          fileSize: '24 KB',
          cloudinaryUrl: 'https://example.invalid/private-id',
          cloudinaryPublicId: 'test/private-id',
          cloudinaryResourceType: 'raw',
          fileFormat: 'pdf',
        },
        {
          id: 'role_proof',
          label: 'Proof of Role or Experience',
          required: true,
          fileName: 'employment.pdf',
          fileSize: '42 KB',
          cloudinaryUrl: 'https://example.invalid/private-role-proof',
          cloudinaryPublicId: 'test/private-role-proof',
          cloudinaryResourceType: 'raw',
          fileFormat: 'pdf',
        },
      ],
    });

    const auth = { Authorization: `Bearer ${token}` };
    const list = await request(app).get('/api/v1/admin/applications').set(auth).expect(200);
    const listed = list.body.data.items.find(
      (item: { id: string }) => item.id === String(application._id),
    );
    assert.equal(listed.applicant.id, applicantId);
    assert.equal(JSON.stringify(listed).includes('example.invalid'), false);

    const reviewed = await request(app)
      .patch(`/api/v1/admin/applications/${application._id}`)
      .set(auth)
      .send({ status: 'Approved' })
      .expect(200);
    assert.equal(reviewed.body.data.application.status, 'Approved');
    assert.ok(reviewed.body.data.application.reviewedAt);

    const { User } = await import('../src/models/User.js');
    const applicant = await User.findById(applicantId).lean();
    assert.equal(applicant?.role, 'mentor');
    assert.equal(applicant?.tokenVersion, 1);
    assert.notEqual(reviewerId, applicantId);

    await request(app)
      .patch(`/api/v1/admin/applications/${application._id}`)
      .set(auth)
      .send({ status: 'Rejected' })
      .expect(409);
  });
});


