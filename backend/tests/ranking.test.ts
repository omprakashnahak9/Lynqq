import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import type { Express } from 'express';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.ACCESS_TOKEN_SECRET = 'test-secret-that-is-at-least-32-bytes-long!!';
process.env.COOKIE_SECURE = 'false';
process.env.COOKIE_SAMESITE = 'lax';
process.env.BCRYPT_COST = '10';
process.env.LOG_LEVEL = 'silent';
process.env.REQUIRE_EMAIL_VERIFICATION = 'false';
process.env.FRONTEND_URL = 'http://localhost:3000';
process.env.CLOUDINARY_CLOUD_NAME = '';
process.env.CLOUDINARY_API_KEY = '';
process.env.CLOUDINARY_API_SECRET = '';

let mongod: MongoMemoryServer;
let app: Express;
let disconnect: () => Promise<void>;

let UserModel: typeof import('../src/models/User.js').User;
let ExpertModel: typeof import('../src/models/Expert.js').Expert;
let ConsultationModel: typeof import('../src/models/Consultation.js').Consultation;
let ReviewModel: typeof import('../src/models/Review.js').Review;
let signAccessToken: typeof import('../src/services/token.service.js').signAccessToken;
let computeMentorRankingMetrics: typeof import('../src/services/ranking.service.js').computeMentorRankingMetrics;
let recalculateAllRankings: typeof import('../src/services/ranking.service.js').recalculateAllRankings;

let seq = 0;
function nextEmail(prefix = 'person'): string {
  seq += 1;
  return `${prefix}.${Date.now()}.${seq}@example.com`;
}

async function createUserDoc(
  role: 'user' | 'mentor' | 'admin',
  name = `Person ${seq + 1}`,
) {
  const email = nextEmail(role);
  return UserModel.create({
    name,
    email,
    passwordHash: '$2b$10$abcdefghijklmnopqrstuv',
    provider: 'email',
    role,
    emailVerified: true,
  });
}

async function createMentorFixture(options: {
  name: string;
  sector?: 'Product & AI' | 'Venture' | 'Design' | 'Growth';
  verified?: boolean;
  ratePerHour?: number;
  createdAt?: Date;
}) {
  const user = await createUserDoc('mentor', options.name);
  const expert = await ExpertModel.create({
    userId: user._id,
    role: 'Principal Advisor',
    company: 'LINK Guild',
    sector: options.sector ?? 'Product & AI',
    verified: options.verified ?? true,
    availableNow: true,
    ratePerHour: options.ratePerHour ?? 200,
    bio: 'Seasoned operator and mentor.',
    expertise: ['Strategy', 'Execution'],
    availableSlots: ['Mon · 10:00 AM'],
  });
  if (options.createdAt) {
    await ExpertModel.updateOne({ _id: expert._id }, { $set: { createdAt: options.createdAt } });
  }
  return { user, expert };
}

async function seedSessionsAndReviews(params: {
  expertId: mongoose.Types.ObjectId;
  completedCount: number;
  cancelledCount?: number;
  pendingCount?: number;
  ratings: number[];
  satisfactionRatings?: number[];
}) {
  const completedIds: mongoose.Types.ObjectId[] = [];
  const studentIds: mongoose.Types.ObjectId[] = [];

  for (let i = 0; i < params.completedCount; i += 1) {
    const student = await createUserDoc('user', `Student ${seq + 1}`);
    studentIds.push(student._id);
    const consultation = await ConsultationModel.create({
      expertId: params.expertId,
      userId: student._id,
      topic: `Advisory session #${i + 1}`,
      durationMinutes: 30,
      slot: `Slot ${i + 1}`,
      price: 100,
      status: 'Completed',
    });
    completedIds.push(consultation._id);
  }

  for (let i = 0; i < (params.cancelledCount ?? 0); i += 1) {
    const student = await createUserDoc('user', `Cancelled Student ${seq + 1}`);
    await ConsultationModel.create({
      expertId: params.expertId,
      userId: student._id,
      topic: `Cancelled session #${i + 1}`,
      durationMinutes: 30,
      slot: `Cancelled Slot ${i + 1}`,
      price: 100,
      status: 'Cancelled',
    });
  }

  for (let i = 0; i < (params.pendingCount ?? 0); i += 1) {
    const student = await createUserDoc('user', `Pending Student ${seq + 1}`);
    await ConsultationModel.create({
      expertId: params.expertId,
      userId: student._id,
      topic: `Pending session #${i + 1}`,
      durationMinutes: 30,
      slot: `Pending Slot ${i + 1}`,
      price: 100,
      status: 'Pending',
    });
  }

  for (let i = 0; i < params.ratings.length; i += 1) {
    const consultationId = completedIds[i];
    const studentId = studentIds[i];
    assert.ok(consultationId && studentId, 'ratings count must not exceed completed sessions');
    await ReviewModel.create({
      expertId: params.expertId,
      userId: studentId,
      consultationId,
      rating: params.ratings[i]!,
      satisfactionRating: params.satisfactionRatings?.[i] ?? params.ratings[i]!,
      text: 'Very helpful and actionable session.',
      isVerified: true,
    });
  }

  return { completedIds, studentIds };
}

