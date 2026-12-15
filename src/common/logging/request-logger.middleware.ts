import { Injectable, Logger, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { auditStorage } from './audit-context';
import * as winston from 'winston';

/**
 * Access log: one entry per HTTP request handled by the API, stored in the
 * journal_operations table (migration 006), and also written to
 * logs/requests.log (JSON lines, fallback if the DB is down) and to the
 * regular application logs.
 *
 * Logged: time, client IP, user (code + username when authenticated; on
 * login/register, the identifier that was tried), method, path, status,
 * duration, response size, user agent.
 * Never logged: request/response bodies (passwords, payment data…) and the
 * values of sensitive query parameters.
 */
const SENSITIVE_QUERY_KEYS = /^(token|access_token|code|otp|password|pwd|secret|key|signature)$/i;

const requestsFile = winston.createLogger({
  transports: [
    new winston.transports.File({
      filename: 'logs/requests.log',
      maxsize: 10 * 1024 * 1024, // rotate every 10 MB…
      maxFiles: 10, // …and keep the last 10 files
      format: winston.format.combine(
        winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
        winston.format.json(),
      ),
    }),
  ],
});

function redactUrl(originalUrl: string): string {
  const q = originalUrl.indexOf('?');
  if (q === -1) return originalUrl;
  const params = new URLSearchParams(originalUrl.slice(q + 1));
  for (const key of [...params.keys()]) {
    if (SENSITIVE_QUERY_KEYS.test(key)) params.set(key, '***');
  }
  const query = params.toString();
  return originalUrl.slice(0, q) + (query ? `?${query}` : '');
}

function clientIp(req: Request): string {
  const ip = req.ip || req.socket?.remoteAddress || '';
  return ip.replace(/^::ffff:/, '');
}

@Injectable()
export class RequestLoggerMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  constructor(private readonly dataSource: DataSource) {}

  use(req: Request, res: Response, next: NextFunction) {
    const start = process.hrtime.bigint();
    const requestId = randomUUID();

    // 'finish' fires after guards ran, so req.user is known for authenticated calls.
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
      const user = (req as Request & { user?: { code?: number; username?: string } }).user;
      // On login/register, keep which identifier was tried (never the password).
      const body = req.body as { username?: unknown } | undefined;
      const attempted =
        !user && /\/auth\/(login|register)$/.test(req.path) && typeof body?.username === 'string'
          ? body.username.slice(0, 100)
          : null;
      const entry = {
        requestId,
        ip: clientIp(req),
        userCode: user?.code ?? null,
        username: user?.username ?? attempted,
        method: req.method,
        url: redactUrl(req.originalUrl),
        status: res.statusCode,
        durationMs: Math.round(durationMs),
        bytes: Number(res.getHeader('content-length')) || 0,
        userAgent: req.get('user-agent') ?? '',
      };

      requestsFile.info('request', entry);
      void this.saveToDatabase(entry);

      const who = entry.userCode
        ? `${entry.username}#${entry.userCode}`
        : entry.username
          ? `tentative:${entry.username}`
          : 'anonyme';
      const line = `${entry.method} ${entry.url} ${entry.status} ${entry.durationMs}ms - ${who} @ ${entry.ip}`;
      if (entry.status >= 500) this.logger.error(line);
      else if (entry.status >= 400) this.logger.warn(line);
      else this.logger.log(line);
    });

    // Everything that runs for this request (guards, services, SQL) sees this context.
    auditStorage.run({ requestId, ip: clientIp(req), req }, () => next());
  }

  /** Inserts the entry in journal_operations; a DB failure never breaks the request. */
  private async saveToDatabase(entry: {
    requestId: string;
    ip: string;
    userCode: number | null;
    username: string | null;
    method: string;
    url: string;
    status: number;
    durationMs: number;
    bytes: number;
    userAgent: string;
  }) {
    try {
      await this.dataSource.query(
        `INSERT INTO journal_operations
           (id_requete, adresse_ip, code_utilisateur, identifiant, methode, url, statut, duree_ms, taille_reponse, user_agent)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          entry.requestId,
          entry.ip.slice(0, 64),
          entry.userCode,
          entry.username?.slice(0, 255) ?? null,
          entry.method.slice(0, 10),
          entry.url,
          entry.status,
          entry.durationMs,
          entry.bytes,
          entry.userAgent,
        ],
      );
    } catch (err) {
      this.logger.error(`journal_operations insert failed: ${(err as Error).message}`);
    }
  }
}
