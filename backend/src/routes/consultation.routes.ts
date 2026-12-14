import { Router } from 'express';
import express from 'express';
import * as consultationController from '../controllers/consultation.controller.js';
import { authenticate, requireRole } from '../middleware/authenticate.js';
import { authenticateRecorder } from '../middleware/authenticateRecorder.js';
import { consultationLimiter, liveNotesLimiter, recordingChunksLimiter, recordingLimiter } from '../middleware/rateLimiters.js';
import { cleanupRecordingUpload, recordingUpload } from '../middleware/recordingUpload.js';
import { validate } from '../middleware/validate.js';
import { verifyOrigin } from '../middleware/verifyOrigin.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  cancelConsultationSchema,
  consultationIdSchema,
  createConsultationSchema,
  listConsultationsSchema,
  recordingUploadSchema,
  rescheduleConsultationSchema,
  sessionFeedbackSchema,
} from '../validators/consultation.validators.js';

export const consultationRouter = Router();

consultationRouter.get(
  '/',
  authenticate,
  validate({ query: listConsultationsSchema }),
  asyncHandler(consultationController.list),
);

consultationRouter.post(
  '/',
  authenticate,
  verifyOrigin,
  consultationLimiter,
  validate({ body: createConsultationSchema }),
  asyncHandler(consultationController.create),
);

consultationRouter.get(
  '/:id',
  authenticate,
  validate({ params: consultationIdSchema }),
  asyncHandler(consultationController.get),
);

consultationRouter.post(
  '/:id/accept',
  authenticate,
  verifyOrigin,
  consultationLimiter,
  validate({ params: consultationIdSchema }),
  asyncHandler(consultationController.accept),
);

consultationRouter.post(
  '/:id/decline',
  authenticate,
  verifyOrigin,
  consultationLimiter,
  validate({ params: consultationIdSchema }),
  asyncHandler(consultationController.decline),
);

consultationRouter.post(
  '/:id/cancel',
  authenticate,
  verifyOrigin,
  consultationLimiter,
  validate({ params: consultationIdSchema, body: cancelConsultationSchema }),
  asyncHandler(consultationController.cancel),
);

consultationRouter.post(
  '/:id/complete',
  authenticate,
  verifyOrigin,
  consultationLimiter,
  validate({ params: consultationIdSchema }),
  asyncHandler(consultationController.complete),
);

consultationRouter.post(
  '/:id/end',
  authenticate,
  verifyOrigin,
  consultationLimiter,
  validate({ params: consultationIdSchema, body: cancelConsultationSchema }),
  asyncHandler(consultationController.end),
);

consultationRouter.post(
  '/:id/reschedule',
  authenticate,
  verifyOrigin,
  consultationLimiter,
  validate({ params: consultationIdSchema, body: rescheduleConsultationSchema }),
  asyncHandler(consultationController.reschedule),
);

// Compulsory post-session feedback (member) + read-back for participants.
consultationRouter.post(
  '/:id/feedback',
  authenticate,
  verifyOrigin,
  consultationLimiter,
  validate({ params: consultationIdSchema, body: sessionFeedbackSchema }),
  asyncHandler(consultationController.submitFeedback),
);

consultationRouter.get(
  '/:id/feedback',
  authenticate,
  validate({ params: consultationIdSchema }),
  asyncHandler(consultationController.feedback),
);

consultationRouter.post(
  '/:id/join',
  authenticate,
  verifyOrigin,
  consultationLimiter,
  validate({ params: consultationIdSchema }),
  asyncHandler(consultationController.join),
);

// Admin/manual kick-off for the recording agent.
consultationRouter.post(
  '/:id/recording/start',
  authenticate,
  requireRole('admin'),
  verifyOrigin,
  consultationLimiter,
  validate({ params: consultationIdSchema }),
  asyncHandler(consultationController.startRecording),
);

// Recording agent live notes: short WAV excerpts are streamed into the
// session's Gemini Live transcription session (recorder token only).
consultationRouter.post(
  '/:id/live-notes',
  authenticateRecorder,
  liveNotesLimiter,
  validate({ params: consultationIdSchema }),
  express.raw({
    type: ['audio/wav', 'audio/x-wav', 'audio/pcm', 'application/octet-stream'],
    limit: '4mb',
  }),
  asyncHandler(consultationController.uploadLiveNote),
);

// Client-side capture (mentor browser, user token): chunked recording upload.
consultationRouter.post(
  '/:id/recording/chunk',
  authenticate,
  recordingChunksLimiter,
  validate({ params: consultationIdSchema }),
  // MediaRecorder blobs carry codec parameters ("video/webm;codecs=vp9,opus")
  // which strict content-type matching rejects; accept any raw body here.
  express.raw({ type: '*/*', limit: '16mb' }),
  asyncHandler(consultationController.uploadClientChunk),
);

consultationRouter.post(
  '/:id/recording/finalize',
  authenticate,
  verifyOrigin,
  recordingLimiter,
  validate({ params: consultationIdSchema }),
  asyncHandler(consultationController.finalizeClientRecording),
);

// Client-side live notes (participant browser, user token): same Gemini Live
// session the headless agent used to feed.
consultationRouter.post(
  '/:id/live-notes/client',
  authenticate,
  liveNotesLimiter,
  validate({ params: consultationIdSchema }),
  express.raw({
    type: ['audio/wav', 'audio/x-wav', 'audio/pcm', 'application/octet-stream'],
    limit: '4mb',
  }),
  asyncHandler(consultationController.uploadLiveNote),
);

// Recording playback proxy (media token in query, no session cookie needed
// for <video> elements; token is session-bound with a 10-minute TTL).
consultationRouter.get(
  '/:id/recording/stream',
  validate({ params: consultationIdSchema }),
  asyncHandler(consultationController.streamRecording),
);

// Recording agent upload (recorder token, not a user token).
consultationRouter.post(
  '/:id/recording',
  authenticateRecorder,
  recordingLimiter,
  validate({ params: consultationIdSchema }),
  recordingUpload.single('recording'),
  validate({ body: recordingUploadSchema }),
  cleanupRecordingUpload,
  asyncHandler(consultationController.uploadRecording),
);