before(async () => {
  mongod = await MongoMemoryServer.create({ instance: { dbName: 'link-ranking-test' } });
  process.env.DATABASE_URL = mongod.getUri('link-ranking-test');

  const database = await import('../src/config/database.js');
  const { createApp } = await import('../src/app.js');
  ({ User: UserModel } = await import('../src/models/User.js'));
  ({ Expert: ExpertModel } = await import('../src/models/Expert.js'));
  ({ Consultation: ConsultationModel } = await import('../src/models/Consultation.js'));
  ({ Review: ReviewModel } = await import('../src/models/Review.js'));
  ({ signAccessToken } = await import('../src/services/token.service.js'));
  ({ computeMentorRankingMetrics, recalculateAllRankings } = await import(
    '../src/services/ranking.service.js'
  ));

  await database.connectDatabase(process.env.DATABASE_URL);
  await database.ensureIndexes();
  app = createApp();
  disconnect = database.disconnectDatabase;
});

beforeEach(async () => {
  await Promise.all([
    ReviewModel.deleteMany({}),
    ConsultationModel.deleteMany({}),
    ExpertModel.deleteMany({}),
    UserModel.deleteMany({}),
  ]);
});

after(async () => {
  await disconnect();
  await mongod.stop();
});

describe('ranking: empty database & validation', () => {
  it('handles empty database gracefully across all ranking endpoints', async () => {
    const mentorsRes = await request(app).get('/api/rankings/mentors').expect(200);
    assert.deepEqual(mentorsRes.body.data, []);
    assert.equal(mentorsRes.body.total, 0);
    assert.equal(mentorsRes.body.hasMore, false);

    const topRes = await request(app).get('/api/rankings/top').expect(200);
    assert.deepEqual(topRes.body.data.mentors, []);
    assert.equal(topRes.body.data.count, 0);

    const lbRes = await request(app).get('/api/rankings/leaderboard').expect(200);
    assert.deepEqual(lbRes.body.data, []);
    assert.equal(lbRes.body.total, 0);

    const catRes = await request(app).get('/api/rankings/categories/Venture').expect(200);
    assert.deepEqual(catRes.body.data, []);
    assert.equal(catRes.body.category, 'Venture');
  });

  it('rejects invalid mentor IDs, unknown mentor IDs, and invalid categories', async () => {
    const invalidId = await request(app).get('/api/rankings/mentor/not-a-valid-id').expect(422);
    assert.equal(invalidId.body.error.code, 'VALIDATION_ERROR');

    const missingId = new mongoose.Types.ObjectId().toString();
    const notFound = await request(app).get(`/api/rankings/mentor/${missingId}`).expect(404);
    assert.equal(notFound.body.error.code, 'NOT_FOUND');

    const invalidCat = await request(app)
      .get('/api/rankings/categories/NonExistentSector')
      .expect(422);
    assert.equal(invalidCat.body.error.code, 'VALIDATION_ERROR');
  });
});

