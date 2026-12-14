import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { Express } from 'express';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.ACCESS_TOKEN_SECRET = 'test-secret-that-is-at-least-32-bytes-long!!';
process.env.COOKIE_SECURE = 'false';
process.env.COOKIE_SAMESITE = 'lax';
process.env.BCRYPT_COST = '10';
process.env.LOG_LEVEL = 'silent';
process.env.REQUIRE_EMAIL_VERIFICATION = 'false';
process.env.FRONTEND_URL = 'http://localhost:3000';
process.env.SMTP_HOST = '';
process.env.CLOUDINARY_CLOUD_NAME = '';
process.env.CLOUDINARY_API_KEY = '';
process.env.CLOUDINARY_API_SECRET = '';
// Never launch a browser in tests.
process.env.RECORDER_ENABLED = 'false';
process.env.MEETING_JOIN_EARLY_MINUTES = '10';
process.env.MEETING_JOIN_LATE_MINUTES = '20';

let mongod: MongoMemoryServer;
let app: Express;
let disconnect: () => Promise<void>;

const password = 'TestPass123';
let counter = 0;
function nextEmail(): string {
  counter += 1;
  return `consult.${Date.now()}.${counter}@example.com`;
}

interface Session {
  agent: ReturnType<typeof request.agent>;
  email: string;
  token: string;
  userId: string;
}

async function signup(role: 'user' | 'mentor' = 'user'): Promise<Session> {
  const agent = request.agent(app);
  const email = nextEmail();
  const response = await agent
    .post('/api/v1/auth/signup')
    .send({ name: 'Consult Tester', email, password, role, phoneCountry: 'IN', phoneNumber: '9876543210' })
    .expect(201);

  return {
    agent,
    email,
    token: response.body.data.accessToken as string,
    userId: response.body.data.user.id as string,
  };
}

/** Signup starts as `user`; promote in the database then log in again so the
 * fresh access token carries the mentor role claim. */
async function createMentor(): Promise<Session> {
  const session = await signup();
  const { User } = await import('../src/models/User.js');
  await User.updateOne({ _id: session.userId }, { $set: { role: 'mentor' } }).exec();

  const login = await session.agent
    .post('/api/v1/auth/login')
    .send({ email: session.email, password })
    .expect(200);

  return { ...session, token: login.body.data.accessToken as string };
}

async function publishRate(mentorId: string, hourlyRate = 200): Promise<void> {
  const { ProfessionalApplication } = await import(
    '../src/models/ProfessionalApplication.js'
  );
  await ProfessionalApplication.create({
    userId: mentorId,
    roleTitle: 'Principal Engineer',
    company: 'LYNQQ',
    headlineRole: 'Principal Engineer at LYNQQ',
    sector: 'Product & AI',
    experienceYears: '8–12 years',
    hourlyRate,
    expertise: ['System design'],
    availabilitySlots: ['Weekday evenings'],
    portfolioUrl: '',
    pitch: 'I help teams design reliable distributed systems and grow senior engineers.',
    documents: [
      {
        id: 'gov_id',
        label: 'Government ID',
        required: true,
        fileName: 'id.pdf',
        fileSize: '10 KB',
        cloudinaryUrl: 'https://example.com/id.pdf',
        cloudinaryPublicId: 'test/id',
        cloudinaryResourceType: 'raw',
        fileFormat: 'pdf',
      },
      {
        id: 'role_proof',
        label: 'Proof of role',
        required: true,
        fileName: 'role.pdf',
        fileSize: '10 KB',
        cloudinaryUrl: 'https://example.com/role.pdf',
        cloudinaryPublicId: 'test/role',
        cloudinaryResourceType: 'raw',
        fileFormat: 'pdf',
      },
    ],
    status: 'Approved',
    submittedAt: new Date(),
    reviewedAt: new Date(),
  });
}

