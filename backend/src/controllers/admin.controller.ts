import type { Request, Response } from 'express';
import * as adminService from '../services/admin.service.js';
import { sendData } from '../utils/http.js';
import {
  adminApplicationsQuerySchema,
  adminUsersQuerySchema,
  applicationDocumentParamsSchema,
  applicationIdParamsSchema,
  applicationReviewSchema,
} from '../validators/admin.validators.js';
import {
  adminWithdrawalsQuerySchema,
  reviewWithdrawalSchema,
  withdrawalIdParamsSchema,
} from '../validators/withdrawal.validators.js';
import {
  listWithdrawalsForAdmin,
  reviewWithdrawal,
} from '../services/withdrawal.service.js';

export async function overview(req: Request, res: Response): Promise<void> {
  const yearParam = Number.parseInt(String(req.query.year ?? ''), 10);
  const year = Number.isFinite(yearParam) && yearParam >= 2000 && yearParam <= 2100
    ? yearParam
    : new Date().getFullYear();
  sendData(res, await adminService.getOverview(year));
}

export async function users(req: Request, res: Response): Promise<void> {
  sendData(res, await adminService.listUsers(adminUsersQuerySchema.parse(req.query)));
}

export async function applications(req: Request, res: Response): Promise<void> {
  sendData(
    res,
    await adminService.listApplications(adminApplicationsQuerySchema.parse(req.query)),
  );
}

export async function reviewApplication(req: Request, res: Response): Promise<void> {
  const { status } = applicationReviewSchema.parse(req.body);
  const { id } = applicationIdParamsSchema.parse(req.params);
  const application = await adminService.reviewApplication(
    id,
    req.auth!.userId,
    status,
  );
  sendData(res, { application });
}

export async function withdrawals(req: Request, res: Response): Promise<void> {
  const { status } = adminWithdrawalsQuerySchema.parse(req.query);
  const withdrawals = await listWithdrawalsForAdmin(status);
  sendData(res, { withdrawals });
}

export async function reviewWithdrawalRequest(req: Request, res: Response): Promise<void> {
  const { status } = reviewWithdrawalSchema.parse(req.body);
  const { id } = withdrawalIdParamsSchema.parse(req.params);
  const withdrawal = await reviewWithdrawal(req.auth!.userId, id, status);
  sendData(res, { withdrawal });
}

export async function listAdmins(_req: Request, res: Response): Promise<void> {
  sendData(res, { admins: await adminService.listAdmins() });
}

export async function createAdmin(req: Request, res: Response): Promise<void> {
  const prefix = String((req.body as { prefix?: unknown }).prefix ?? '');
  const result = await adminService.createAdminAccount(prefix, req.auth!.userId);
  sendData(res, result, 201);
}

export async function feedbackList(_req: Request, res: Response): Promise<void> {
  const { listFeedbackForAdmin } = await import('../services/feedback.service.js');
  sendData(res, { feedback: await listFeedbackForAdmin() });
}

export async function feedbackReviewed(req: Request, res: Response): Promise<void> {
  const { markFeedbackReviewed } = await import('../services/feedback.service.js');
  const reviewed = (req.body as { reviewed?: boolean }).reviewed !== false;
  await markFeedbackReviewed(String(req.params.id ?? ''), reviewed);
  sendData(res, { reviewed });
}

export async function applicationDocument(req: Request, res: Response): Promise<void> {
  const { id, documentId } = applicationDocumentParamsSchema.parse(req.params);
  const download = req.query.download === '1';
  const document = await adminService.getApplicationDocument(id, documentId, {
    attachment: download,
  });
  sendData(res, document);
}
