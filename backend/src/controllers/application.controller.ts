import type { Request, Response } from 'express';
import {
  submitApplication,
  type ApplicationFile,
  type ApplicationFiles,
  getOwnApplication,
  setMentorAvailability,
  updateOwnRate,
  withdrawApplication,
} from '../services/application.service.js';
import {
  mentorAvailabilitySchema,
  professionalApplicationSchema,
  updateApplicationRateSchema,
} from '../validators/application.validators.js';
import { extractResumeFields } from '../services/resumeExtract.service.js';
import { AppError } from '../utils/AppError.js';
import { broadcastMentorPresence } from '../realtime/socket.js';
import { notifyMentorFree } from '../services/notify.service.js';
import { sendData, sendNoContent } from '../utils/http.js';

function uploadedFiles(req: Request): ApplicationFiles {
  if (!req.files || Array.isArray(req.files)) return {};

  const files: ApplicationFiles = {};
  for (const id of ['gov_id', 'role_proof', 'certifications'] as const) {
    const file = req.files[id]?.[0];
    if (file) {
      files[id] = file as ApplicationFile;
    }
  }
  return files;
}

export async function submit(req: Request, res: Response): Promise<void> {
  const input = professionalApplicationSchema.parse(req.body);
  const application = await submitApplication(
    req.auth!.userId,
    input,
    uploadedFiles(req),
  );
  sendData(res, { application }, 201);
}

/**
 * Resume OCR extraction for application pre-fill. The file is read by the
 * model and discarded — never stored.
 */
export async function extractResume(req: Request, res: Response): Promise<void> {
  const file = (req as Request & { file?: Express.Multer.File }).file;
  if (!file) {
    throw AppError.validation('Upload a resume file (PDF, JPG, PNG, or WebP) to continue.');
  }
  const fields = await extractResumeFields(file.buffer, file.mimetype);
  sendData(res, { fields });
}

export async function getMine(req: Request, res: Response): Promise<void> {
  const application = await getOwnApplication(req.auth!.userId);
  sendData(res, { application });
}

export async function updateMine(req: Request, res: Response): Promise<void> {
  const input = updateApplicationRateSchema.parse(req.body);
  const application = await updateOwnRate(req.auth!.userId, input);
  sendData(res, { application });
}

export async function updateAvailability(req: Request, res: Response): Promise<void> {
  const { online } = mentorAvailabilitySchema.parse(req.body);
  const result = await setMentorAvailability(req.auth!.userId, online);
  broadcastMentorPresence(req.auth!.userId, result.isOnline);
  if (online) {
    void notifyMentorFree(req.auth!.userId).catch(() => undefined);
  }
  sendData(res, result);
}

export async function withdraw(req: Request, res: Response): Promise<void> {
  await withdrawApplication(req.auth!.userId);
  sendNoContent(res);
}
