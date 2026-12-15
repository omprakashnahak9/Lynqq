import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { isDatabaseReady } from '../config/database.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Consultation } from '../models/Consultation.js';
import { User } from '../models/User.js';
import {
  acceptConsultation as acceptConsultationRecord,
  beginMemberBilling as beginMemberBillingRecord,
  declineConsultation as declineConsultationRecord,
  endConsultationForPresence,
  expireInstantRequest,
  INSTANT_REQUEST_TTL_MS,
  onBillingEnded,
  onBillingUpdate,
  onConsultationChanged,
  onSessionReminder,
  scheduleAllSessionReminders,
} from '../services/consultation.service.js';
import { onWithdrawalChanged } from '../services/withdrawal.service.js';
import { sendPushToUser } from '../services/push.service.js';
import { onPostEngagement } from '../services/post.service.js';
import { notifyMentorFree, onMentorFree } from '../services/notify.service.js';
import { onMessageChanged } from '../services/messaging.service.js';
import { verifyRecorderToken } from '../services/meeting.service.js';
import { iceServers } from '../services/meeting.service.js';
import { verifyAccessToken } from '../services/token.service.js';

interface SocketData {
  kind: 'user' | 'recorder' | 'presence';
  consultationId: string;
  userId: string | null;
  name: string;
  isMember?: boolean;
}

interface SignalPayload {
  to?: unknown;
  description?: unknown;
  candidate?: unknown;
}

const ROOMS = new Map<string, Set<string>>();
// userId -> all live presence socketIds (a user can hold several: dashboard
// hook + instant-connect notifications + multiple tabs).
const ONLINE_USERS = new Map<string, Set<string>>();
const ADMIN_SOCKETS = new Set<string>(); // presence socketIds of online admins
const INSTANT_EXPIRY_TIMERS = new Map<string, ReturnType<typeof setTimeout>>();

function clearInstantExpiry(consultationId: string): void {
  const timer = INSTANT_EXPIRY_TIMERS.get(consultationId);
  if (timer) clearTimeout(timer);
  INSTANT_EXPIRY_TIMERS.delete(consultationId);
}

function trackOnline(userId: string, socketId: string): void {
  let sockets = ONLINE_USERS.get(userId);
  if (!sockets) {
    sockets = new Set<string>();
    ONLINE_USERS.set(userId, sockets);
  }
  sockets.add(socketId);
}

/** Returns true when the removed socket was the user's last live socket. */
function untrackOnline(userId: string, socketId: string): boolean {
  const sockets = ONLINE_USERS.get(userId);
  if (!sockets) return true;
  sockets.delete(socketId);
  if (sockets.size === 0) {
    ONLINE_USERS.delete(userId);
    return true;
  }
  return false;
}

function primarySocket(userId: string): string | undefined {
  return ONLINE_USERS.get(userId)?.values().next().value as string | undefined;
}

function allSockets(userId: string): string[] {
  return [...(ONLINE_USERS.get(userId) ?? [])];
}
let io: Server | null = null;

function roomName(consultationId: string): string {
  return `consultation:${consultationId}`;
}

function recorderTimers(): Map<string, NodeJS.Timeout> {
  if (!io) return new Map();
  const holder = io as unknown as { __recorderTimers?: Map<string, NodeJS.Timeout> };
  holder.__recorderTimers ??= new Map();
  return holder.__recorderTimers;
}

function participantSockets(consultationId: string): Socket[] {
  if (!io) return [];
  const namespace = io.of('/meeting');
  const ids = ROOMS.get(consultationId) ?? new Set<string>();
  return [...ids]
    .map((id) => namespace.sockets.get(id))
    .filter((socket): socket is Socket => Boolean(socket));
}

function broadcast(consultationId: string, event: string, payload: unknown): void {
  io?.of('/meeting').to(roomName(consultationId)).emit(event, payload);
}

/** Pushes an event to one user's dashboard (presence) socket, if online. */
function notifyUser(userId: string, event: string, payload: unknown): void {
  const sockets = allSockets(userId);
  if (sockets.length > 0) io?.of('/').to(sockets).emit(event, payload);
}

