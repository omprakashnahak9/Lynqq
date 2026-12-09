import type { UserRole } from '../models/User.js';

declare global {
  namespace Express {
    interface AuthContext {
      userId: string;
      role: UserRole;
      tokenVersion: number;
      tokenId: string;
    }

    interface Request {
      id: string;
      auth?: AuthContext;
      user?: {
        id: string;
        name: string;
        email: string;
        role: UserRole;
        tokenVersion: number;
      };
      recorder?: {
        consultationId: string;
      };
    }
  }
}

export {};
