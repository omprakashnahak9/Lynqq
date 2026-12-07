import { Router } from 'express';
import * as mentorController from '../controllers/mentor.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const mentorRouter = Router();

mentorRouter.use(authenticate);
mentorRouter.get('/', asyncHandler(mentorController.list));
