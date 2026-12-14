import assert from 'node:assert/strict';
import { createServer, type Server as HttpServer } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { io, type Socket } from 'socket.io-client';
import type { Server as IoServer } from 'socket.io';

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
process.env.RECORDER_ENABLED = 'false';
process.env.MEETING_JOIN_EARLY_MINUTES = '10';
process.env.MEETING_JOIN_LATE_MINUTES = '20';

let mongod: MongoMemoryServer;
let httpServer: HttpServer;
let ioServer: IoServer;
let baseUrl: string;
let disconnect: () => Promise<void>;

const password = 'TestPass123';
let counter = 0;

interface Identities {
  consultationId: string;
  memberToken: string;
  mentorToken: string;
  memberId: string;
  mentorId: string;
}

function waitForEvent<T>(
  socket: Socket,
  event: string,
  predicate: (payload: T) => boolean = () => true,
  timeoutMs = 4000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for ${event}`));
    }, timeoutMs);
    const handler = (payload: T): void => {
      if (!predicate(payload)) return;
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(payload);
    };
    socket.on(event, handler);
  });
}

function waitForConnect(socket: Socket, timeoutMs = 4000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out connecting')), timeoutMs);
    socket.once('connect', () => {
      clearTimeout(timer);
      resolve();
    });
    socket.once('connect_error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

async function seedConsultation(): Promise<Identities> {
  const { User } = await import('../src/models/User.js');
  const { Wallet } = await import('../src/models/Wallet.js');
  const { ProfessionalApplication } = await import('../src/models/ProfessionalApplication.js');
  const { signAccessToken } = await import('../src/services/token.service.js');
  const { acceptConsultation, bookConsultation } = await import(
    '../src/services/consultation.service.js'
  );

  counter += 1;
  const suffix = `${Date.now()}.${counter}`;
  const member = await User.create({
    name: 'Socket Member',
    email: `socket.member.${suffix}@example.com`,
    provider: 'email',
    role: 'user', phoneCountry: 'IN', phoneNumber: '9876543210',
    emailVerified: true,
    onboardingCompleted: true,
  });
  await Wallet.create({ userId: member._id, balancePaise: 50_000, transactions: [] });

  const mentor = await User.create({
    name: 'Socket Mentor',
    email: `socket.mentor.${suffix}@example.com`,
    provider: 'email',
    role: 'mentor', phoneCountry: 'IN', phoneNumber: '9876543210',
    emailVerified: true,
    onboardingCompleted: true,
  });
  await ProfessionalApplication.create({
    userId: mentor._id,
    roleTitle: 'Principal Engineer',
    company: 'LYNQQ',
    headlineRole: 'Principal Engineer at LYNQQ',
    sector: 'Product & AI',
    experienceYears: '8–12 years',
    hourlyRate: 200,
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

  const booking = await bookConsultation(String(member._id), {
    mentorId: String(mentor._id),
    topic: 'Socket namespace probe',
    durationMinutes: 30,
    scheduledAt: new Date(Date.now() + 60 * 60 * 1000),
  });
  await acceptConsultation(String(mentor._id), 'mentor', booking.id);

  return {
    consultationId: booking.id,
    memberId: String(member._id),
    mentorId: String(mentor._id),
    memberToken: await signAccessToken({
      userId: String(member._id),
      role: 'user', phoneCountry: 'IN', phoneNumber: '9876543210',
      tokenVersion: member.tokenVersion,
    }),
    mentorToken: await signAccessToken({
      userId: String(mentor._id),
      role: 'mentor', phoneCountry: 'IN', phoneNumber: '9876543210',
      tokenVersion: mentor.tokenVersion,
    }),
  };
}

function meetingSocket(token: string, consultationId: string): Socket {
  return io(`${baseUrl}/meeting`, {
    auth: { token, kind: 'user', consultationId },
    transports: ['websocket'],
    reconnection: false,
  });
}

before(async () => {
  mongod = await MongoMemoryServer.create({ instance: { dbName: 'lynqq-socket-test' } });
  process.env.DATABASE_URL = mongod.getUri('lynqq-socket-test');

  const database = await import('../src/config/database.js');
  const { createApp } = await import('../src/app.js');
  const { attachSocketServer } = await import('../src/realtime/socket.js');

  await database.connectDatabase(process.env.DATABASE_URL);
  disconnect = database.disconnectDatabase;

  httpServer = createServer(createApp());
  ioServer = attachSocketServer(httpServer);
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw new Error('Server did not bind');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  ioServer?.close();
  await new Promise<void>((resolve) => httpServer?.close(() => resolve()));
  await disconnect();
  await mongod.stop();
});

describe('meeting sockets', () => {
  it('routes participants into the /meeting namespace and exchanges peers', async () => {
    const identities = await seedConsultation();
    const member = meetingSocket(identities.memberToken, identities.consultationId);

    const memberPeers = waitForEvent<{ peers: unknown[] }>(member, 'peers');
    await waitForConnect(member);
    assert.deepEqual((await memberPeers).peers, []);

    const memberSawMentor = waitForEvent<{ socketId: string; kind: string }>(
      member,
      'peer-joined',
      (payload) => payload.kind === 'user',
    );

    const mentor = meetingSocket(identities.mentorToken, identities.consultationId);
    const mentorPeers = waitForEvent<{ peers: Array<{ socketId: string }> }>(
      mentor,
      'peers',
      (payload) => payload.peers.length > 0,
    );
    await waitForConnect(mentor);

    const peers = await mentorPeers;
    assert.equal(peers.peers.length, 1);
    assert.equal(peers.peers[0].socketId, member.id);

    const joined = await memberSawMentor;
    assert.equal(joined.socketId, mentor.id);

    member.disconnect();
    mentor.disconnect();
  });

  it('rejects a user who is not part of the consultation', async () => {
    const identities = await seedConsultation();
    const { User } = await import('../src/models/User.js');
    const { signAccessToken } = await import('../src/services/token.service.js');

    counter += 1;
    const stranger = await User.create({
      name: 'Socket Stranger',
      email: `socket.stranger.${Date.now()}.${counter}@example.com`,
      provider: 'email',
      role: 'user', phoneCountry: 'IN', phoneNumber: '9876543210',
      emailVerified: true,
      onboardingCompleted: true,
    });
    const strangerToken = await signAccessToken({
      userId: String(stranger._id),
      role: 'user', phoneCountry: 'IN', phoneNumber: '9876543210',
      tokenVersion: stranger.tokenVersion,
    });

    const socket = meetingSocket(strangerToken, identities.consultationId);
    const error = await new Promise<Error>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out connecting')), 4000);
      socket.once('connect', () => {
        clearTimeout(timer);
        reject(new Error('Stranger unexpectedly joined the meeting'));
      });
      socket.once('connect_error', (connectError) => {
        clearTimeout(timer);
        resolve(connectError);
      });
    });

    assert.match(error.message, /not part of this session/i);
    socket.disconnect();
  });

  it('pushes consultation-updated to the other participant dashboard live', async () => {
    const identities = await seedConsultation();
    const { cancelConsultation } = await import('../src/services/consultation.service.js');

    const mentorPresence = io(baseUrl, {
      auth: { token: identities.mentorToken },
      transports: ['websocket'],
      reconnection: false,
    });
    await waitForConnect(mentorPresence);
    // Give the server connection handler a moment to register presence.
    await new Promise((resolve) => setTimeout(resolve, 150));

    const updated = waitForEvent<{
      consultationId: string;
      type: string;
      status: string;
    }>(mentorPresence, 'consultation-updated');

    await cancelConsultation(identities.memberId, 'user', identities.consultationId, 'test');

    const payload = await updated;
    assert.equal(payload.consultationId, identities.consultationId);
    assert.equal(payload.type, 'cancelled');
    assert.equal(payload.status, 'cancelled');

    mentorPresence.disconnect();
  });

  it('delivers chat messages and read receipts over presence sockets', async () => {
    const identities = await seedConsultation();
    const { getOrCreateConversation, sendMessage, markConversationRead } = await import(
      '../src/services/messaging.service.js'
    );

    const memberPresence = io(baseUrl, {
      auth: { token: identities.memberToken },
      transports: ['websocket'],
      reconnection: false,
    });
    const mentorPresence = io(baseUrl, {
      auth: { token: identities.mentorToken },
      transports: ['websocket'],
      reconnection: false,
    });
    await Promise.all([waitForConnect(memberPresence), waitForConnect(mentorPresence)]);
    await new Promise((resolve) => setTimeout(resolve, 150));

    const conversation = await getOrCreateConversation(identities.memberId, identities.mentorId);
    const conversationId = String(conversation._id);

    const mentorReceived = waitForEvent<{ conversationId: string; message: { body: string } }>(
      mentorPresence,
      'message-received',
      (payload) => payload.conversationId === conversationId,
    );
    const sent = await sendMessage(conversationId, identities.memberId, 'Realtime hello');
    const delivered = await mentorReceived;
    assert.equal(delivered.message.body, 'Realtime hello');
    assert.equal(delivered.message.id, sent.id);

    const memberRead = waitForEvent<{ conversationId: string; readerId: string }>(
      memberPresence,
      'messages-read',
      (payload) => payload.conversationId === conversationId,
    );
    await markConversationRead(conversationId, identities.mentorId);
    const receipt = await memberRead;
    assert.equal(receipt.readerId, identities.mentorId);

    memberPresence.disconnect();
    mentorPresence.disconnect();
  });
});

