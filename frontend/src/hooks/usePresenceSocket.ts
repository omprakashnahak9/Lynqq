import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { getAccessToken, onSessionRefreshed, socketBaseUrl } from '../lib/api';
import {
  startIncomingCallVibration,
  stopAllIncomingCallVibration,
  stopIncomingCallVibration,
} from '../lib/incomingCallAlert';

interface InstantConnectNotification {
  requestId: string;
  consultationId: string;
  from: {
    id: string;
    name: string;
  };
  timestamp: string;
}

export interface ConsultationUpdateEvent {
  consultationId: string;
  type: string;
  status: string;
  actorId?: string;
  mentorId?: string;
  memberId?: string;
}

export interface WithdrawalUpdateEvent {
  withdrawalId: string;
  type: string;
  status: string;
}

export interface MentorPresenceEvent {
  mentorId: string;
  isOnline?: boolean;
  isInMeeting?: boolean;
}

export interface MentorAvailableEvent {
  mentorId: string;
}

export interface PostEngagementEvent {
  postId: string;
  type: 'like' | 'unlike' | 'comment' | 'comment-deleted' | 'share' | 'bookmark';
  actorId: string;
  /** Post author id (broadcast to everyone; toasts fire only for the author). */
  postAuthorId?: string;
  /** Full updated counters for realtime count displays. */
  counts?: {
    likeCount: number;
    commentCount: number;
    shareCount: number;
    bookmarkCount: number;
  };
  /** New comment payload for live insertion into open comment panels. */
  comment?: {
    id: string;
    body: string;
    createdAt: string;
    editedAt: string | null;
    author: { id: string; name: string; avatarUrl: string | null };
  };
  /** Deleted comment id for live removal. */
  commentId?: string;
}

export interface MessageReceivedEvent {
  conversationId: string;
  message: {
    id: string;
    conversationId: string;
    senderId: string;
    body: string;
    readAt: string | null;
    createdAt: string;
  };
}

export interface MessagesReadEvent {
  conversationId: string;
  readerId: string;
}

export interface SessionReminderEvent {
  consultationId: string;
  kind: 'starting-soon' | 'join-window-open';
  scheduledAt: string;
  status: string;
}

interface UsePresenceSocketReturn {
  isConnected: boolean;
  sendInstantConnectRequest: (mentorId: string, topic: string) => void;
  acceptInstantConnect: (requestId: string, userId: string) => void;
  declineInstantConnect: (requestId: string, userId: string) => void;
  instantConnectNotifications: InstantConnectNotification[];
  clearNotification: (requestId: string) => void;
  onInstantConnectAccepted: (callback: (data: { requestId: string; mentorId: string }) => void) => void;
  onInstantConnectDeclined: (callback: (data: { requestId: string; reason?: string }) => void) => void;
  onConsultationUpdate: (callback: (data: ConsultationUpdateEvent) => void) => void;
  onWithdrawalUpdate: (callback: (data: WithdrawalUpdateEvent) => void) => void;
  onMentorPresenceUpdate: (callback: (data: MentorPresenceEvent) => void) => void;
  onPostEngagement: (callback: (data: PostEngagementEvent) => void) => void;
  onMessageReceived: (callback: (data: MessageReceivedEvent) => void) => void;
  onMessagesRead: (callback: (data: MessagesReadEvent) => void) => void;
  onSessionReminder: (callback: (data: SessionReminderEvent) => void) => void;
  onMentorAvailable: (callback: (data: MentorAvailableEvent) => void) => void;
}

