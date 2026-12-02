import mongoose, { Schema, type Model } from 'mongoose';

export type UserRole = 'user' | 'mentor' | 'admin';
export type AuthProvider = 'email' | 'google' | 'apple';

export interface IUser {
  name: string;
  email: string;
  passwordHash?: string | null;
  provider: AuthProvider;
  providerId?: string | null;
  role: UserRole;
  title: string | null;
  company: string | null;
  bio: string | null;
  avatarUrl: string | null;
  emailVerified: boolean;
  emailVerifiedAt: Date | null;
  failedLoginAttempts: number;
  lockedUntil: Date | null;
  lastLoginAt: Date | null;
  tokenVersion: number;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
      index: true,
    },
    passwordHash: {
      type: String,
      // Never returned unless a query explicitly asks with select('+passwordHash').
      select: false,
      default: null,
    },
    provider: {
      type: String,
      enum: ['email', 'google', 'apple'],
      default: 'email',
      required: true,
    },
    providerId: {
      type: String,
      default: null,
      select: false,
    },
    role: {
      type: String,
      enum: ['user', 'mentor', 'admin'],
      default: 'user',
      required: true,
      index: true,
    },
    title: { type: String, default: null, trim: true, maxlength: 120 },
    company: { type: String, default: null, trim: true, maxlength: 120 },
    bio: { type: String, default: null, trim: true, maxlength: 2000 },
    avatarUrl: { type: String, default: null, trim: true, maxlength: 2048 },
    emailVerified: { type: Boolean, default: false },
    emailVerifiedAt: { type: Date, default: null },
    failedLoginAttempts: { type: Number, default: 0, min: 0 },
    lockedUntil: { type: Date, default: null },
    lastLoginAt: { type: Date, default: null },
    tokenVersion: { type: Number, default: 0, min: 0 },
  },
  {
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.passwordHash;
        delete ret.providerId;
        return ret;
      },
    },
  },
);

userSchema.index({ role: 1, createdAt: -1 });

export const User: Model<IUser> = mongoose.model<IUser>('User', userSchema);

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  provider: AuthProvider;
  title: string | null;
  company: string | null;
  bio: string | null;
  avatarUrl: string | null;
  emailVerified: boolean;
  createdAt: Date;
}

type PublicUserSource = Pick<
  IUser,
  'name' | 'email' | 'role' | 'provider' | 'title' | 'company' | 'bio' | 'avatarUrl' | 'emailVerified' | 'createdAt'
> & { _id: unknown };

export function toPublicUser(user: PublicUserSource): PublicUser {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    provider: user.provider,
    title: user.title ?? null,
    company: user.company ?? null,
    bio: user.bio ?? null,
    avatarUrl: user.avatarUrl ?? null,
    emailVerified: user.emailVerified,
    createdAt: user.createdAt,
  };
}

export interface PublicProfile {
  id: string;
  name: string;
  role: UserRole;
  title: string | null;
  company: string | null;
  bio: string | null;
  avatarUrl: string | null;
  createdAt: Date;
}

/** Profile shape for other users. Never exposes the email address. */
export function toPublicProfile(user: PublicUserSource): PublicProfile {
  return {
    id: String(user._id),
    name: user.name,
    role: user.role,
    title: user.title ?? null,
    company: user.company ?? null,
    bio: user.bio ?? null,
    avatarUrl: user.avatarUrl ?? null,
    createdAt: user.createdAt,
  };
}
