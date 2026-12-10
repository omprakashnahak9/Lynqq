import mongoose, { Schema, type Model, type Types } from 'mongoose';

/**
 * One conversation per unordered user pair (member <-> mentor). `pairKey` is
 * the sorted "lowId:highId" pair, unique-indexed, so get-or-create is atomic
 * and there can never be duplicate threads between the same two people.
 */
export interface IConversation {
  _id: Types.ObjectId;
  pairKey: string;
  memberId: Types.ObjectId;
  mentorId: Types.ObjectId;
  lastMessageAt: Date | null;
  lastMessagePreview: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface IMessage {
  _id: Types.ObjectId;
  conversationId: Types.ObjectId;
  senderId: Types.ObjectId;
  body: string;
  readAt: Date | null;
  createdAt: Date;
}

const conversationSchema = new Schema<IConversation>(
  {
    pairKey: { type: String, required: true, unique: true },
    memberId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    mentorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    lastMessageAt: { type: Date, default: null },
    lastMessagePreview: { type: String, default: '', maxlength: 200 },
  },
  { timestamps: true, versionKey: false },
);

const messageSchema = new Schema<IMessage>(
  {
    conversationId: {
      type: Schema.Types.ObjectId,
      ref: 'Conversation',
      required: true,
      index: true,
    },
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    body: { type: String, required: true, trim: true, minlength: 1, maxlength: 4000 },
    readAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

// Primary history query shape: newest messages first within a conversation.
messageSchema.index({ conversationId: 1, _id: -1 });
// Unread badge query: my incoming unread messages per conversation.
messageSchema.index({ conversationId: 1, senderId: 1, readAt: 1 });

export const Conversation: Model<IConversation> =
  mongoose.models.Conversation ?? mongoose.model<IConversation>('Conversation', conversationSchema);
export const Message: Model<IMessage> =
  mongoose.models.Message ?? mongoose.model<IMessage>('Message', messageSchema);
