import type { Request, Response } from 'express';
import {
  getOrCreateConversation,
  listConversations,
  listMessages,
  markConversationRead,
  sendMessage,
} from '../services/messaging.service.js';
import { sendData, sendNoContent } from '../utils/http.js';
import type { PublicConversation } from '../services/messaging.service.js';

function present(
  conversation: {
    _id: unknown;
    memberId: unknown;
    mentorId: unknown;
    lastMessagePreview: string;
    lastMessageAt: Date | string | null;
    createdAt: Date | string;
  },
  userId: string,
  other: PublicConversation['other'],
): PublicConversation {
  return {
    id: String(conversation._id),
    other,
    lastMessagePreview: conversation.lastMessagePreview,
    lastMessageAt: conversation.lastMessageAt
      ? new Date(conversation.lastMessageAt).toISOString()
      : null,
    unreadCount: 0,
    createdAt: new Date(conversation.createdAt).toISOString(),
  };
}

export async function list(req: Request, res: Response): Promise<void> {
  const conversations = await listConversations(req.auth!.userId);
  sendData(res, { conversations });
}

export async function create(req: Request, res: Response): Promise<void> {
  const { otherUserId } = req.body as { otherUserId: string };
  const conversation = await getOrCreateConversation(req.auth!.userId, otherUserId);
  const { User } = await import('../models/User.js');
  const other = await User.findById(otherUserId).select('name avatarUrl role').lean();
  sendData(res, {
    conversation: present(conversation, req.auth!.userId, {
      id: otherUserId,
      name: other?.name ?? 'LYNQQ member',
      avatarUrl: other?.avatarUrl ?? null,
      role: other?.role ?? 'user',
    }),
  }, 201);
}

export async function messages(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as { before?: string; limit: number };
  const result = await listMessages(req.params.id!, req.auth!.userId, query);
  sendData(res, result);
}

export async function send(req: Request, res: Response): Promise<void> {
  const message = await sendMessage(
    req.params.id!,
    req.auth!.userId,
    (req.body as { body: string }).body,
  );
  sendData(res, { message }, 201);
}

export async function markRead(req: Request, res: Response): Promise<void> {
  await markConversationRead(req.params.id!, req.auth!.userId);
  sendNoContent(res);
}
