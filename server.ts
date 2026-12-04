import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';

import authRoutes from './src/server/routes/authRoutes.ts';
import userRoutes from './src/server/routes/userRoutes.ts';
import routeRoutes from './src/server/routes/routeRoutes.ts';
import applicationRoutes from './src/server/routes/applicationRoutes.ts';
import passRoutes from './src/server/routes/passRoutes.ts';
import paymentRoutes from './src/server/routes/paymentRoutes.ts';
import trackingRoutes from './src/server/routes/trackingRoutes.ts';
import sosRoutes from './src/server/routes/sosRoutes.ts';
import newsRewardsRoutes from './src/server/routes/newsRewardsRoutes.ts';
import dailyNewsRoutes from './src/server/routes/dailyNewsRoutes.ts';
import adminRoutes from './src/server/routes/adminRoutes.ts';
import { initSocketIO } from './src/server/sockets/socketHandler.ts';
import { initDailyNewsScheduler } from './src/server/services/dailyNewsService.ts';
import { syncAllDevPassesToProductionDb } from './src/server/services/productionPassSync.ts';

dotenv.config();

function getFirebaseAuthTargetHost(): string {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { authDomain?: string };
    if (parsed.authDomain && /^[a-z0-9.-]+$/i.test(parsed.authDomain)) {
      return parsed.authDomain;
    }
  } catch {
    // Fallback to environment override if config file is unavailable
  }
  return process.env.FIREBASE_AUTH_DOMAIN || 'lateral-course-t9v0l.firebaseapp.com';
}

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'content-encoding',
  'content-length',
]);

