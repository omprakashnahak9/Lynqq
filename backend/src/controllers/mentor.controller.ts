import type { Request, Response } from 'express';
import { listMentors } from '../services/mentor.service.js';
import { sendData } from '../utils/http.js';

export async function list(_req: Request, res: Response): Promise<void> {
  sendData(res, { items: await listMentors() });
}
