import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors, { type CorsOptions } from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
// helmet@8 ships CJS types whose default export is not callable under every
// compiler configuration (Vercel's @vercel/node build resolves it to the
// namespace type: TS2349). Don't depend on helmet's exported types at all:
// namespace-import, unwrap `.default`, and cast through `unknown` to a local
// structural type so the call is typed identically under any resolution mode.
import * as helmetNamespace from 'helmet';

type HelmetOptions = Record<string, unknown>;
type HelmetFn = (
  options?: HelmetOptions,
) => (req: Request, res: Response, next: NextFunction) => void;

const helmet = (
  (helmetNamespace as unknown as { default?: unknown }).default ?? helmetNamespace
) as unknown as HelmetFn;
import { pinoHttp } from 'pino-http';
import { isDatabaseReady } from './config/database.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { globalLimiter } from './middleware/rateLimiters.js';
import { rejectDangerousKeys } from './middleware/rejectDangerousKeys.js';
import { requestId } from './middleware/requestId.js';
import { apiRouter } from './routes/index.js';
import { rankingRouter } from './routes/ranking.routes.js';
import { AppError } from './utils/AppError.js';

function isAllowedOrigin(origin: string): boolean {
  if (env.allowedOrigins.includes(origin)) return true;
  if (!env.isProduction) {
    try {
      const parsed = new URL(origin);
      if (
        parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname.endsWith('.run.app')
      ) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

const corsOptions: CorsOptions = {
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  // X-Chunk-Seq: recording chunk sequence header — without it here, the
  // CORS preflight rejects every chunk upload ("Failed to fetch" on the
  // client, all chunks, every retry).
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'X-Chunk-Seq'],
  exposedHeaders: ['X-Request-Id', 'RateLimit', 'RateLimit-Policy'],
  maxAge: 600,
  origin(origin, callback) {
    if (!origin || isAllowedOrigin(origin)) {
      callback(null, true);
      return;
    }
    callback(AppError.forbidden('Request origin is not allowed.'));
  },
};

function resolveFrontendDistDir(): string | null {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(currentDir, '../../..', 'frontend/dist'),
    path.resolve(currentDir, '../..', 'frontend/dist'),
    path.resolve(process.cwd(), 'frontend/dist'),
    path.resolve(process.cwd(), '../frontend/dist'),
  ];
  return candidates.find((dir) => fs.existsSync(path.join(dir, 'index.html'))) ?? null;
}

export function createApp(): express.Express {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);
  app.set('etag', false);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      frameguard: false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      crossOriginOpenerPolicy: false,
      referrerPolicy: { policy: 'no-referrer' },
      hsts: env.isProduction
        ? { maxAge: 31_536_000, includeSubDomains: true, preload: true }
        : false,
    }),
  );

  app.use(cors(corsOptions));
  app.use(requestId);
  app.use(
    pinoHttp({
      logger,
      // Strip query strings from logged URLs: media tokens travel in
      // ?t=... and must never land in access logs.
      serializers: {
        req: (req) => ({
          id: req.id,
          method: req.method,
          url: typeof req.url === 'string' ? req.url.split('?')[0] : req.url,
          headers: req.headers,
        }),
      },
      genReqId: (req) => (req as Request).id,
      autoLogging: {
        ignore: (req) => req.url === '/health' || req.url === '/ready',
      },
      customLogLevel: (_req, res, error) => {
        if (error || res.statusCode >= 500) return 'error';
        if (res.statusCode >= 400) return 'warn';
        return 'info';
      },
    }),
  );

  app.use(express.json({ limit: '32kb', strict: true, type: 'application/json' }));
  app.use(cookieParser());
  app.use(rejectDangerousKeys);
  app.use(globalLimiter);
  app.use(compression());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', version: '1.0.0', uptime: Math.round(process.uptime()) });
  });

  app.get('/ready', (_req, res) => {
    if (!isDatabaseReady()) {
      res.status(503).json({ status: 'not_ready' });
      return;
    }
    res.json({ status: 'ready' });
  });

  app.use('/api/v1', apiRouter);
  app.use('/api/rankings', rankingRouter);

  const frontendDistDir = resolveFrontendDistDir();
  if (frontendDistDir) {
    app.use(express.static(frontendDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path === '/api') {
        next();
        return;
      }
      res.sendFile(path.join(frontendDistDir, 'index.html'));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