/**
 * Instant-connect events go to EVERY live socket of the user (phone PWA +
 * desktop tab + ...). Emitting to only the primary socket meant the mentor
 * card appeared on whichever device connected first — often a background
 * tab — while the device in hand showed nothing.
 */
function emitToUserSockets(userId: string, event: string, payload: unknown): void {
  const sockets = allSockets(userId);
  if (sockets.length > 0) io?.of('/').to(sockets).emit(event, payload);
}

function stopRecordingFor(consultationId: string): void {
  broadcast(consultationId, 'stop-recording', { reason: 'ended' });
}

function scheduleRecorderLimit(consultationId: string): void {
  const timers = recorderTimers();
  if (timers.has(consultationId)) return;
  const timer = setTimeout(() => {
    logger.info({ consultationId }, 'Recording reached its maximum duration');
    stopRecordingFor(consultationId);
  }, env.RECORDER_MAX_MINUTES * 60_000);
  timer.unref();
  timers.set(consultationId, timer);
}

function clearRecorderLimit(consultationId: string): void {
  const timers = recorderTimers();
  const timer = timers.get(consultationId);
  if (timer) {
    clearTimeout(timer);
    timers.delete(consultationId);
  }
}

async function authenticateSocket(socket: Socket): Promise<SocketData> {
  const auth = (socket.handshake.auth ?? {}) as {
    token?: unknown;
    kind?: unknown;
    consultationId?: unknown;
  };
  const token = typeof auth.token === 'string' ? auth.token : '';
  if (!token) throw new Error('Missing meeting token.');

  if (auth.kind === 'recorder') {
    const claims = await verifyRecorderToken(token);
    const consultation = await Consultation.findById(claims.consultationId).select(
      'status recording.status',
    );
    if (!consultation) throw new Error('Session not found.');
    if (!['accepted', 'in_progress'].includes(consultation.status)) {
      throw new Error('This session is not live.');
    }
    return {
      kind: 'recorder',
      consultationId: String(claims.consultationId),
      userId: null,
      name: 'LYNQQ Recorder',
    };
  }

  const claims = await verifyAccessToken(token);
  const user = await User.findById(claims.userId).select('name role tokenVersion').lean();
  if (!user) throw new Error('Account no longer exists.');
  if (user.tokenVersion !== claims.tokenVersion || user.role !== claims.role) {
    throw new Error('Your session is no longer valid.');
  }

  const consultationId =
    typeof auth.consultationId === 'string' ? auth.consultationId.trim() : '';
  if (!consultationId) throw new Error('Missing session identifier.');

  const consultation = await Consultation.findById(consultationId).select(
    'memberId mentorId status',
  );
  if (!consultation) throw new Error('Session not found.');
  const userId = String(user._id);
  const isParticipant =
    String(consultation.memberId) === userId || String(consultation.mentorId) === userId;
  if (!isParticipant) throw new Error('You are not part of this session.');
  if (!['accepted', 'in_progress'].includes(consultation.status)) {
    throw new Error('This session is not live.');
  }

  return {
    kind: 'user',
    consultationId,
    userId,
    name: user.name,
    isMember: String(consultation.memberId) === userId,
  };
}

