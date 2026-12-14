import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { Express } from 'express';
import { Types } from 'mongoose';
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

let mongod: MongoMemoryServer;
let app: Express;
let disconnect: () => Promise<void>;

const password = 'TestPass123';
let counter = 0;
function nextEmail(): string {
  counter += 1;
  return `poster.${Date.now()}.${counter}@example.com`;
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
    .send({ name: 'Post Tester', email, password, role, phoneCountry: 'IN', phoneNumber: '9876543210' })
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
  // Publishing also requires an admin-approved application (server enforces).
  const { ProfessionalApplication } = await import(
    '../src/models/ProfessionalApplication.js'
  );
  await ProfessionalApplication.create({
    userId: session.userId,
    status: 'Approved',
    roleTitle: 'Product Advisor',
    company: 'Test Co',
    headlineRole: 'Product Advisor',
    sector: 'Product & AI',
    experienceYears: '8–12 years',
    hourlyRate: 6000,
    perMinuteRatePaise: 100,
    expertise: ['AI'],
    availabilitySlots: [],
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
    submittedAt: new Date(),
    reviewedAt: new Date(),
  });

  const login = await session.agent
    .post('/api/v1/auth/login')
    .send({ email: session.email, password })
    .expect(200);

  return { ...session, token: login.body.data.accessToken as string };
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

const basePost = {
  title: 'How to price an AI workflow',
  body: 'Anchor on the value metric, not on seats. Start with a usage band and review it quarterly.',
  sector: 'Product & AI',
};

before(async () => {
  mongod = await MongoMemoryServer.create({ instance: { dbName: 'lynqq-posts-test' } });
  process.env.DATABASE_URL = mongod.getUri('lynqq-posts-test');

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

describe('posts: publishing', () => {
  it('forbids members from publishing', async () => {
    const member = await signup();
    const response = await request(app)
      .post('/api/v1/posts')
      .set(auth(member.token))
      .send(basePost)
      .expect(403);

    assert.equal(response.body.error.code, 'FORBIDDEN');
  });

  it('lets a mentor publish and hydrates the author profile', async () => {
    const mentor = await createMentor();
    const response = await request(app)
      .post('/api/v1/posts')
      .set(auth(mentor.token))
      .send(basePost)
      .expect(201);

    const post = response.body.data.post;
    assert.equal(post.title, basePost.title);
    assert.equal(post.body, basePost.body);
    assert.equal(post.sector, basePost.sector);
    assert.equal(post.kind, 'insight');
    assert.equal(post.author.id, mentor.userId);
    assert.equal(post.likeCount, 0);
    assert.equal(post.commentCount, 0);
    assert.equal(post.liked, false);
    assert.equal(post.bookmarked, false);
    assert.equal(post.isMine, true);
  });

  it('validates post fields', async () => {
    const mentor = await createMentor();
    const response = await request(app)
      .post('/api/v1/posts')
      .set(auth(mentor.token))
      .send({ ...basePost, body: 'too short' })
      .expect(422);

    assert.equal(response.body.error.code, 'VALIDATION_ERROR');
    assert.ok(response.body.error.details.body);
  });

  it('requires a video file for video posts', async () => {
    const mentor = await createMentor();

    const missing = await request(app)
      .post('/api/v1/posts')
      .set(auth(mentor.token))
      .field('title', basePost.title)
      .field('body', basePost.body)
      .field('sector', basePost.sector)
      .field('kind', 'video')
      .field('videoPlacement', 'feed')
      .expect(422);
    assert.ok(missing.body.error.details.video);
  });

  it('rejects profile placement on an insight post', async () => {
    const mentor = await createMentor();
    const response = await request(app)
      .post('/api/v1/posts')
      .set(auth(mentor.token))
      .send({ ...basePost, kind: 'insight', videoPlacement: 'profile' })
      .expect(422);

    assert.ok(response.body.error.details.videoPlacement);
  });

  it('rejects video files on insight posts and unsupported video formats', async () => {
    const mentor = await createMentor();

    const onInsight = await request(app)
      .post('/api/v1/posts')
      .set(auth(mentor.token))
      .field('title', basePost.title)
      .field('body', basePost.body)
      .field('sector', basePost.sector)
      .field('kind', 'insight')
      .attach('video', Buffer.from('not a video'), {
        filename: 'clip.mp4',
        contentType: 'video/mp4',
      })
      .expect(422);
    assert.ok(onInsight.body.error.details.video);

    const badFormat = await request(app)
      .post('/api/v1/posts')
      .set(auth(mentor.token))
      .field('title', basePost.title)
      .field('body', basePost.body)
      .field('sector', basePost.sector)
      .field('kind', 'video')
      .attach('video', Buffer.from('not a video'), {
        filename: 'clip.avi',
        contentType: 'video/x-msvideo',
      })
      .expect(422);
    assert.equal(badFormat.body.error.code, 'VALIDATION_ERROR');
  });

  it('does not create a video post when storage is unconfigured', async () => {
    const mentor = await createMentor();
    const title = `Video upload check ${Date.now()}`;

    const unavailable = await request(app)
      .post('/api/v1/posts')
      .set(auth(mentor.token))
      .field('title', title)
      .field('body', basePost.body)
      .field('sector', basePost.sector)
      .field('kind', 'video')
      .field('videoPlacement', 'profile')
      .attach('video', Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]), {
        filename: 'demo.mp4',
        contentType: 'video/mp4',
      })
      .expect(503);
    assert.equal(unavailable.body.error.code, 'SERVICE_UNAVAILABLE');

    const feed = await request(app)
      .get('/api/v1/posts?author=me')
      .set(auth(mentor.token))
      .expect(200);
    assert.equal(
      feed.body.data.items.some((item: { title: string }) => item.title === title),
      false,
    );
  });

  it('validates cover images and does not create a post when storage is unconfigured', async () => {
    const mentor = await createMentor();
    const title = `Image upload check ${Date.now()}`;

    const rejected = await request(app)
      .post('/api/v1/posts')
      .set(auth(mentor.token))
      .field('title', title)
      .field('body', basePost.body)
      .field('sector', basePost.sector)
      .field('kind', 'insight')
      .attach('image', Buffer.from('not really an image'), {
        filename: 'notes.txt',
        contentType: 'text/plain',
      })
      .expect(422);
    assert.equal(rejected.body.error.code, 'VALIDATION_ERROR');

    // The test environment has no Cloudinary credentials, so a valid image
    // must fail cleanly instead of persisting a half-created post.
    const unavailable = await request(app)
      .post('/api/v1/posts')
      .set(auth(mentor.token))
      .field('title', title)
      .field('body', basePost.body)
      .field('sector', basePost.sector)
      .field('kind', 'insight')
      .attach('image', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), {
        filename: 'cover.png',
        contentType: 'image/png',
      })
      .expect(503);
    assert.equal(unavailable.body.error.code, 'SERVICE_UNAVAILABLE');

    const feed = await request(app)
      .get('/api/v1/posts?author=me')
      .set(auth(mentor.token))
      .expect(200);
    assert.equal(
      feed.body.data.items.some((item: { title: string }) => item.title === title),
      false,
    );
  });
});

