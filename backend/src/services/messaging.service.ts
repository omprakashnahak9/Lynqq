import { Types } from 'mongoose';
import { AppError } from '../utils/AppError.js';
import { logger } from '../config/logger.js';
import { Conversation, Message, type IConversation, type IMessage } from '../models/Message.js';
import { User } from '../models/User.js';

export interface PublicMessage {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export interface PublicConversation {
  id: string;
  other: { id: string; name: string; avatarUrl: string | null; role: string };
  lastMessagePreview: string;
  lastMessageAt: string | null;
  unreadCount: number;
  createdAt: string;
}

export type MessageChange =
  | { type: 'message'; conversationId: string; recipientId: string; message: PublicMessage }
  | { type: 'read'; conversationId: string; recipientId: string; readerId: string };

type MessageListener = (change: MessageChange) => void;
const listeners = new Set<MessageListener>();

/** Socket layer subscribes to deliver messages and read receipts live. */
export function onMessageChanged(listener: MessageListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(change: MessageChange): void {
  for (const listener of listeners) {
    try {
      listener(change);
    } catch (error) {
      logger.warn({ err: error }, 'Message listener failed');
    }
  }
}

function pairKeyFor(a: string, b: string): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function toPublicMessage(doc: IMessage): PublicMessage {
  return {
    id: String(doc._id),
    conversationId: String(doc.conversationId),
    senderId: String(doc.senderId),
    body: doc.body,
    readAt: doc.readAt ? new Date(doc.readAt).toISOString() : null,
    createdAt: new Date(doc.createdAt).toISOString(),
  };
}

async function assertParticipant(
  conversationId: string,
  userId: string,
): Promise<IConversation> {
  const conversation = await Conversation.findById(conversationId);
  if (!conversation) throw AppError.notFound('Conversation not found.');
  if (
    String(conversation.memberId) !== userId &&
    String(conversation.mentorId) !== userId
  ) {
    throw AppError.forbidden('You are not part of this conversation.');
  }
  return conversation;
}

/** Finds or atomically creates the member<->mentor conversation for a pair. */
export async function getOrCreateConversation(
  userId: string,
  otherUserId: string,
): Promise<IConversation> {
  if (userId === otherUserId) {
    throw AppError.validation('You cannot message yourself.');
  }
  const [me, other] = await Promise.all([
    User.findById(userId).select('role').lean(),
    User.findById(otherUserId).select('role').lean(),
  ]);
  if (!me) throw AppError.unauthorized('Account no longer exists.');
  if (!other) throw AppError.notFound('User not found.');
  if (me.role !== 'mentor' && other.role !== 'mentor') {
    throw AppError.validation('Messaging is available between members and mentors.');
  }

  const memberId = me.role === 'mentor' ? otherUserId : userId;
  const mentorId = me.role === 'mentor' ? userId : otherUserId;
  const pairKey = pairKeyFor(userId, otherUserId);

  const existing = await Conversation.findOne({ pairKey });
  if (existing) return existing;

  try {
    return await Conversation.create({ pairKey, memberId, mentorId });
  } catch (error) {
    // Lost a concurrent create race on the unique pairKey — return the winner.
    if ((error as { code?: number }).code === 11000) {
      const winner = await Conversation.findOne({ pairKey });
      if (winner) return winner;
    }
    throw error;
  }
}

export async function listConversations(userId: string): Promise<PublicConversation[]> {
  const conversations = await Conversation.find({
    $or: [{ memberId: userId }, { mentorId: userId }],
  })
    .sort({ lastMessageAt: -1, updatedAt: -1 })
    .limit(100)
    .lean();

  if (conversations.length === 0) return [];

  const otherIds = conversations.map((c) =>
    String(c.memberId) === userId ? String(c.mentorId) : String(c.memberId),
  );
  const users = await User.find({ _id: { $in: otherIds } })
    .select('name avatarUrl role')
    .lean<{ _id: unknown; name: string; avatarUrl: string | null; role: string }[]>();
  const userMap = new Map(users.map((u) => [String(u._id), u]));

  const unread = await Message.aggregate<{ _id: string; count: number }>([
    {
      $match: {
        conversationId: { $in: conversations.map((c) => c._id) },
        senderId: { $ne: new Types.ObjectId(userId) },
        readAt: null,
      },
    },
    { $group: { _id: '$conversationId', count: { $sum: 1 } } },
  ]);
  const unreadByConversation = new Map(unread.map((row) => [String(row._id), row.count]));

  return conversations.map((c) => {
    const otherId = String(c.memberId) === userId ? String(c.mentorId) : String(c.memberId);
    const other = userMap.get(otherId);
    return {
      id: String(c._id),
      other: {
        id: otherId,
        name: other?.name ?? 'LYNQQ member',
        avatarUrl: other?.avatarUrl ?? null,
        role: other?.role ?? 'user',
      },
      lastMessagePreview: c.lastMessagePreview,
      lastMessageAt: c.lastMessageAt ? new Date(c.lastMessageAt).toISOString() : null,
      unreadCount: unreadByConversation.get(String(c._id)) ?? 0,
      createdAt: new Date(c.createdAt).toISOString(),
    };
  });
}

export async function listMessages(
  conversationId: string,
  userId: string,
  query: { before?: string; limit: number },
): Promise<{ items: PublicMessage[]; nextCursor: string | null }> {
  await assertParticipant(conversationId, userId);

  const filter: Record<string, unknown> = { conversationId };
  if (query.before) {
    if (!Types.ObjectId.isValid(query.before)) {
      throw AppError.validation('Invalid cursor.');
    }
    filter._id = { $lt: new Types.ObjectId(query.before) };
  }

  const docs = await Message.find(filter)
    .sort({ _id: -1 })
    .limit(query.limit + 1)
    .lean();

  const hasMore = docs.length > query.limit;
  const page = (hasMore ? docs.slice(0, query.limit) : docs).reverse();
  return {
    items: page.map(toPublicMessage),
    nextCursor: hasMore ? String(page[0]!._id) : null,
  };
}

export async function sendMessage(
  conversationId: string,
  senderId: string,
  body: string,
): Promise<PublicMessage> {
  const conversation = await assertParticipant(conversationId, senderId);
  const trimmed = body.trim();
  if (!trimmed) throw AppError.validation('Write a message first.');

  const message = await Message.create({
    conversationId,
    senderId,
    body: trimmed,
  });

  await Conversation.updateOne(
    { _id: conversationId },
    {
      $set: {
        lastMessageAt: message.createdAt,
        lastMessagePreview: trimmed.slice(0, 200),
      },
    },
  );

  const recipientId =
    String(conversation.memberId) === senderId
      ? String(conversation.mentorId)
      : String(conversation.memberId);
  const pub = toPublicMessage(message);
  emit({ type: 'message', conversationId, recipientId, message: pub });
  logger.info({ conversationId, senderId }, 'Message sent');
  return pub;
}

/** Marks every incoming message in the conversation as read by this user. */
export async function markConversationRead(
  conversationId: string,
  userId: string,
): Promise<void> {
  const conversation = await assertParticipant(conversationId, userId);
  await Message.updateMany(
    { conversationId, senderId: { $ne: userId }, readAt: null },
    { $set: { readAt: new Date() } },
  );
  const recipientId =
    String(conversation.memberId) === userId
      ? String(conversation.mentorId)
      : String(conversation.memberId);
  emit({ type: 'read', conversationId, recipientId, readerId: userId });
}
