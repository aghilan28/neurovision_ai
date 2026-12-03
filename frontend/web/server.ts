/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';

dotenv.config();

export interface AuthenticatedClinician {
  id: string;
  name: string;
  email: string;
  role: string;
  fullTitle: string;
  affiliation: string;
  montageStandard: string;
  avatarUrl: string;
}

interface StoredClinician extends AuthenticatedClinician {
  passwordSalt: string;
  passwordHash: string;
}

interface SessionRecord {
  user: AuthenticatedClinician;
  createdAt: number;
  expiresAt: number;
}

const SESSION_COOKIE_NAME = 'nv_session';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

function setNoStoreHeaders(res: Response): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
}

async function startServer(): Promise<void> {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.set('trust proxy', 1);
  app.use(express.json());

  app.get('/api/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok', service: 'neurovision-web' });
  });

  // ── Proxy /api/auth, /api/v1 and /v1 requests to FastAPI (Authoritative Auth) ──
  const backendBaseUrl = process.env.VITE_BACKEND_URL || 'http://127.0.0.1:8000';
  const proxyToBackend = async (req: Request, res: Response, overridePath?: string): Promise<void> => {
    const targetUrl = new URL(overridePath || req.originalUrl, backendBaseUrl);
    try {
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (!v || k.toLowerCase() === 'host' || k.toLowerCase() === 'content-length') continue;
        if (Array.isArray(v)) {
          v.forEach((val) => headers.append(k, val));
        } else {
          headers.set(k, v);
        }
      }

      let body: any = undefined;
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        if (overridePath === '/api/v1/auth/login' && req.body && typeof req.body === 'object') {
          const email = typeof req.body.email === 'string' ? req.body.email : req.body.username;
          body = JSON.stringify({ username: email, password: req.body.password });
          headers.set('content-type', 'application/json');
        } else if (req.body && Object.keys(req.body).length > 0) {
          body = JSON.stringify(req.body);
          headers.set('content-type', 'application/json');
        } else {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(chunk as Buffer);
          }
          body = chunks.length > 0 ? Buffer.concat(chunks) : undefined;
        }
      }

      const backendRes = await fetch(targetUrl.toString(), {
        method: req.method,
        headers,
        body,
        redirect: 'manual',
      });

      res.status(backendRes.status);
      backendRes.headers.forEach((value, name) => {
        const lower = name.toLowerCase();
        if (lower === 'transfer-encoding' || lower === 'set-cookie') return;
        res.setHeader(name, value);
      });
      const setCookies = typeof (backendRes.headers as any).getSetCookie === 'function'
        ? (backendRes.headers as any).getSetCookie()
        : [];
      if (setCookies.length > 0) {
        res.setHeader('Set-Cookie', setCookies);
      }

      const resBuf = Buffer.from(await backendRes.arrayBuffer());
      res.send(resBuf);
    } catch (err) {
      console.error(`[PROXY ERROR] Failed forwarding to ${targetUrl.toString()}:`, err);
      res.status(502).json({
        detail: `Backend gateway error: Unable to reach NeuroVision AI engine at ${backendBaseUrl}`,
      });
    }
  };

  app.get('/api/auth/session', (req: Request, res: Response) => {
    setNoStoreHeaders(res);
    return proxyToBackend(req, res, '/v1/auth/session');
  });
  app.post('/api/auth/login', (req: Request, res: Response) => {
    setNoStoreHeaders(res);
    return proxyToBackend(req, res, '/api/v1/auth/login');
  });
  app.post('/api/auth/logout', (req: Request, res: Response) => {
    setNoStoreHeaders(res);
    return proxyToBackend(req, res, '/v1/auth/logout');
  });
  app.all(['/api/auth/sso/*'], (req: Request, res: Response) => {
    setNoStoreHeaders(res);
    const rewritten = req.originalUrl.replace(/^\/api\/auth\/sso/, '/v1/auth/sso');
    return proxyToBackend(req, res, rewritten);
  });

  app.all(['/api/v1', '/api/v1/*'], (req, res) => proxyToBackend(req, res));
  app.all(['/v1', '/v1/*'], (req, res) => proxyToBackend(req, res));

  // ── Frontend Serving (Vite Dev Middleware or Built Dist) ───────────────────
  if (isProd && fs.existsSync(path.resolve(process.cwd(), 'dist', 'index.html'))) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Endpoint not found' });
        return;
      }
      setNoStoreHeaders(res);
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });

    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      // Prevent browser back/bfcache from serving cached protected documents
      if (req.method === 'GET' && !req.path.includes('.')) {
        setNoStoreHeaders(res);
      }
      vite.middlewares(req, res, next);
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`NeuroVision server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start NeuroVision server:', err);
  process.exit(1);
});