export function usePresenceSocket(): UsePresenceSocketReturn {
  const socketRef = useRef<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [notifications, setNotifications] = useState<InstantConnectNotification[]>([]);
  const acceptedCallbackRef = useRef<((data: { requestId: string; mentorId: string }) => void) | null>(null);
  const declinedCallbackRef = useRef<((data: { requestId: string; reason?: string }) => void) | null>(null);
  const consultationUpdateCallbackRef = useRef<((data: ConsultationUpdateEvent) => void) | null>(null);
  const withdrawalUpdateCallbackRef = useRef<((data: WithdrawalUpdateEvent) => void) | null>(null);
  const mentorPresenceCallbackRef = useRef<((data: MentorPresenceEvent) => void) | null>(null);
  const postEngagementCallbackRef = useRef<((data: PostEngagementEvent) => void) | null>(null);
  const messageReceivedCallbackRef = useRef<((data: MessageReceivedEvent) => void) | null>(null);
  const messagesReadCallbackRef = useRef<((data: MessagesReadEvent) => void) | null>(null);
  const sessionReminderCallbackRef = useRef<((data: SessionReminderEvent) => void) | null>(null);
  const mentorAvailableCallbackRef = useRef<((data: MentorAvailableEvent) => void) | null>(null);
  const pendingInstantRef = useRef<string | null>(null);

  useEffect(() => {
    let stopped = false;

    // The access token lives in memory only: after a page reload it does not
    // exist until the boot-time refresh completes. Never give up permanently
    // for a missing token (that silently killed all realtime after reloads) —
    // retry until one appears, and again on every session refresh. The auth
    // callback also re-reads the current token on every reconnect attempt.
    const connect = () => {
      if (stopped || socketRef.current) return;
      const token = getAccessToken();
      if (!token) return;

      const socket = io(socketBaseUrl(), {
        auth: (callback) => callback({ token: getAccessToken() ?? token }),
        withCredentials: true,
        transports: ['websocket', 'polling'],
      });

      socketRef.current = socket;

    socket.on('connect', () => {
      setIsConnected(true);
    });

    socket.on('disconnect', () => {
      setIsConnected(false);
    });

    // Socket.IO retries automatically (and via the interval below); logging
    // every failed attempt flooded the console with "websocket error" noise
    // whenever the server was asleep/restarting. Warn once per outage.
    let connectErrorWarned = false;
    socket.on('connect_error', (error) => {
      if (!connectErrorWarned) {
        connectErrorWarned = true;
        console.warn('Presence socket reconnecting…', error.message);
      }
    });
    socket.on('connect', () => {
      connectErrorWarned = false;
    });

    socket.on('instant-connect-notification', (data: InstantConnectNotification) => {
      setNotifications((prev) => [...prev, data]);
      // Ring like a phone call until accept/decline/expiry stops it.
      startIncomingCallVibration(data.requestId);

      // Show browser notification if permitted
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(`${data.from.name} wants to connect`, {
          body: 'Instant connect request',
          icon: '/icon-192.png',
          tag: data.requestId,
        });
      }
    });

    socket.on('consultation-updated', (data: ConsultationUpdateEvent) => {
      // Instant requests resolved elsewhere (REST decline/cancel/expiry) must
      // also dismiss the mentor's pending card.
      if (data.type === 'declined' || data.type === 'cancelled') {
        stopIncomingCallVibration(data.consultationId);
        setNotifications((prev) => prev.filter((n) => n.requestId !== data.consultationId));
      }
      if (data.type === 'accepted') {
        stopIncomingCallVibration(data.consultationId);
      }
      consultationUpdateCallbackRef.current?.(data);
    });

    socket.on('instant-connect-expired', (data: { requestId: string }) => {
      stopIncomingCallVibration(data.requestId);
      setNotifications((prev) => prev.filter((n) => n.requestId !== data.requestId));
    });

    socket.on('withdrawal-updated', (data: WithdrawalUpdateEvent) => {
      withdrawalUpdateCallbackRef.current?.(data);
    });

    socket.on('mentor-presence-updated', (data: MentorPresenceEvent) => {
      mentorPresenceCallbackRef.current?.(data);
    });

    socket.on('post-engagement', (data: PostEngagementEvent) => {
      postEngagementCallbackRef.current?.(data);
    });

    socket.on('message-received', (data: MessageReceivedEvent) => {
      messageReceivedCallbackRef.current?.(data);
    });

    socket.on('messages-read', (data: MessagesReadEvent) => {
      messagesReadCallbackRef.current?.(data);
    });

    socket.on('session-reminder', (data: SessionReminderEvent) => {
      sessionReminderCallbackRef.current?.(data);
    });

    socket.on('mentor-available', (data: MentorAvailableEvent) => {
      mentorAvailableCallbackRef.current?.(data);
    });

    socket.on('instant-connect-sent', (data: { requestId: string }) => {
    });

    socket.on('instant-connect-accepted', (data: { requestId: string; mentorId: string }) => {
      if (acceptedCallbackRef.current) {
        acceptedCallbackRef.current(data);
      }
    });

    socket.on('instant-connect-declined', (data: { requestId: string; reason?: string }) => {
      if (declinedCallbackRef.current) {
        declinedCallbackRef.current(data);
      }
    });

    socket.on('instant-connect-error', (data: { message: string }) => {
      console.error('❌ Instant connect error:', data.message);
      // Resolve any pending instant-connect waiting state in the UI instead
      // of blocking on a native alert().
      declinedCallbackRef.current?.({ requestId: pendingInstantRef.current ?? '', reason: 'error' });
    });

    };

    connect();
    const retryTimer = window.setInterval(() => {
      if (!socketRef.current?.connected) connect();
    }, 1500);
    const unsubscribe = onSessionRefreshed(() => connect());

    return () => {
      stopped = true;
      stopAllIncomingCallVibration();
      window.clearInterval(retryTimer);
      unsubscribe();
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, []);

  const sendInstantConnectRequest = (mentorId: string, consultationId: string) => {
    if (!socketRef.current?.connected) {
      declinedCallbackRef.current?.({ requestId: consultationId, reason: 'error' });
      return;
    }
    pendingInstantRef.current = consultationId;
    socketRef.current.emit('instant-connect-request', { mentorId, consultationId });
  };

  const acceptInstantConnect = (requestId: string, userId: string) => {
    if (!socketRef.current?.connected) {
      return;
    }
    socketRef.current.emit('instant-connect-accept', { requestId, userId });
    stopIncomingCallVibration(requestId);
    setNotifications((prev) => prev.filter((n) => n.requestId !== requestId));
  };

  const declineInstantConnect = (requestId: string, userId: string) => {
    if (!socketRef.current?.connected) {
      return;
    }
    socketRef.current.emit('instant-connect-decline', { requestId, userId });
    stopIncomingCallVibration(requestId);
    setNotifications((prev) => prev.filter((n) => n.requestId !== requestId));
  };

  const clearNotification = (requestId: string) => {
    stopIncomingCallVibration(requestId);
    setNotifications((prev) => prev.filter((n) => n.requestId !== requestId));
  };

  const onInstantConnectAccepted = (callback: (data: { requestId: string; mentorId: string }) => void) => {
    acceptedCallbackRef.current = callback;
  };

  const onInstantConnectDeclined = (callback: (data: { requestId: string; reason?: string }) => void) => {
    declinedCallbackRef.current = callback;
  };

  const onConsultationUpdate = (callback: (data: ConsultationUpdateEvent) => void) => {
    consultationUpdateCallbackRef.current = callback;
  };

  const onWithdrawalUpdate = (callback: (data: WithdrawalUpdateEvent) => void) => {
    withdrawalUpdateCallbackRef.current = callback;
  };

  const onMentorPresenceUpdate = (callback: (data: MentorPresenceEvent) => void) => {
    mentorPresenceCallbackRef.current = callback;
  };

  const onPostEngagement = (callback: (data: PostEngagementEvent) => void) => {
    postEngagementCallbackRef.current = callback;
  };

  const onMessageReceived = (callback: (data: MessageReceivedEvent) => void) => {
    messageReceivedCallbackRef.current = callback;
  };

  const onMessagesRead = (callback: (data: MessagesReadEvent) => void) => {
    messagesReadCallbackRef.current = callback;
  };

  const onSessionReminder = (callback: (data: SessionReminderEvent) => void) => {
    sessionReminderCallbackRef.current = callback;
  };

  const onMentorAvailable = (callback: (data: MentorAvailableEvent) => void) => {
    mentorAvailableCallbackRef.current = callback;
  };

  return {
    isConnected,
    sendInstantConnectRequest,
    acceptInstantConnect,
    declineInstantConnect,
    instantConnectNotifications: notifications,
    clearNotification,
    onInstantConnectAccepted,
    onInstantConnectDeclined,
    onConsultationUpdate,
    onWithdrawalUpdate,
    onMentorPresenceUpdate,
    onPostEngagement,
    onMessageReceived,
    onMessagesRead,
    onSessionReminder,
    onMentorAvailable,
  };
}
