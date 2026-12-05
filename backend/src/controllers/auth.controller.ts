import type { Request, Response } from 'express';
import * as authService from '../services/auth.service.js';
import type { RefreshMeta } from '../services/token.service.js';
import { clearRefreshCookie, readRefreshCookie, setRefreshCookie } from '../utils/cookies.js';
import { AppError } from '../utils/AppError.js';
import { sendData, sendNoContent } from '../utils/http.js';

function requestMeta(req: Request): RefreshMeta {
  return {
    ip: req.ip ?? null,
    userAgent: req.get('user-agent')?.slice(0, 512) ?? null,
  };
}

export async function signup(req: Request, res: Response): Promise<void> {
  const result = await authService.signup(req.body, requestMeta(req));
  if ('verificationRequired' in result) {
    sendData(res, result, 202);
    return;
  }
  const session = result;
  setRefreshCookie(res, session.refreshToken, session.refreshExpiresAt);
  sendData(res, { user: session.user, accessToken: session.accessToken }, 201);
}

export async function login(req: Request, res: Response): Promise<void> {
  const session = await authService.login(req.body, requestMeta(req));
  setRefreshCookie(res, session.refreshToken, session.refreshExpiresAt);
  sendData(res, { user: session.user, accessToken: session.accessToken });
}

export async function refresh(req: Request, res: Response): Promise<void> {
  const token = readRefreshCookie(req);
  if (!token) {
    throw AppError.unauthorized('Your session has expired. Please log in again.');
  }

  try {
    const session = await authService.refreshSession(token, requestMeta(req));
    setRefreshCookie(res, session.refreshToken, session.refreshExpiresAt);
    sendData(res, { user: session.user, accessToken: session.accessToken });
  } catch (error) {
    clearRefreshCookie(res);
    throw error;
  }
}

export async function logout(req: Request, res: Response): Promise<void> {
  await authService.logout(readRefreshCookie(req));
  clearRefreshCookie(res);
  sendNoContent(res);
}

export async function me(req: Request, res: Response): Promise<void> {
  const user = await authService.getCurrentUser(req.auth!.userId);
  sendData(res, { user });
}

export async function forgotPassword(req: Request, res: Response): Promise<void> {
  await authService.requestPasswordReset(req.body.email, req.ip ?? null);
  sendNoContent(res);
}

export async function resetPassword(req: Request, res: Response): Promise<void> {
  await authService.resetPassword(req.body.token, req.body.password);
  clearRefreshCookie(res);
  sendNoContent(res);
}

export async function verifyEmail(req: Request, res: Response): Promise<void> {
  const session = await authService.verifyEmail(req.body.email, req.body.code, requestMeta(req));
  setRefreshCookie(res, session.refreshToken, session.refreshExpiresAt);
  sendData(res, { user: session.user, accessToken: session.accessToken });
}

export async function resendVerification(req: Request, res: Response): Promise<void> {
  const result = await authService.resendVerificationEmail(req.body.email, req.ip ?? null);
  sendData(res, result);
}

export async function updateMe(req: Request, res: Response): Promise<void> {
  const user = await authService.updateProfile(req.auth!.userId, req.body);
  sendData(res, { user });
}

export async function uploadAvatar(req: Request, res: Response): Promise<void> {
  const file = (req as Request & { file?: { buffer: Buffer; mimetype: string } }).file;
  if (!file) {
    throw AppError.badRequest('Attach an image in the "avatar" field.');
  }

  const user = await authService.setAvatar(req.auth!.userId, file.buffer, file.mimetype);
  sendData(res, { user });
}
