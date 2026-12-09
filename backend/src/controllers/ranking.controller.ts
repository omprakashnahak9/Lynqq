import type { Request, Response } from 'express';
import * as rankingService from '../services/ranking.service.js';
import { sendData, sendPaginated } from '../utils/http.js';

export async function listMentors(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as {
    page: number;
    limit: number;
    category?: string;
    includeProvisional: boolean;
    sort: string;
  };

  const result = await rankingService.listRankedMentors({
    page: query.page,
    limit: query.limit,
    category: query.category,
    includeProvisional: query.includeProvisional,
    sort: query.sort,
  });

  sendPaginated(res, result);
}

export async function getTopMentors(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as {
    limit: number;
    category?: string;
  };

  const mentors = await rankingService.getTopMentors({
    limit: query.limit,
    category: query.category,
  });

  sendData(res, { mentors, count: mentors.length });
}

export async function getMentorById(req: Request, res: Response): Promise<void> {
  const mentor = await rankingService.getMentorRankingById(String(req.params.id));
  sendData(res, { mentor });
}

export async function getLeaderboard(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as {
    page: number;
    limit: number;
    category?: string;
  };

  const result = await rankingService.getLeaderboard({
    page: query.page,
    limit: query.limit,
    category: query.category,
  });

  sendPaginated(res, result, { lastCalculatedAt: result.lastCalculatedAt });
}

export async function getByCategory(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as {
    page: number;
    limit: number;
    includeProvisional: boolean;
  };

  const result = await rankingService.getCategoryRankings({
    category: String(req.params.category),
    page: query.page,
    limit: query.limit,
    includeProvisional: query.includeProvisional,
  });

  sendPaginated(res, result, { category: result.category });
}

export async function recalculate(req: Request, res: Response): Promise<void> {
  const body = req.body as { expertId?: string } | undefined;

  if (body?.expertId) {
    await rankingService.recalculateMentorRanking(body.expertId);
    const mentor = await rankingService.getMentorRankingById(body.expertId);
    sendData(res, { recalculated: 1, mentor });
    return;
  }

  const summary = await rankingService.recalculateAllRankings();
  sendData(res, summary);
}