export function attachSocketServer(server: HttpServer): Server {
  io = new Server(server, {
    cors: {
      origin(origin, callback) {
        if (!origin || env.allowedOrigins.includes(origin) || !env.isProduction) {
          callback(null, true);
          return;
        }
        callback(new Error('Origin not allowed'));
      },
      credentials: true,
    },
    maxHttpBufferSize: 1_000_000,
    pingTimeout: 25_000,
    pingInterval: 20_000,
  });

  // Main namespace for presence and instant connect
  const mainNamespace = io.of('/');

  mainNamespace.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth.token as string | undefined;
      if (!token) throw new Error('Missing auth token');

      const claims = await verifyAccessToken(token);
      const user = await User.findById(claims.userId).select('name role tokenVersion mentorAvailable').lean();
      if (!user) throw new Error('Account no longer exists.');
      if (user.tokenVersion !== claims.tokenVersion || user.role !== claims.role) {
        throw new Error('Your session is no longer valid.');
      }

      socket.data.userId = String(user._id);
      socket.data.userName = user.name;
      socket.data.userRole = user.role;
      socket.data.mentorAvailable = user.mentorAvailable !== false;
      next();
    } catch (error) {
      next(new Error(error instanceof Error ? error.message : 'Unauthorised'));
    }
  });

  mainNamespace.on('connection', async (socket) => {
    const userId = socket.data.userId as string;
    const userName = socket.data.userName as string;

    // Track online status. A mentor who toggled themselves offline stays
    // offline even though their presence socket is connected.
    trackOnline(userId, socket.id);
    if (socket.data.userRole === 'admin') ADMIN_SOCKETS.add(socket.id);
    const effectiveOnline = socket.data.mentorAvailable !== false;
    await User.findByIdAndUpdate(userId, {
      isOnline: effectiveOnline,
      lastSeenAt: new Date(),
      socketId: socket.id,
    });
    if (socket.data.userRole === 'mentor') {
      broadcastMentorPresence(userId, effectiveOnline);
    }


    logger.info({ userId, socketId: socket.id }, 'User connected');

    // Handle instant connect request
    socket.on('instant-connect-request', async (data: { mentorId: string; consultationId: string }) => {
      const scheduleExpiry = (consultationId: string): void => {
        const existing = INSTANT_EXPIRY_TIMERS.get(consultationId);
        if (existing) clearTimeout(existing);
        const timer = setTimeout(() => {
          INSTANT_EXPIRY_TIMERS.delete(consultationId);
          void (async () => {
            const expired = await expireInstantRequest(consultationId);
            if (!expired) return;
            emitToUserSockets(expired.memberId, 'instant-connect-declined', {
              requestId: consultationId,
              reason: 'expired',
            });
            emitToUserSockets(expired.mentorId, 'instant-connect-expired', {
              requestId: consultationId,
            });
          })().catch((error) => {
            logger.error({ err: error, consultationId }, 'Instant request expiry failed');
          });
        }, INSTANT_REQUEST_TTL_MS);
        timer.unref?.();
        INSTANT_EXPIRY_TIMERS.set(consultationId, timer);
      };
      try {
        const mentor = await User.findById(data.mentorId).select('mentorAvailable').lean();
        if (!mentor || mentor.mentorAvailable === false) {
          socket.emit('instant-connect-error', { message: 'Mentor is not online' });
          return;
        }
        const mentorSocketId = primarySocket(data.mentorId);
        if (!mentorSocketId) {
          socket.emit('instant-connect-error', { message: 'Mentor is not online' });
          return;
        }

        const busy = await Consultation.exists({
          mentorId: data.mentorId,
          status: 'in_progress',
        });
        if (busy) {
          socket.emit('instant-connect-error', {
            message: 'Mentor is currently in a meeting',
          });
          return;
        }

        const requestId = data.consultationId; // Use consultation ID as request ID

        // Send notification to mentor (all live sockets/devices)
        emitToUserSockets(data.mentorId, 'instant-connect-notification', {
          requestId,
          consultationId: data.consultationId,
          from: {
            id: userId,
            name: userName,
          },
          timestamp: new Date().toISOString(),
        });

        logger.info({ userId, mentorId: data.mentorId, requestId, consultationId: data.consultationId }, 'Instant connect request sent');

        scheduleExpiry(data.consultationId);
        socket.emit('instant-connect-sent', { requestId, consultationId: data.consultationId });
      } catch (error) {
        logger.error({ error, userId }, 'Failed to send instant connect request');
        socket.emit('instant-connect-error', { message: 'Failed to send request' });
      }
    });

    // Handle mentor accepting instant connect
    socket.on('instant-connect-accept', async (data: { requestId: string; userId: string }) => {
      try {
        const userSocketId = primarySocket(data.userId);
        if (!userSocketId) {
          socket.emit('instant-connect-error', { message: 'User is no longer online' });
          return;
        }

        // Extract consultation ID from requestId if it was embedded
        // Or lookup the consultation that was just created
        const consultationId = data.requestId.replace('instant-', '');
        clearInstantExpiry(consultationId);

        // Persist the acceptance BEFORE notifying the member, otherwise the
        // member's join races ahead of the DB update and gets a 409
        // ("mentor has not accepted yet"). Idempotent in the service.
        try {
          await acceptConsultationRecord(userId, 'mentor', consultationId);
        } catch (acceptError) {
          logger.error({ error: acceptError, userId, consultationId }, 'Failed to persist instant-connect acceptance');
          socket.emit('instant-connect-error', { message: 'Failed to accept request. Please try again.' });
          return;
        }

        // Notify user that mentor accepted with the consultation ID
        emitToUserSockets(data.userId, 'instant-connect-accepted', {
          requestId: data.requestId,
          mentorId: userId,
          consultationId,
        });

        // Also notify the mentor with the consultation ID
        socket.emit('instant-connect-accepted', {
          requestId: data.requestId,
          userId: data.userId,
          consultationId,
        });

        logger.info({ mentorId: userId, userId: data.userId, requestId: data.requestId, consultationId }, 'Instant connect accepted');
      } catch (error) {
        logger.error({ error, userId }, 'Failed to accept instant connect');
        socket.emit('instant-connect-error', { message: 'Failed to accept request' });
      }
    });

    // Handle mentor declining instant connect
    socket.on('instant-connect-decline', async (data: { requestId: string; userId: string }) => {
      try {
        // Persist the decline (which refunds the member's hold) before notifying.
        const consultationId = data.requestId.replace('instant-', '');
        clearInstantExpiry(consultationId);
        try {
          await declineConsultationRecord(userId, 'mentor', consultationId);
        } catch (declineError) {
          logger.error({ error: declineError, userId, consultationId }, 'Failed to persist instant-connect decline');
        }

        emitToUserSockets(data.userId, 'instant-connect-declined', {
          requestId: data.requestId,
        });

        logger.info({ mentorId: userId, userId: data.userId, requestId: data.requestId }, 'Instant connect declined');
      } catch (error) {
        logger.error({ error, userId }, 'Failed to decline instant connect');
      }
    });

    socket.on('disconnect', async () => {
      ADMIN_SOCKETS.delete(socket.id);
      // Only the LAST live socket for this user takes them offline; a second
      // tab/instance disconnecting must not clobber the remaining session.
      const wasLastSocket = untrackOnline(userId, socket.id);
      if (!wasLastSocket) {
        logger.info({ userId, socketId: socket.id }, 'Presence socket closed; other sockets remain');
        return;
      }
      await User.findByIdAndUpdate(userId, {
        isOnline: false,
        lastSeenAt: new Date(),
        socketId: null,
      });
      if (socket.data.userRole === 'mentor') {
        broadcastMentorPresence(userId, false);
      }

      logger.info({ userId, socketId: socket.id }, 'User disconnected');
    });
  });

  // Meeting namespace (existing functionality)
  const meetingNamespace = io.of('/meeting');

  // Dashboard live updates: every consultation lifecycle change (booking,
  // acceptance, ending, recording ready/failed, summary) is pushed to both
  // participants so neither side has to refresh to see it.
  onConsultationChanged((change) => {
    const payload = {
      consultationId: change.consultationId,
      type: change.type,
      status: change.status,
      actorId: change.actorId,
      mentorId: change.mentorId,
      memberId: change.memberId,
    };
    notifyUser(change.memberId, 'consultation-updated', payload);
    notifyUser(change.mentorId, 'consultation-updated', payload);
    // Offline push: the member is told even with the browser closed when the
    // mentor accepts or declines (covers instant-connect socket + REST paths,
    // including expiry-driven declines).
    if (change.type === 'accepted' || change.type === 'declined') {
      const accepted = change.type === 'accepted';
      void (async () => {
        const [doc, mentor] = await Promise.all([
          Consultation.findById(change.consultationId)
            .select('topic')
            .lean<{ topic: string } | null>(),
          User.findById(change.mentorId).select('name').lean<{ name: string } | null>(),
        ]);
        const mentorName = mentor?.name ?? 'Your mentor';
        const topic = doc?.topic ? ` (${doc.topic})` : '';
        await sendPushToUser(change.memberId, {
          title: accepted ? `${mentorName} accepted your session` : `${mentorName} declined your session`,
          body: accepted
            ? `Your session${topic} was accepted. Tap to join the meeting.`
            : `Your session request${topic} was declined or expired. Tap to browse other mentors.`,
          url: '/',
        });
      })().catch((error) => {
        logger.warn({ err: error, consultationId: change.consultationId }, 'Accept/decline push failed');
      });
    }
    // The room needs to know the recorder never joined, otherwise the agent
    // overlay waits on "not connected yet" for the whole call. The reason is
    // surfaced so the failure is diagnosable without server-log access.
    if (change.type === 'recording-failed') {
      void Consultation.findById(change.consultationId)
        .select('recording.error')
        .lean<{ recording: { error: string | null } } | null>()
        .then((doc) => {
          broadcast(change.consultationId, 'recording-state', {
            status: 'failed',
            reason: doc?.recording.error ?? null,
          });
        })
        .catch(() => {
          broadcast(change.consultationId, 'recording-state', { status: 'failed' });
        });
    }
    // Offline push: a brand-new booking/instant request reaches the mentor
    // even with the app closed (instant requests expire in 5 minutes).
    if (change.type === 'created') {
      void (async () => {
        const [doc, member] = await Promise.all([
          Consultation.findById(change.consultationId)
            .select('topic')
            .lean<{ topic: string } | null>(),
          User.findById(change.memberId).select('name').lean<{ name: string } | null>(),
        ]);
        const memberName = member?.name ?? 'A member';
        const topic = doc?.topic ? `: ${doc.topic}` : '';
        await sendPushToUser(change.mentorId, {
          title: 'New session request',
          body: `${memberName} wants to connect${topic}. Tap to respond.`,
          url: '/',
        });
      })().catch((error) => {
        logger.warn({ err: error, consultationId: change.consultationId }, 'New-request push failed');
      });
    }
    // Mentor busy/free transitions drive directory state and notify-me users.
    if (change.type === 'in_progress') {
      broadcastMentorPresence(change.mentorId, true, true);
    } else if (change.type === 'completed') {
      broadcastMentorPresence(change.mentorId, undefined, false);
      void notifyMentorFree(change.mentorId).catch((error) => {
        logger.warn({ err: error, mentorId: change.mentorId }, 'Mentor-free notification failed');
      });
    }
  });

  // Members waiting on a busy mentor get told the moment they are free.
  onMentorFree(({ mentorId, userIds }) => {
    for (const userId of userIds) {
      notifyUser(userId, 'mentor-available', { mentorId });
    }
  });

  // Withdrawal flow: new requests go to every online admin; decisions go to
  // the requesting mentor (their wallet balance changes either way).
  onWithdrawalChanged((change) => {
    const payload = {
      withdrawalId: change.withdrawalId,
      type: change.type,
      status: change.status,
    };
    if (ADMIN_SOCKETS.size > 0) {
      io?.of('/').to([...ADMIN_SOCKETS]).emit('withdrawal-updated', payload);
    }
    notifyUser(change.mentorId, 'withdrawal-updated', payload);
  });

  // Scheduled-session reminders: "starting soon" (15 min before) and
  // "join window open" go to both participants.
  onSessionReminder((reminder) => {
    const payload = {
      consultationId: reminder.consultationId,
      kind: reminder.kind,
      scheduledAt: reminder.scheduledAt,
      status: reminder.status,
    };
    notifyUser(reminder.memberId, 'session-reminder', payload);
    notifyUser(reminder.mentorId, 'session-reminder', payload);
  });
  if (isDatabaseReady()) {
    void scheduleAllSessionReminders().catch((error) => {
      logger.error({ err: error }, 'Failed to schedule session reminders at startup');
    });
  }

  // Post engagement: broadcast to EVERY signed-in viewer so like/comment/
  // share counts update realtime everywhere; clients toast only the author.
  onPostEngagement((event) => {
    io?.of('/').emit('post-engagement', {
      postId: event.postId,
      type: event.type,
      actorId: event.actorId,
      postAuthorId: event.postAuthorId,
      counts: event.counts,
      comment: event.comment,
      commentId: event.commentId,
    });
  });

  // Chat delivery: new messages and read receipts go to the other
  // participant's dashboard socket(s) instantly.
  onMessageChanged((change) => {
    if (change.type === 'message') {
      notifyUser(change.recipientId, 'message-received', {
        conversationId: change.conversationId,
        message: change.message,
      });
    } else {
      notifyUser(change.recipientId, 'messages-read', {
        conversationId: change.conversationId,
        readerId: change.readerId,
      });
    }
  });

  // Live metering hooks: push cost to the room and end the session for both
  // participants when the wallet can no longer cover the next minute.
  onBillingUpdate(({ consultationId, billedMinutes, chargePaise, ratePaisePerMinute, mentorEarningPaise, commissionPaise }) => {
    broadcast(consultationId, 'billing-update', {
      billedMinutes,
      charge: Math.round(chargePaise) / 100,
      ratePerMinute: Math.round(ratePaisePerMinute) / 100,
      // Final settlement only (undefined on live per-minute ticks).
      ...(mentorEarningPaise !== undefined
        ? { mentorEarning: Math.round(mentorEarningPaise) / 100 }
        : {}),
      ...(commissionPaise !== undefined
        ? { commission: Math.round(commissionPaise) / 100 }
        : {}),
    });
  });
  onBillingEnded((consultationId, reason) => {
    stopRecordingFor(consultationId);
    clearRecorderLimit(consultationId);
    broadcast(consultationId, 'meeting-ended', { status: 'completed', reason });
    // The recorder still has to upload its file; reflect that instead of
    // leaving the room showing a live "Recording" pill after the end.
    broadcast(consultationId, 'recording-state', { status: 'processing' });
  });

  // A dropped member socket gets a short grace period so a refresh or a mobile
  // network blip does not instantly end a paid session.
  const memberLeaveTimers = new Map<string, NodeJS.Timeout>();

  meetingNamespace.use(async (socket, next) => {
    try {
      socket.data.session = await authenticateSocket(socket);
      next();
    } catch (error) {
      next(new Error(error instanceof Error ? error.message : 'Unauthorised meeting.'));
    }
  });

  meetingNamespace.on('connection', (socket) => {
    const session = socket.data.session as SocketData;
    const room = roomName(session.consultationId);

    if (session.kind === 'user' && session.isMember) {
      const pendingEnd = memberLeaveTimers.get(session.consultationId);
      if (pendingEnd) {
        clearTimeout(pendingEnd);
        memberLeaveTimers.delete(session.consultationId);
      }
      void beginMemberBillingRecord(session.consultationId).catch((error) => {
        logger.error(
          { err: error, consultationId: session.consultationId },
          'Could not start member billing',
        );
      });
    }

    socket.join(room);
    const members = ROOMS.get(session.consultationId) ?? new Set<string>();
    members.add(socket.id);
    ROOMS.set(session.consultationId, members);

    const peers = [...members]
      .filter((id) => id !== socket.id)
      .map((id) => {
        const peer = meetingNamespace.sockets.get(id);
        const peerSession = peer?.data.session as SocketData | undefined;
        return {
          socketId: id,
          kind: peerSession?.kind ?? 'user',
          name: peerSession?.name ?? 'Participant',
        };
      });

    socket.emit('peers', { peers });
    socket.emit('ice-servers', { iceServers: iceServers() });
    // Late joiners and reloads must see the current recorder state instead of
    // waiting for the next transition event.
    void Consultation.findById(session.consultationId)
      .select('recording.status recording.error')
      .lean<{ recording: { status: string; error: string | null } } | null>()
      .then((doc) => {
        if (doc) {
          socket.emit('recording-state', {
            status: doc.recording.status,
            reason: doc.recording.error ?? null,
          });
        }
      })
      .catch((error: unknown) => {
        logger.warn({ err: error, consultationId: session.consultationId }, 'Could not send recording state');
      });
    socket.to(room).emit('peer-joined', {
      socketId: socket.id,
      kind: session.kind,
      name: session.name,
    });

    logger.info(
      { consultationId: session.consultationId, socketId: socket.id, kind: session.kind },
      'Meeting socket joined',
    );

    socket.on('signal', (payload: SignalPayload) => {
      const to = typeof payload?.to === 'string' ? payload.to : '';
      if (!to) return;
      const target = meetingNamespace.sockets.get(to);
      const targetSession = target?.data.session as SocketData | undefined;
      if (!target || targetSession?.consultationId !== session.consultationId) return;

      target.emit('signal', {
        from: socket.id,
        description: payload.description ?? null,
        candidate: payload.candidate ?? null,
      });
    });

    socket.on('recorder-ready', () => {
      if (session.kind !== 'recorder') return;
      scheduleRecorderLimit(session.consultationId);
      broadcast(session.consultationId, 'recording-state', { status: 'recording' });
    });

    socket.on('recorder-finished', () => {
      if (session.kind !== 'recorder') return;
      clearRecorderLimit(session.consultationId);
      broadcast(session.consultationId, 'recording-state', { status: 'processing' });
    });

    socket.on('leave-meeting', () => {
      if (session.kind === 'user' && session.isMember) {
        void endConsultationForPresence(session.consultationId, 'member-left');
      }
    });

    socket.on('disconnect', (reason) => {
      members.delete(socket.id);
      if (members.size === 0) ROOMS.delete(session.consultationId);

      socket.to(room).emit('peer-left', { socketId: socket.id });

      if (session.kind === 'recorder') {
        clearRecorderLimit(session.consultationId);
      }

      const remainingUsers = participantSockets(session.consultationId).filter(
        (peer) => (peer.data.session as SocketData).kind === 'user',
      );
      if (remainingUsers.length === 0) {
        // Nobody is left to record; ask the recorder to wrap up and upload.
        stopRecordingFor(session.consultationId);
      }

      if (session.kind === 'user' && session.isMember) {
        const consultationId = session.consultationId;
        const timer = setTimeout(() => {
          memberLeaveTimers.delete(consultationId);
          const memberStillPresent = participantSockets(consultationId).some((peer) => {
            const peerSession = peer.data.session as SocketData;
            return peerSession.kind === 'user' && peerSession.isMember;
          });
          if (!memberStillPresent) {
            void endConsultationForPresence(consultationId, 'member-left');
          }
        }, 10_000);
        timer.unref();
        memberLeaveTimers.set(consultationId, timer);
      }

      logger.info(
        { consultationId: session.consultationId, socketId: socket.id, reason },
        'Meeting socket left',
      );
    });
  });

  return io;
}