async function fundWallet(userId: string, balancePaise = 50_000): Promise<void> {
  const { Wallet } = await import('../src/models/Wallet.js');
  await Wallet.create({ userId, balancePaise, transactions: [] });
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

function scheduledAt(minutesFromNow: number): string {
  return new Date(Date.now() + minutesFromNow * 60 * 1000).toISOString();
}

before(async () => {
  mongod = await MongoMemoryServer.create({ instance: { dbName: 'lynqq-consult-test' } });
  process.env.DATABASE_URL = mongod.getUri('lynqq-consult-test');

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

describe('meeting tokens', () => {
  it('scopes recorder and media tokens to a single room and audience', async () => {
    const {
      signRecorderToken,
      verifyRecorderToken,
      signMediaToken,
      verifyMediaToken,
    } = await import('../src/services/meeting.service.js');

    const recorderToken = await signRecorderToken('room-1');
    assert.deepEqual(await verifyRecorderToken(recorderToken), {
      consultationId: 'room-1',
    });
    await assert.rejects(() => verifyMediaToken(recorderToken));

    const mediaToken = await signMediaToken('room-1', 'member-1');
    assert.deepEqual(await verifyMediaToken(mediaToken), {
      consultationId: 'room-1',
      userId: 'member-1',
    });
    await assert.rejects(() => verifyRecorderToken(mediaToken));
  });
});

describe('consultations: lifecycle', () => {
  it('books a session without an upfront charge, and accepts it as the mentor', async () => {
    const member = await signup();
    const mentor = await createMentor();
    await publishRate(mentor.userId);
    await fundWallet(member.userId);

    const created = await request(app)
      .post('/api/v1/consultations')
      .set(auth(member.token))
      .send({
        mentorId: mentor.userId,
        topic: 'Designing a resilient event pipeline',
        scheduledAt: scheduledAt(6),
      })
      .expect(201);

    const consultation = created.body.data.consultation;
    assert.equal(consultation.status, 'pending');
    assert.equal(consultation.price, 0);
    assert.equal(consultation.charge, 0);
    assert.equal(consultation.billedMinutes, 0);
    assert.equal(consultation.ratePerMinute, 3.33);
    assert.equal(consultation.mentor.id, mentor.userId);

    const wallet = await request(app)
      .get('/api/v1/wallet')
      .set(auth(member.token))
      .expect(200);
    assert.equal(wallet.body.data.balance, 500);

    const accepted = await request(app)
      .post(`/api/v1/consultations/${consultation.id}/accept`)
      .set(auth(mentor.token))
      .expect(200);
    assert.equal(accepted.body.data.consultation.status, 'accepted');

    // The member cannot accept their own booking.
    await request(app)
      .post(`/api/v1/consultations/${consultation.id}/accept`)
      .set(auth(member.token))
      .expect(403);
  });

  it('only lets participants read a session', async () => {
    const member = await signup();
    const mentor = await createMentor();
    const stranger = await signup();
    await publishRate(mentor.userId);
    await fundWallet(member.userId);

    const created = await request(app)
      .post('/api/v1/consultations')
      .set(auth(member.token))
      .send({
        mentorId: mentor.userId,
        topic: 'Positioning for a first fundraise',
        scheduledAt: scheduledAt(6),
      })
      .expect(201);

    const id = created.body.data.consultation.id;
    await request(app).get(`/api/v1/consultations/${id}`).set(auth(member.token)).expect(200);
    await request(app).get(`/api/v1/consultations/${id}`).set(auth(mentor.token)).expect(200);
    await request(app).get(`/api/v1/consultations/${id}`).set(auth(stranger.token)).expect(403);
  });

  it('joins the room, credits the mentor, and resolves the summary', async () => {
    const member = await signup();
    const mentor = await createMentor();
    await publishRate(mentor.userId);
    await fundWallet(member.userId);

    const created = await request(app)
      .post('/api/v1/consultations')
      .set(auth(member.token))
      .send({
        mentorId: mentor.userId,
        topic: 'Scaling a design system',
        scheduledAt: scheduledAt(6),
      })
      .expect(201);
    const id = created.body.data.consultation.id;

    await request(app)
      .post(`/api/v1/consultations/${id}/accept`)
      .set(auth(mentor.token))
      .expect(200);

    const joined = await request(app)
      .post(`/api/v1/consultations/${id}/join`)
      .set(auth(member.token))
      .expect(200);
    assert.equal(joined.body.data.consultation.status, 'in_progress');
    assert.ok(Array.isArray(joined.body.data.iceServers));
    assert.equal(typeof joined.body.data.roomId, 'string');

    // Simulate the member having been present for 61 seconds.
    const { Consultation } = await import('../src/models/Consultation.js');
    await Consultation.findByIdAndUpdate(id, {
      memberJoinedAt: new Date(Date.now() - 61_000),
    });

    const completed = await request(app)
      .post(`/api/v1/consultations/${id}/complete`)
      .set(auth(mentor.token))
      .expect(200);
    assert.equal(completed.body.data.consultation.status, 'completed');
    // No recording exists in the test, so the summary is resolved immediately.
    assert.equal(completed.body.data.consultation.summary.status, 'unavailable');

    const { Wallet } = await import('../src/models/Wallet.js');
    const mentorWallet = await Wallet.findOne({ userId: mentor.userId }).lean();
    const earning = mentorWallet?.transactions.find(
      (transaction) => transaction.reference === `consultation:${id}:earning`,
    );
    assert.ok(earning, 'mentor earning transaction exists');
    assert.equal(completed.body.data.consultation.billedMinutes, 2);
    assert.equal(completed.body.data.consultation.charge, 6.66);
    assert.equal(earning?.amountPaise, 666);
  });

  it('does not charge the member when the mentor declines', async () => {
    const member = await signup();
    const mentor = await createMentor();
    await publishRate(mentor.userId);
    await fundWallet(member.userId);

    const created = await request(app)
      .post('/api/v1/consultations')
      .set(auth(member.token))
      .send({
        mentorId: mentor.userId,
        topic: 'Hiring your first designer',
        scheduledAt: scheduledAt(6),
      })
      .expect(201);
    const id = created.body.data.consultation.id;

    await request(app)
      .post(`/api/v1/consultations/${id}/decline`)
      .set(auth(mentor.token))
      .expect(200);

    const wallet = await request(app)
      .get('/api/v1/wallet')
      .set(auth(member.token))
      .expect(200);
    assert.equal(wallet.body.data.balance, 500);

    // Declining twice stays idempotent and never double-refunds.
    await request(app)
      .post(`/api/v1/consultations/${id}/decline`)
      .set(auth(mentor.token))
      .expect(200);
    const afterSecond = await request(app)
      .get('/api/v1/wallet')
      .set(auth(member.token))
      .expect(200);
    assert.equal(afterSecond.body.data.balance, 500);
  });

  it('does not charge the member when they cancel before the session starts', async () => {
    const member = await signup();
    const mentor = await createMentor();
    await publishRate(mentor.userId);
    await fundWallet(member.userId);

    const created = await request(app)
      .post('/api/v1/consultations')
      .set(auth(member.token))
      .send({
        mentorId: mentor.userId,
        topic: 'Preparing for a staff interview',
        scheduledAt: scheduledAt(30),
      })
      .expect(201);
    const id = created.body.data.consultation.id;

    const cancelled = await request(app)
      .post(`/api/v1/consultations/${id}/cancel`)
      .set(auth(member.token))
      .send({ reason: 'Schedule changed' })
      .expect(200);
    assert.equal(cancelled.body.data.consultation.status, 'cancelled');

    const wallet = await request(app)
      .get('/api/v1/wallet')
      .set(auth(member.token))
      .expect(200);
    assert.equal(wallet.body.data.balance, 500);
  });

  it('rejects overlapping bookings for the same mentor', async () => {
    const member = await signup();
    const otherMember = await signup();
    const mentor = await createMentor();
    await publishRate(mentor.userId);
    await fundWallet(member.userId);
    await fundWallet(otherMember.userId);

    const slot = scheduledAt(60);
    await request(app)
      .post('/api/v1/consultations')
      .set(auth(member.token))
      .send({
        mentorId: mentor.userId,
        topic: 'First booking',
        scheduledAt: slot,
      })
      .expect(201);

    const conflict = await request(app)
      .post('/api/v1/consultations')
      .set(auth(otherMember.token))
      .send({
        mentorId: mentor.userId,
        topic: 'Second booking',
        scheduledAt: slot,
      })
      .expect(409);
    assert.equal(conflict.body.error.code, 'CONFLICT');
  });

  it('expires a stale pending instant request instead of blocking forever', async () => {
    const member = await signup();
    const mentor = await createMentor();
    await publishRate(mentor.userId);
    await fundWallet(member.userId);

    const first = await request(app)
      .post('/api/v1/consultations')
      .set(auth(member.token))
      .send({
        mentorId: mentor.userId,
        topic: 'Instant help please',
        scheduledAt: new Date().toISOString(),
        instant: true,
      })
      .expect(201);
    const firstId = first.body.data.consultation.id as string;

    // Simulate the mentor never answering: backdate well past the join window.
    const { Consultation } = await import('../src/models/Consultation.js');
    await Consultation.findByIdAndUpdate(firstId, {
      scheduledAt: new Date(Date.now() - 3 * 60 * 60 * 1000),
    });

    // A fresh instant request now succeeds (previously: 409 forever)...
    await request(app)
      .post('/api/v1/consultations')
      .set(auth(member.token))
      .send({
        mentorId: mentor.userId,
        topic: 'Instant help again',
        scheduledAt: new Date().toISOString(),
        instant: true,
      })
      .expect(201);

    // ...and the stale booking was cancelled (its hold refunded by the service).
    const stale = await Consultation.findById(firstId).select('status');
    assert.equal(stale?.status, 'cancelled');
  });

  it('rejects booking without an approved mentor rate', async () => {
    const member = await signup();
    const mentor = await createMentor();
    await fundWallet(member.userId);

    const response = await request(app)
      .post('/api/v1/consultations')
      .set(auth(member.token))
      .send({
        mentorId: mentor.userId,
        topic: 'Unpriced session',
        scheduledAt: scheduledAt(6),
      })
      .expect(422);
    assert.equal(response.body.error.code, 'VALIDATION_ERROR');
  });

  it('rejects joining before the mentor accepts', async () => {
    const member = await signup();
    const mentor = await createMentor();
    await publishRate(mentor.userId);
    await fundWallet(member.userId);

    const created = await request(app)
      .post('/api/v1/consultations')
      .set(auth(member.token))
      .send({
        mentorId: mentor.userId,
        topic: 'Pending session',
        scheduledAt: scheduledAt(6),
      })
      .expect(201);

    await request(app)
      .post(`/api/v1/consultations/${created.body.data.consultation.id}/join`)
      .set(auth(member.token))
      .expect(409);
  });

  it('moves an in-flight recording to processing on end and fails stale uploads', async () => {
    const member = await signup();
    const mentor = await createMentor();
    await publishRate(mentor.userId);
    await fundWallet(member.userId);

    const created = await request(app)
      .post('/api/v1/consultations')
      .set(auth(member.token))
      .send({
        mentorId: mentor.userId,
        topic: 'Recorded session',
        scheduledAt: scheduledAt(6),
      })
      .expect(201);
    const id = created.body.data.consultation.id;

    await request(app)
      .post(`/api/v1/consultations/${id}/accept`)
      .set(auth(mentor.token))
      .expect(200);
    await request(app)
      .post(`/api/v1/consultations/${id}/join`)
      .set(auth(member.token))
      .expect(200);

    // The recorder is still uploading when the session ends.
    const { Consultation } = await import('../src/models/Consultation.js');
    await Consultation.findByIdAndUpdate(id, { 'recording.status': 'recording' });

    const completed = await request(app)
      .post(`/api/v1/consultations/${id}/complete`)
      .set(auth(mentor.token))
      .expect(200);
    assert.equal(completed.body.data.consultation.recording.status, 'processing');

    // The upload never arrives: reads after the grace window resolve it failed.
    await Consultation.findByIdAndUpdate(id, {
      endedAt: new Date(Date.now() - 11 * 60 * 1000),
    });
    const stale = await request(app)
      .get(`/api/v1/consultations/${id}`)
      .set(auth(member.token))
      .expect(200);
    assert.equal(stale.body.data.consultation.recording.status, 'failed');
    assert.equal(stale.body.data.consultation.summary.status, 'unavailable');
  });

  it('rejects recorder uploads when Cloudinary is unconfigured (no local fallback)', async () => {
    const member = await signup();
    const mentor = await createMentor();
    await publishRate(mentor.userId);
    await fundWallet(member.userId);

    const created = await request(app)
      .post('/api/v1/consultations')
      .set(auth(member.token))
      .send({
        mentorId: mentor.userId,
        topic: 'Upload probe',
        scheduledAt: scheduledAt(6),
      })
      .expect(201);
    const id = created.body.data.consultation.id;

    await request(app)
      .post(`/api/v1/consultations/${id}/accept`)
      .set(auth(mentor.token))
      .expect(200);

    const { signRecorderToken } = await import('../src/services/meeting.service.js');
    const recorderToken = await signRecorderToken(id);

    // The recorder uploads a WebM blob (browsers type it
    // "video/webm;codecs=vp9,opus"; both the recorder page and the backend
    // filter strip codec parameters). This previously 422'd and the recording
    // was lost, leaving the UI stuck on "Saving recording…". Attach a real
    // .webm file so supertest sends a video/webm part.
    const { writeFile, rm } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const tempRecording = join(tmpdir(), `${id}-test.webm`);
    // Real EBML magic bytes so the upload passes content sniffing.
    await writeFile(
      tempRecording,
      Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from('fake-webm-bytes')]),
    );
    try {
      const uploadResponse = await request(app)
        .post(`/api/v1/consultations/${id}/recording`)
        .set('Authorization', `Bearer ${recorderToken}`)
        .attach('recording', tempRecording)
        .field('durationSeconds', '12')
        .field('mimeType', 'video/webm;codecs=vp9,opus');
      // Test env blanks the Cloudinary credentials: with no local-storage
      // fallback the upload must fail cleanly (503) rather than persist a
      // recording to disk.
      assert.equal(uploadResponse.status, 503, JSON.stringify(uploadResponse.body));
    } finally {
      await rm(tempRecording, { force: true });
    }

    const fetched = await request(app)
      .get(`/api/v1/consultations/${id}`)
      .set(auth(member.token))
      .expect(200);
    assert.equal(fetched.body.data.consultation.recording.status, 'failed');
  });

  it('accepts live note excerpts and exposes stored agent notes to participants', async () => {
    const member = await signup();
    const mentor = await createMentor();
    await publishRate(mentor.userId);
    await fundWallet(member.userId);

    const created = await request(app)
      .post('/api/v1/consultations')
      .set(auth(member.token))
      .send({
        mentorId: mentor.userId,
        topic: 'Live notes probe',
        scheduledAt: scheduledAt(6),
      })
      .expect(201);
    const id = created.body.data.consultation.id;

    await request(app)
      .post(`/api/v1/consultations/${id}/accept`)
      .set(auth(mentor.token))
      .expect(200);

    const { signRecorderToken } = await import('../src/services/meeting.service.js');
    const recorderToken = await signRecorderToken(id);

    // The recorder posts 16-bit PCM WAV excerpts. Gemini is unconfigured in
    // tests, so the endpoint just accepts the chunk (202) without transcribing.
    const wav = Buffer.alloc(512);
    wav.write('RIFF', 0);
    wav.write('WAVE', 8);
    await request(app)
      .post(`/api/v1/consultations/${id}/live-notes`)
      .set('Authorization', `Bearer ${recorderToken}`)
      .set('Content-Type', 'audio/wav')
      .send(wav)
      .expect(202);

    // WAV extraction feeds raw PCM to the Live stream and keeps the original
    // container for the non-streaming fallback.
    const { extractWavPcm, pcmToWav } = await import(
      '../src/services/liveNotes.service.js'
    );
    const pcm = Buffer.alloc(3200, 7);
    const parsed = extractWavPcm(pcmToWav(pcm));
    assert.equal(parsed?.sampleRate, 16_000);
    assert.equal(parsed?.channels, 1);
    assert.equal(parsed?.bitsPerSample, 16);
    assert.deepEqual(parsed?.pcm, pcm);

    // A user token must not be able to inject notes into a session.
    await request(app)
      .post(`/api/v1/consultations/${id}/live-notes`)
      .set(auth(member.token))
      .set('Content-Type', 'audio/wav')
      .send(wav)
      .expect(401);

    const { appendLiveNote } = await import('../src/services/liveNotes.service.js');
    await appendLiveNote(id, 'We agreed to ship the billing dashboard on Friday.');

    const fetched = await request(app)
      .get(`/api/v1/consultations/${id}`)
      .set(auth(member.token))
      .expect(200);
    assert.equal(fetched.body.data.consultation.recording.notes.length, 1);
    assert.match(
      fetched.body.data.consultation.recording.notes[0].text,
      /ship the billing dashboard/,
    );
  });

  it('holds mentor withdrawal funds, then refunds on admin rejection', async () => {
    const mentor = await createMentor();
    await fundWallet(mentor.userId); // Rs 500

    const created = await request(app)
      .post('/api/v1/wallet/withdrawals')
      .set(auth(mentor.token))
      .send({ amount: 200, methodLabel: 'Bank Account (ACH ·••• 4821)' })
      .expect(201);
    const withdrawal = created.body.data.withdrawal;
    assert.equal(withdrawal.status, 'pending');
    assert.equal(withdrawal.amount, 200);

    // Funds are held immediately.
    const held = await request(app).get('/api/v1/wallet').set(auth(mentor.token)).expect(200);
    assert.equal(held.body.data.balance, 300);

    const mine = await request(app)
      .get('/api/v1/wallet/withdrawals/me')
      .set(auth(mentor.token))
      .expect(200);
    assert.equal(mine.body.data.withdrawals.length, 1);

    // Admin rejects via the service the admin route calls: full refund.
    const { reviewWithdrawal } = await import('../src/services/withdrawal.service.js');
    const reviewed = await reviewWithdrawal(mentor.userId, withdrawal.id, 'rejected');
    assert.equal(reviewed.status, 'rejected');

    const refunded = await request(app).get('/api/v1/wallet').set(auth(mentor.token)).expect(200);
    assert.equal(refunded.body.data.balance, 500);

    // Re-reviewing is a no-op (no double refund).
    await reviewWithdrawal(mentor.userId, withdrawal.id, 'rejected');
    const stillRefunded = await request(app)
      .get('/api/v1/wallet')
      .set(auth(mentor.token))
      .expect(200);
    assert.equal(stillRefunded.body.data.balance, 500);
  });

  it('rejects a withdrawal above the mentor balance', async () => {
    const mentor = await createMentor();
    await fundWallet(mentor.userId);

    await request(app)
      .post('/api/v1/wallet/withdrawals')
      .set(auth(mentor.token))
      .send({ amount: 9999, methodLabel: 'Bank Account (ACH ·••• 4821)' })
      .expect(409);

    const mine = await request(app)
      .get('/api/v1/wallet/withdrawals/me')
      .set(auth(mentor.token))
      .expect(200);
    assert.equal(mine.body.data.withdrawals.length, 0);
  });

  it('mentor availability toggle drives directory online status', async () => {
    const mentor = await createMentor();
    await publishRate(mentor.userId);

    const { setMentorAvailability } = await import('../src/services/application.service.js');
    const { listMentors } = await import('../src/services/mentor.service.js');
    const { User } = await import('../src/models/User.js');

    const off = await setMentorAvailability(mentor.userId, false);
    assert.equal(off.mentorAvailable, false);
    assert.equal(off.isOnline, false);

    const listedOff = (await listMentors()).find((m) => m.id === mentor.userId);
    assert.equal(listedOff?.isOnline, false);

    const on = await setMentorAvailability(mentor.userId, true);
    assert.equal(on.mentorAvailable, true);
    const stored = await User.findById(mentor.userId).select('mentorAvailable').lean();
    assert.equal(stored?.mentorAvailable, true);
  });

  it('member and mentor can message each other with unread tracking', async () => {
    const member = await signup();
    const mentor = await createMentor();

    const opened = await request(app)
      .post('/api/v1/conversations')
      .set(auth(member.token))
      .send({ otherUserId: mentor.userId })
      .expect(201);
    const conversationId = opened.body.data.conversation.id as string;

    // Get-or-create returns the same conversation.
    const reopened = await request(app)
      .post('/api/v1/conversations')
      .set(auth(member.token))
      .send({ otherUserId: mentor.userId })
      .expect(201);
    assert.equal(reopened.body.data.conversation.id, conversationId);

    const sent = await request(app)
      .post(`/api/v1/conversations/${conversationId}/messages`)
      .set(auth(member.token))
      .send({ body: 'Hello, looking forward to our session!' })
      .expect(201);
    assert.equal(sent.body.data.message.body, 'Hello, looking forward to our session!');

    // Mentor sees one unread; member sees none.
    const mentorList = await request(app)
      .get('/api/v1/conversations')
      .set(auth(mentor.token))
      .expect(200);
    assert.equal(mentorList.body.data.conversations[0].unreadCount, 1);

    const history = await request(app)
      .get(`/api/v1/conversations/${conversationId}/messages`)
      .set(auth(mentor.token))
      .expect(200);
    assert.equal(history.body.data.items.length, 1);

    await request(app)
      .post(`/api/v1/conversations/${conversationId}/read`)
      .set(auth(mentor.token))
      .send({})
      .expect(204);

    const afterRead = await request(app)
      .get('/api/v1/conversations')
      .set(auth(mentor.token))
      .expect(200);
    assert.equal(afterRead.body.data.conversations[0].unreadCount, 0);

    // A stranger cannot read the thread.
    const stranger = await signup();
    await request(app)
      .get(`/api/v1/conversations/${conversationId}/messages`)
      .set(auth(stranger.token))
      .expect(403);
  });

  it('auto-declines an unanswered instant request exactly once', async () => {
    const member = await signup();
    const mentor = await createMentor();
    await publishRate(mentor.userId);
    await fundWallet(member.userId);

    const created = await request(app)
      .post('/api/v1/consultations')
      .set(auth(member.token))
      .send({
        mentorId: mentor.userId,
        topic: 'Instant expiry probe',
        scheduledAt: new Date().toISOString(),
        instant: true,
      })
      .expect(201);
    const id = created.body.data.consultation.id as string;

    const { expireInstantRequest, acceptConsultation } = await import(
      '../src/services/consultation.service.js'
    );

    const expired = await expireInstantRequest(id);
    assert.equal(expired?.memberId, member.userId);
    assert.equal(expired?.mentorId, mentor.userId);

    // Second expiry is a no-op, and a late accept is rejected.
    assert.equal(await expireInstantRequest(id), null);
    await assert.rejects(() => acceptConsultation(mentor.userId, 'mentor', id));

    const fetched = await request(app)
      .get(`/api/v1/consultations/${id}`)
      .set(auth(member.token))
      .expect(200);
    assert.equal(fetched.body.data.consultation.status, 'declined');
  });

  it('reschedules an upcoming session and rejects clashing times', async () => {
    const member = await signup();
    const mentor = await createMentor();
    await publishRate(mentor.userId);
    await fundWallet(member.userId);

    const created = await request(app)
      .post('/api/v1/consultations')
      .set(auth(member.token))
      .send({
        mentorId: mentor.userId,
        topic: 'Reschedule probe',
        scheduledAt: scheduledAt(60),
      })
      .expect(201);
    const id = created.body.data.consultation.id as string;

    const moved = await request(app)
      .post(`/api/v1/consultations/${id}/reschedule`)
      .set(auth(member.token))
      .send({ scheduledAt: scheduledAt(180) })
      .expect(200);
    assert.ok(
      Math.abs(
        new Date(moved.body.data.consultation.scheduledAt).getTime() -
          new Date(scheduledAt(180)).getTime(),
      ) < 2000,
    );

    // A second booking at the new time now clashes for the same member.
    const other = await signup();
    await fundWallet(other.userId);
    await request(app)
      .post('/api/v1/consultations')
      .set(auth(other.token))
      .send({
        mentorId: mentor.userId,
        topic: 'Clashing probe',
        scheduledAt: scheduledAt(180),
      })
      .expect(409);

    // Rescheduling into the past is invalid.
    await request(app)
      .post(`/api/v1/consultations/${id}/reschedule`)
      .set(auth(member.token))
      .send({ scheduledAt: new Date(Date.now() + 60 * 1000).toISOString() })
      .expect(422);
  });

  it('shows mentors as in-meeting live and notifies waiters when free', async () => {
    const member = await signup();
    const mentor = await createMentor();
    await publishRate(mentor.userId);
    await fundWallet(member.userId);

    const created = await request(app)
      .post('/api/v1/consultations')
      .set(auth(member.token))
      .send({
        mentorId: mentor.userId,
        topic: 'Busy probe',
        scheduledAt: new Date().toISOString(),
        instant: true,
      })
      .expect(201);
    const id = created.body.data.consultation.id as string;

    await request(app)
      .post(`/api/v1/consultations/${id}/accept`)
      .set(auth(mentor.token))
      .expect(200);
    await request(app)
      .post(`/api/v1/consultations/${id}/join`)
      .set(auth(member.token))
      .expect(200);

    const { listMentors } = await import('../src/services/mentor.service.js');
    const busy = (await listMentors()).find((m) => m.id === mentor.userId);
    assert.equal(busy?.isInMeeting, true);

    const { notifyMentorFree, onMentorFree, listMyInterests } = await import(
      '../src/services/notify.service.js'
    );
    const watcher = await signup();
    await request(app)
      .post(`/api/v1/mentors/${mentor.userId}/notify`)
      .set(auth(watcher.token))
      .send({})
      .expect(201);
    assert.deepEqual(await listMyInterests(watcher.userId), [mentor.userId]);

    const events: string[] = [];
    const unsubscribe = onMentorFree(({ mentorId, userIds }) => {
      if (mentorId === mentor.userId) events.push(...userIds);
    });
    await notifyMentorFree(mentor.userId);
    unsubscribe();
    assert.deepEqual(events, [watcher.userId]);
    assert.deepEqual(await listMyInterests(watcher.userId), []);

    // Ending the live session clears the busy flag.
    await request(app)
      .post(`/api/v1/consultations/${id}/complete`)
      .set(auth(mentor.token))
      .expect(200);
    const free = (await listMentors()).find((m) => m.id === mentor.userId);
    assert.equal(free?.isInMeeting, false);
  });

  it('builds an escaped session summary email with transcript', async () => {
    const { buildSessionSummaryEmail } = await import('../src/services/mail.service.js');
    const email = buildSessionSummaryEmail({
      topic: 'GTM <script>alert(1)</script>',
      scheduledAt: 'Dec 11, 2026, 3:00 PM',
      summary: 'We discussed pricing & positioning.',
      highlights: ['Pricing <b>reset</b> shipped'],
      actionItems: ['Send deck by Friday'],
      transcript: 'Mentor: Pricing comes first.\nMember: Agreed.',
    });
    assert.match(email.subject, /GTM/);
    assert.match(email.text, /TRANSCRIPT \(subtitles\)/);
    assert.match(email.text, /Mentor: Pricing comes first\./);
    assert.ok(!email.html.includes('<script>alert(1)</script>'));
    assert.ok(email.html.includes('&lt;script&gt;'));
    assert.match(email.html, /Send deck by Friday/);
  });
});

