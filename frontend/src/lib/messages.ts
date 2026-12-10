import { api } from './api';

export interface ConversationSummary {
  id: string;
  other: { id: string; name: string; avatarUrl: string | null; role: string };
  lastMessagePreview: string;
  lastMessageAt: string | null;
  unreadCount: number;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export interface MessagePage {
  items: ChatMessage[];
  nextCursor: string | null;
}

export function fetchConversations(): Promise<{ conversations: ConversationSummary[] }> {
  return api.get<{ conversations: ConversationSummary[] }>('/conversations');
}

/** Get-or-create the 1:1 conversation with another user. */
export function openConversation(otherUserId: string) {
  return api.post<{ conversation: ConversationSummary }>('/conversations', { otherUserId });
}

export function fetchMessages(
  conversationId: string,
  options: { before?: string; limit?: number } = {},
): Promise<MessagePage> {
  const query = new URLSearchParams();
  if (options.before) query.set('before', options.before);
  if (options.limit) query.set('limit', String(options.limit));
  const suffix = query.toString();
  return api.get<MessagePage>(`/conversations/${conversationId}/messages${suffix ? `?${suffix}` : ''}`);
}

export function sendChatMessage(conversationId: string, body: string) {
  return api.post<{ message: ChatMessage }>(`/conversations/${conversationId}/messages`, { body });
}

export function markConversationRead(conversationId: string): Promise<void> {
  return api.post<void>(`/conversations/${conversationId}/read`, {});
}