/** Broadcasts a mentor's effective online/in-meeting status to every dashboard. */
export function broadcastMentorPresence(
  mentorId: string,
  isOnline?: boolean,
  isInMeeting?: boolean,
): void {
  io?.of('/').emit('mentor-presence-updated', { mentorId, isOnline, isInMeeting });
}

/**
 * Force-disconnects every live socket of a user (used on new-device login:
 * the previous device is signed out immediately, sockets included).
 */
export function disconnectUserSockets(userId: string): void {
  if (!io) return;
  for (const socketId of allSockets(userId)) {
    io.of('/').sockets.get(socketId)?.disconnect(true);
  }
  const meeting = io.of('/meeting');
  for (const socket of meeting.sockets.values()) {
    const session = socket.data.session as { userId?: string } | undefined;
    if (session?.userId === userId) socket.disconnect(true);
  }
}

/** Sends a control event into a consultation room if anyone is connected. */
export function broadcastConsultation(
  consultationId: string,
  event: string,
  payload: unknown,
): void {
  broadcast(consultationId, event, payload);
}

/** Stops recording when a session is completed, cancelled or declined. */
export function endMeetingRoom(consultationId: string, status: string): void {
  broadcast(consultationId, 'consultation-updated', { status });
  if (status !== 'accepted' && status !== 'in_progress') {
    stopRecordingFor(consultationId);
    clearRecorderLimit(consultationId);
    broadcast(consultationId, 'meeting-ended', { status });
    broadcast(consultationId, 'recording-state', { status: 'processing' });
  }
}