describe('ranking: authentication & authorization', () => {
  it('returns 401 for unauthenticated and 403 for non-admin recalculation requests', async () => {
    await request(app).post('/api/rankings/recalculate').send({}).expect(401);

    const regularUser = await createUserDoc('user', 'Regular Student');
    const userToken = await signAccessToken({
      userId: String(regularUser._id),
      role: 'user',
      tokenVersion: regularUser.tokenVersion,
    });
    await request(app)
      .post('/api/rankings/recalculate')
      .set('Authorization', `Bearer ${userToken}`)
      .send({})
      .expect(403);

    const mentorUser = await createUserDoc('mentor', 'Mentor User');
    const mentorToken = await signAccessToken({
      userId: String(mentorUser._id),
      role: 'mentor',
      tokenVersion: mentorUser.tokenVersion,
    });
    await request(app)
      .post('/api/rankings/recalculate')
      .set('Authorization', `Bearer ${mentorToken}`)
      .send({})
      .expect(403);

    const adminUser = await createUserDoc('admin', 'Platform Admin');
    const adminToken = await signAccessToken({
      userId: String(adminUser._id),
      role: 'admin',
      tokenVersion: adminUser.tokenVersion,
    });
    const okRes = await request(app)
      .post('/api/rankings/recalculate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(200);

    assert.equal(okRes.body.data.totalMentors, 0);
  });
});

describe('ranking: weighted score calculation, duplicate review guard, and privacy', () => {
  it('computes accurate weighted normalized scores and rejects duplicate/unverified reviews', async () => {
    const computedZero = computeMentorRankingMetrics({
      verified: true,
      completedSessions: 0,
      cancelledSessions: 0,
      totalVerifiedReviews: 0,
      averageRating: 0,
      averageSatisfactionRating: 0,
      positiveReviewsCount: 0,
    });
    assert.equal(computedZero.rankingScore, 0);
    assert.equal(computedZero.rankingStatus, 'unranked');

    const { expert, user: mentorUser } = await createMentorFixture({
      name: 'Elena Rostova',
      sector: 'Product & AI',
      verified: true,
    });

    const { completedIds, studentIds } = await seedSessionsAndReviews({
      expertId: expert._id,
      completedCount: 4,
      cancelledCount: 1,
      pendingCount: 2, // Pending sessions must not affect completedSessions or bookingSuccessRate
      ratings: [5, 4, 5],
      satisfactionRatings: [5, 5, 4],
    });

    // Duplicate review from the same student for the same mentor must fail.
    await assert.rejects(
      ReviewModel.create({
        expertId: expert._id,
        userId: studentIds[0]!,
        consultationId: completedIds[3]!,
        rating: 5,
        text: 'Attempting duplicate review inflation.',
      }),
    );

    // Self-review by mentor must fail.
    const selfConsultation = await ConsultationModel.create({
      expertId: expert._id,
      userId: mentorUser._id,
      topic: 'Self test',
      durationMinutes: 30,
      slot: 'Self slot',
      price: 0,
      status: 'Completed',
    });
    await assert.rejects(
      ReviewModel.create({
        expertId: expert._id,
        userId: mentorUser._id,
        consultationId: selfConsultation._id,
        rating: 5,
        text: 'Self review attempt.',
      }),
    );

    // Review on a non-completed consultation must fail.
    const pendingStudent = await createUserDoc('user', 'Pending Reviewer');
    const pendingConsultation = await ConsultationModel.create({
      expertId: expert._id,
      userId: pendingStudent._id,
      topic: 'Incomplete session',
      durationMinutes: 30,
      slot: 'Tomorrow',
      price: 100,
      status: 'Pending',
    });
    await assert.rejects(
      ReviewModel.create({
        expertId: expert._id,
        userId: pendingStudent._id,
        consultationId: pendingConsultation._id,
        rating: 5,
        text: 'Unverified review attempt.',
      }),
    );

    // Note: selfConsultation was created with status 'Completed'; clean it out so only genuine student sessions count
    await ConsultationModel.findOneAndDelete({ _id: selfConsultation._id });

    // Look up by Expert._id and verify response & privacy (no student emails/IDs exposed)
    const detailRes = await request(app)
      .get(`/api/rankings/mentor/${String(expert._id)}`)
      .expect(200);

    const mentor = detailRes.body.data.mentor;
    assert.equal(mentor.name, 'Elena Rostova');
    assert.equal(mentor.completedSessions, 4);
    assert.equal(mentor.totalVerifiedReviews, 3);
    assert.equal(mentor.averageRating, 4.67);
    assert.equal(mentor.bookingSuccessRate, 80); // 4 / (4 + 1) * 100
    assert.equal(mentor.isRankingEligible, true);
    assert.equal(mentor.rankingStatus, 'ranked');
    assert.equal(mentor.overallRank, 1);
    assert.ok(mentor.rankingScore > 0 && mentor.rankingScore <= 100);
    assert.ok(mentor.rankingCalculatedAt);

    // Look up by User._id should also resolve the mentor
    const byUserRes = await request(app)
      .get(`/api/v1/rankings/mentor/${String(mentorUser._id)}`)
      .expect(200);
    assert.equal(byUserRes.body.data.mentor.mentorId, String(expert._id));

    // Ensure no private email leaks anywhere in response JSON
    const serialized = JSON.stringify(detailRes.body);
    assert.equal(serialized.includes('@example.com'), false);
    assert.equal(serialized.includes('passwordHash'), false);
  });
});

describe('ranking: eligibility, tie-breaking, categories, and top 10', () => {
  it('handles new mentor eligibility and deterministic tie-breaking', async () => {
    const t1 = new Date('2026-01-01T00:00:00Z');
    const t2 = new Date('2026-02-01T00:00:00Z');

    const { expert: veteranA } = await createMentorFixture({
      name: 'Veteran Alpha',
      sector: 'Venture',
      verified: true,
      createdAt: t1,
    });
    const { expert: veteranB } = await createMentorFixture({
      name: 'Veteran Beta',
      sector: 'Venture',
      verified: true,
      createdAt: t2,
    });
    const { expert: newcomer } = await createMentorFixture({
      name: 'Newcomer Mentor',
      sector: 'Venture',
      verified: true,
    });
    const { expert: unverifiedMentor } = await createMentorFixture({
      name: 'Unverified Mentor',
      sector: 'Venture',
      verified: false,
    });

    // Identical stats for Alpha and Beta -> Alpha wins tie-breaker via earlier createdAt
    await seedSessionsAndReviews({
      expertId: veteranA._id,
      completedCount: 5,
      ratings: [5, 5, 5],
    });
    await seedSessionsAndReviews({
      expertId: veteranB._id,
      completedCount: 5,
      ratings: [5, 5, 5],
    });

    // Newcomer has only 1 session and 1 review -> provisional, ineligible for Top / Leaderboard
    await seedSessionsAndReviews({
      expertId: newcomer._id,
      completedCount: 1,
      ratings: [5],
    });

    // Unverified mentor has enough sessions/reviews, but verified=false -> ineligible
    await seedSessionsAndReviews({
      expertId: unverifiedMentor._id,
      completedCount: 5,
      ratings: [5, 5, 5],
    });

    await recalculateAllRankings();

    const lbRes = await request(app).get('/api/rankings/leaderboard').expect(200);
    assert.equal(lbRes.body.data.length, 2);
    assert.equal(lbRes.body.data[0].name, 'Veteran Alpha');
    assert.equal(lbRes.body.data[0].overallRank, 1);
    assert.equal(lbRes.body.data[1].name, 'Veteran Beta');
    assert.equal(lbRes.body.data[1].overallRank, 2);
    assert.equal(lbRes.body.data[0].rankingScore, lbRes.body.data[1].rankingScore);

    // /mentors includes provisional/unranked mentors after ranked ones by default
    const allRes = await request(app).get('/api/rankings/mentors').expect(200);
    assert.equal(allRes.body.data.length, 4);
    assert.equal(allRes.body.data[2].rankingStatus, 'provisional');
    assert.equal(allRes.body.data[2].overallRank, null);

    // Filtering includeProvisional=false returns only eligible ranked mentors
    const eligibleOnly = await request(app)
      .get('/api/rankings/mentors?includeProvisional=false')
      .expect(200);
    assert.equal(eligibleOnly.body.data.length, 2);
  });

  it('caps /top at 10 mentors and supports category filtering & slugs', async () => {
    // Create 12 eligible mentors across two categories
    for (let i = 0; i < 12; i += 1) {
      const sector = i % 2 === 0 ? 'Product & AI' : 'Design';
      const { expert } = await createMentorFixture({
        name: `Mentor ${i + 1}`,
        sector,
        verified: true,
      });
      await seedSessionsAndReviews({
        expertId: expert._id,
        completedCount: 3 + i,
        ratings: [4, 5, 5],
      });
    }

    await recalculateAllRankings();

    const topRes = await request(app).get('/api/rankings/top').expect(200);
    assert.equal(topRes.body.data.mentors.length, 10);
    assert.equal(topRes.body.data.count, 10);
    assert.equal(topRes.body.data.mentors[0].overallRank, 1);
    assert.equal(topRes.body.data.mentors[9].overallRank, 10);
    for (let i = 1; i < topRes.body.data.mentors.length; i += 1) {
      assert.ok(
        topRes.body.data.mentors[i - 1].rankingScore >= topRes.body.data.mentors[i].rankingScore,
      );
    }

    const catRes = await request(app).get('/api/rankings/categories/product-ai').expect(200);
    assert.equal(catRes.body.category, 'Product & AI');
    assert.equal(catRes.body.total, 6);
    assert.ok(catRes.body.data.every((m: { sector: string }) => m.sector === 'Product & AI'));
    assert.equal(catRes.body.data[0].categoryRank, 1);
  });
});