async function readRawRequestBody(req: express.Request): Promise<Buffer | undefined> {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : Buffer.from(chunk));
  }
  return chunks.length > 0 ? Buffer.concat(chunks) : undefined;
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const PORT = Number(process.env.PORT || 3000);
  const firebaseAuthTargetHost = getFirebaseAuthTargetHost();

  app.set('trust proxy', 1);

  const allowedSameOriginHosts = new Set([
    'tn-digital-pass.ai.studio',
    'tn-digital-pass-688398324995.asia-southeast1.run.app',
  ]);

  function resolvePublicFirebaseInitConfig(req: express.Request) {
    try {
      const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as Record<string, string>;
      const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
        .split(',')[0]
        .trim()
        .toLowerCase();
      const hostname = rawHost.split(':')[0];
      const useRequestHost =
        allowedSameOriginHosts.has(hostname) ||
        /^ais-(?:dev|pre|mob)-[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/.test(hostname);

      return {
        apiKey: parsed.apiKey,
        authDomain: useRequestHost ? rawHost : parsed.authDomain || firebaseAuthTargetHost,
        projectId: parsed.projectId,
        storageBucket: parsed.storageBucket,
        messagingSenderId: parsed.messagingSenderId,
        appId: parsed.appId,
      };
    } catch {
      return null;
    }
  }

  // Same-origin Firebase Hosting init config endpoint expected by Firebase Auth helper widget
  app.get('/__/firebase/init.json', (req, res) => {
    const initConfig = resolvePublicFirebaseInitConfig(req);
    if (!initConfig) {
      return res.status(404).json({ error: 'Firebase config not available.' });
    }
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.json(initConfig);
  });

  // Same-origin Firebase Auth helper reverse proxy (/__/auth/*) so browsers never need direct *.firebaseapp.com access.
  // Mounted before helmet, body parsers, Vite dev middleware, and the SPA catch-all route.
  app.use('/__/auth', async (req, res) => {
    try {
      const targetUrl = `https://${firebaseAuthTargetHost}${req.originalUrl}`;
      const forwardHeaders = new Headers();
      for (const [key, value] of Object.entries(req.headers)) {
        const lower = key.toLowerCase();
        if (
          HOP_BY_HOP_HEADERS.has(lower) ||
          lower === 'host' ||
          lower === 'accept-encoding' ||
          lower === 'authorization' ||
          lower.startsWith('x-forwarded-')
        ) {
          continue;
        }
        if (lower === 'cookie' && typeof value === 'string') {
          const filteredCookies = value
            .split(';')
            .map((part) => part.trim())
            .filter((part) => part && !part.startsWith('tn_token='))
            .join('; ');
          if (filteredCookies) forwardHeaders.set('cookie', filteredCookies);
          continue;
        }
        if (Array.isArray(value)) {
          for (const item of value) forwardHeaders.append(key, item);
        } else if (typeof value === 'string') {
          forwardHeaders.set(key, value);
        }
      }

      const body = await readRawRequestBody(req);
      const upstream = await fetch(targetUrl, {
        method: req.method,
        headers: forwardHeaders,
        body: body ? new Uint8Array(body) : undefined,
        redirect: 'manual',
        signal: AbortSignal.timeout(15000),
      });

      res.status(upstream.status);

      upstream.headers.forEach((value, key) => {
        const lower = key.toLowerCase();
        if (HOP_BY_HOP_HEADERS.has(lower) || lower === 'set-cookie') return;
        if (lower === 'location' && value.startsWith(`https://${firebaseAuthTargetHost}/__/auth/`)) {
          res.setHeader(key, value.slice(`https://${firebaseAuthTargetHost}`.length));
          return;
        }
        res.setHeader(key, value);
      });

      const setCookies =
        typeof (upstream.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie === 'function'
          ? (upstream.headers as Headers & { getSetCookie: () => string[] }).getSetCookie()
          : [];
      if (setCookies.length > 0) {
        const rewrittenCookies = setCookies.map((cookie) =>
          cookie.replace(/;\s*Domain=[^;]+/gi, '')
        );
        res.setHeader('set-cookie', rewrittenCookies);
      }

      if (req.method === 'HEAD' || upstream.status === 204 || upstream.status === 304) {
        return res.end();
      }

      const payload = Buffer.from(await upstream.arrayBuffer());
      return res.send(payload);
    } catch (error) {
      console.error('Firebase auth proxy error:', error instanceof Error ? error.message : String(error));
      return res.status(502).send('Authentication helper proxy unavailable.');
    }
  });

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      xFrameOptions: false,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    })
  );
  app.use(
    cors({
      origin: true,
      credentials: true,
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true, limit: '5mb' }));

  // CSRF defense for cookie-authenticated state-changing requests
  app.use('/api', (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const hasBearer = typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ');
    if (hasBearer) return next();
    if (!req.cookies?.tn_token) return next();

    const hasCustomHeader = req.headers['x-requested-with'] === 'XMLHttpRequest';
    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    let sameOrigin = false;
    if (originHeader && hostHeader) {
      try {
        sameOrigin = new URL(originHeader).host.toLowerCase() === hostHeader;
      } catch {
        sameOrigin = false;
      }
    }

    if (hasCustomHeader || sameOrigin) return next();
    return res.status(403).json({ error: 'Cross-site request blocked.' });
  });

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 500,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api', apiLimiter);

  initSocketIO(server);

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'tn-digital-pass' });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/user', userRoutes);
  app.use('/api/routes', routeRoutes);
  app.use('/api/applications', applicationRoutes);
  app.use('/api/passes', passRoutes);
  app.use('/api/payments', paymentRoutes);
  app.use('/api/tracking', trackingRoutes);
  app.use('/api/sos', sosRoutes);
  app.use('/api/community', newsRewardsRoutes);
  app.use('/api/daily-news', dailyNewsRoutes);
  app.use('/api/admin', adminRoutes);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        index: false,
      })
    );
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api')) {
        return res.status(404).json({ error: 'API endpoint not found.' });
      }
      res.setHeader('Cache-Control', 'no-cache');
      return res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`TN BUS SEVAI server listening on http://0.0.0.0:${PORT}`);
    initDailyNewsScheduler();
    void syncAllDevPassesToProductionDb();
  });
}

startServer().catch((err) => {
  console.error('Failed to start TN Digital Pass server:', err);
  process.exit(1);
});