describe('posts: feed, likes, and bookmarks', () => {
  it('shows mentor posts to members with per-viewer state', async () => {
    const mentor = await createMentor();
    const member = await signup();

    const created = await request(app)
      .post('/api/v1/posts')
      .set(auth(mentor.token))
      .send(basePost)
      .expect(201);
    const postId = created.body.data.post.id as string;

    const feed = await request(app)
      .get('/api/v1/posts')
      .set(auth(member.token))
      .expect(200);

    const listed = feed.body.data.items.find((item: { id: string }) => item.id === postId);
    assert.ok(listed);
    assert.equal(listed.isMine, false);
    assert.equal(listed.liked, false);
    assert.equal(listed.bookmarked, false);

    const liked = await request(app)
      .post(`/api/v1/posts/${postId}/like`)
      .set(auth(member.token))
      .expect(200);
    assert.deepEqual(liked.body.data, { liked: true, likeCount: 1 });

    const unliked = await request(app)
      .post(`/api/v1/posts/${postId}/like`)
      .set(auth(member.token))
      .expect(200);
    assert.deepEqual(unliked.body.data, { liked: false, likeCount: 0 });

    const bookmarked = await request(app)
      .post(`/api/v1/posts/${postId}/bookmark`)
      .set(auth(member.token))
      .expect(200);
    assert.deepEqual(bookmarked.body.data, { bookmarked: true, bookmarkCount: 1 });

    const saved = await request(app)
      .get('/api/v1/posts?saved=1')
      .set(auth(member.token))
      .expect(200);
    assert.ok(saved.body.data.items.some((item: { id: string }) => item.id === postId));

    const unbookmarked = await request(app)
      .post(`/api/v1/posts/${postId}/bookmark`)
      .set(auth(member.token))
      .expect(200);
    assert.deepEqual(unbookmarked.body.data, { bookmarked: false, bookmarkCount: 0 });
  });

  it('returns not found for an unknown post id', async () => {
    const member = await signup();
    await request(app)
      .post('/api/v1/posts/64b7f9a2f1c2a4b6d8e0f1a2/like')
      .set(auth(member.token))
      .expect(404);
  });

  it('keeps profile-only demo videos out of the home feed', async () => {
    const mentor = await createMentor();
    const member = await signup();
    const title = `Profile demo ${Date.now()}`;
    const { Post } = await import('../src/models/Post.js');

    await Post.create({
      author: new Types.ObjectId(mentor.userId),
      kind: 'video',
      title,
      body: 'A demo consultation that should live on the mentor profile only.',
      sector: 'Product & AI',
      videoPlacement: 'profile',
      videoDuration: '01:30',
      videoUrl: 'https://example.com/demo.mp4',
      videoThumbnailUrl: 'https://example.com/demo.jpg',
      likes: [],
      bookmarks: [],
      comments: [],
    });

    const feed = await request(app)
      .get('/api/v1/posts')
      .set(auth(member.token))
      .expect(200);
    assert.equal(feed.body.data.items.some((item: { title: string }) => item.title === title), false);

    const saved = await request(app)
      .get('/api/v1/posts?saved=1')
      .set(auth(member.token))
      .expect(200);
    assert.equal(saved.body.data.items.some((item: { title: string }) => item.title === title), false);

    const profile = await request(app)
      .get(`/api/v1/posts?author=${mentor.userId}`)
      .set(auth(member.token))
      .expect(200);
    const listed = profile.body.data.items.find((item: { title: string }) => item.title === title);
    assert.ok(listed);
    assert.equal(listed.videoPlacement, 'profile');
    assert.equal(listed.videoUrl, 'https://example.com/demo.mp4');
    assert.equal(listed.videoDuration, '01:30');
  });

  it('paginates with an opaque cursor', async () => {
    const mentor = await createMentor();
    for (const title of ['First insight', 'Second insight', 'Third insight']) {
      await request(app)
        .post('/api/v1/posts')
        .set(auth(mentor.token))
        .send({ ...basePost, title })
        .expect(201);
    }

    const firstPage = await request(app)
      .get('/api/v1/posts?limit=2')
      .set(auth(mentor.token))
      .expect(200);
    assert.equal(firstPage.body.data.items.length, 2);
    assert.ok(firstPage.body.data.nextCursor);

    const secondPage = await request(app)
      .get(`/api/v1/posts?limit=2&before=${firstPage.body.data.nextCursor}`)
      .set(auth(mentor.token))
      .expect(200);
    assert.ok(secondPage.body.data.items.length >= 1);
    const firstIds = new Set(firstPage.body.data.items.map((item: { id: string }) => item.id));
    assert.equal(
      secondPage.body.data.items.some((item: { id: string }) => firstIds.has(item.id)),
      false,
    );
  });
});

