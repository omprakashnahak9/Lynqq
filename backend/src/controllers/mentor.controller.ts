import type { Request, Response } from 'express';
import {
  followMentor,
  listFollowingIds,
  listMentors,
  unfollowMentor,
} from '../services/mentor.service.js';
import {
  listMyInterests,
  subscribeToMentorFree,
  unsubscribeFromMentorFree,
} from '../services/notify.service.js';
import { AppError } from '../utils/AppError.js';
import { sendData, sendNoContent } from '../utils/http.js';

const OBJECT_ID = /^[a-f\d]{24}$/i;

function mentorIdParam(req: Request): string {
  const id = String(req.params.id ?? '');
  if (!OBJECT_ID.test(id)) throw AppError.validation('Invalid mentor id.');
  return id;
}

export async function list(_req: Request, res: Response): Promise<void> {
  sendData(res, { items: await listMentors() });
}

/** Registers interest in being told when this mentor is free again. */
export async function subscribe(req: Request, res: Response): Promise<void> {
  await subscribeToMentorFree(mentorIdParam(req), req.auth!.userId);
  sendData(res, { subscribed: true }, 201);
}

export async function unsubscribe(req: Request, res: Response): Promise<void> {
  await unsubscribeFromMentorFree(mentorIdParam(req), req.auth!.userId);
  sendNoContent(res);
}

export async function myInterests(req: Request, res: Response): Promise<void> {
  const mentorIds = await listMyInterests(req.auth!.userId);
  sendData(res, { mentorIds });
}

/** Follow a mentor (profile Follow button). */
export async function follow(req: Request, res: Response): Promise<void> {
  await followMentor(req.auth!.userId, mentorIdParam(req));
  sendData(res, { following: true }, 201);
}

/** Unfollow a mentor. */
export async function unfollow(req: Request, res: Response): Promise<void> {
  await unfollowMentor(req.auth!.userId, mentorIdParam(req));
  sendNoContent(res);
}

/** Public reviews + average rating for a mentor profile. */
export async function reviews(req: Request, res: Response): Promise<void> {
  const { listMentorReviews } = await import('../services/feedback.service.js');
  const result = await listMentorReviews(mentorIdParam(req));
  sendData(res, result);
}

/** Mentor ids the signed-in user follows (restores Follow button state). */
export async function following(req: Request, res: Response): Promise<void> {
  const mentorIds = await listFollowingIds(req.auth!.userId);
  sendData(res, { mentorIds });
}
