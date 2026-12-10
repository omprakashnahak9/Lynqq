import type { Request, Response } from 'express';
import {
  submitApplication,
  type ApplicationFile,
  type ApplicationFiles,
  getOwnApplication,
  updateOwnRate,
  withdrawApplication,
} from '../services/application.service.js';
import {
  professionalApplicationSchema,
  updateApplicationRateSchema,
} from '../validators/application.validators.js';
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

export async function getMine(req: Request, res: Response): Promise<void> {
  const application = await getOwnApplication(req.auth!.userId);
  sendData(res, { application });
}

export async function updateMine(req: Request, res: Response): Promise<void> {
  const input = updateApplicationRateSchema.parse(req.body);
  const application = await updateOwnRate(req.auth!.userId, input);
  sendData(res, { application });
}

export async function withdraw(req: Request, res: Response): Promise<void> {
  await withdrawApplication(req.auth!.userId);
  sendNoContent(res);
}