describe('posts: comments', () => {
  it('lets members comment and only the author can remove their comment', async () => {
    const mentor = await createMentor();
    const member = await signup();
    const outsider = await signup();

    const created = await request(app)
      .post('/api/v1/posts')
      .set(auth(mentor.token))
      .send(basePost)
      .expect(201);
    const postId = created.body.data.post.id as string;

    const commented = await request(app)
      .post(`/api/v1/posts/${postId}/comments`)
      .set(auth(member.token))
      .send({ body: 'This framing helped our pricing review.' })
      .expect(201);

    const comment = commented.body.data.comment;
    assert.equal(comment.author.id, member.userId);
    assert.equal(comment.body, 'This framing helped our pricing review.');

    const second = await request(app)
      .post(`/api/v1/posts/${postId}/comments`)
      .set(auth(outsider.token))
      .send({ body: 'Adding a second comment for the mentor to moderate.' })
      .expect(201);

    const detail = await request(app)
      .get(`/api/v1/posts/${postId}`)
      .set(auth(outsider.token))
      .expect(200);
    assert.equal(detail.body.data.post.commentCount, 2);
    assert.equal(detail.body.data.post.comments[0].id, comment.id);

    // The post author can moderate comments on their own post.
    await request(app)
      .delete(`/api/v1/posts/${postId}/comments/${second.body.data.comment.id}`)
      .set(auth(mentor.token))
      .expect(204);

    await request(app)
      .delete(`/api/v1/posts/${postId}/comments/${comment.id}`)
      .set(auth(outsider.token))
      .expect(403);

    await request(app)
      .delete(`/api/v1/posts/${postId}/comments/${comment.id}`)
      .set(auth(member.token))
      .expect(204);

    const afterDelete = await request(app)
      .get(`/api/v1/posts/${postId}`)
      .set(auth(member.token))
      .expect(200);
    assert.equal(afterDelete.body.data.post.commentCount, 0);
  });

  it('rejects empty comments', async () => {
    const mentor = await createMentor();
    const created = await request(app)
      .post('/api/v1/posts')
      .set(auth(mentor.token))
      .send(basePost)
      .expect(201);

    const response = await request(app)
      .post(`/api/v1/posts/${created.body.data.post.id}/comments`)
      .set(auth(mentor.token))
      .send({ body: '   ' })
      .expect(422);
    assert.ok(response.body.error.details.body);
  });
});

describe('posts: deletion', () => {
  it('only allows the author (or an admin) to delete a post', async () => {
    const mentor = await createMentor();
    const member = await signup();

    const created = await request(app)
      .post('/api/v1/posts')
      .set(auth(mentor.token))
      .send(basePost)
      .expect(201);
    const postId = created.body.data.post.id as string;

    await request(app)
      .delete(`/api/v1/posts/${postId}`)
      .set(auth(member.token))
      .expect(403);

    await request(app)
      .delete(`/api/v1/posts/${postId}`)
      .set(auth(mentor.token))
      .expect(204);

    await request(app)
      .get(`/api/v1/posts/${postId}`)
      .set(auth(member.token))
      .expect(404);
  });

  it('tracks share counts, comment edits, and comment pagination', async () => {
    const mentor = await createMentor();
    const member = await signup();
    const other = await signup();

    const created = await request(app)
      .post('/api/v1/posts')
      .set(auth(mentor.token))
      .send(basePost)
      .expect(201);
    const postId = created.body.data.post.id as string;

    // Share: counter bumps and a canonical deep link comes back.
    const shared = await request(app)
      .post(`/api/v1/posts/${postId}/share`)
      .set(auth(member.token))
      .send({ channel: 'copy' })
      .expect(200);
    assert.equal(shared.body.data.shareCount, 1);
    assert.ok(String(shared.body.data.url).includes(`?post=${postId}`));

    // Like bumps the denormalized counter.
    await request(app)
      .post(`/api/v1/posts/${postId}/like`)
      .set(auth(member.token))
      .expect(200);

    // Comments: add three, edit the first as its author.
    const commentIds: string[] = [];
    for (const body of ['First comment here', 'Second comment here', 'Third comment here']) {
      const res = await request(app)
        .post(`/api/v1/posts/${postId}/comments`)
        .set(auth(member.token))
        .send({ body })
        .expect(201);
      commentIds.push(res.body.data.comment.id as string);
    }

    const edited = await request(app)
      .patch(`/api/v1/posts/${postId}/comments/${commentIds[0]}`)
      .set(auth(member.token))
      .send({ body: 'First comment, edited' })
      .expect(200);
    assert.equal(edited.body.data.comment.body, 'First comment, edited');
    assert.ok(edited.body.data.comment.editedAt);

    // Someone else cannot edit it.
    await request(app)
      .patch(`/api/v1/posts/${postId}/comments/${commentIds[0]}`)
      .set(auth(other.token))
      .send({ body: 'Hijacked comment text' })
      .expect(403);

    // Pagination: page before the third comment returns the first two.
    const page = await request(app)
      .get(`/api/v1/posts/${postId}/comments?before=${commentIds[2]}&limit=2`)
      .set(auth(member.token))
      .expect(200);
    assert.deepEqual(
      page.body.data.items.map((c: { id: string }) => c.id),
      [commentIds[0], commentIds[1]],
    );
    assert.equal(page.body.data.nextCursor, null);

    // Feed detail reflects counters.
    const detail = await request(app)
      .get(`/api/v1/posts/${postId}`)
      .set(auth(other.token))
      .expect(200);
    assert.equal(detail.body.data.post.likeCount, 1);
    assert.equal(detail.body.data.post.commentCount, 3);
    assert.equal(detail.body.data.post.shareCount, 1);
  });
});

