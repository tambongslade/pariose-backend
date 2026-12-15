import { AsyncLocalStorage } from 'async_hooks';

/**
 * Per-request audit context, available anywhere during the request
 * (services, repositories…) without passing it around.
 *
 * RequestLoggerMiddleware opens it; the TypeORM hook below reads it so that
 * the PostgreSQL trigger behind journal_modifications (migration 007) knows
 * who changed what, from which IP, in which HTTP request.
 */
export interface AuditContext {
  requestId: string;
  ip: string;
  /** Express request: req.user is filled later by the JWT guard. */
  req: { user?: { code?: number } };
}

export const auditStorage = new AsyncLocalStorage<AuditContext>();

const WRITE_QUERY = /^\s*(INSERT|UPDATE|DELETE|WITH|MERGE)\b/i;
const SET_CONTEXT = `SELECT set_config('app.user_code', $1, false),
                            set_config('app.ip', $2, false),
                            set_config('app.request_id', $3, false)`;

/**
 * Before every write statement, copy the audit context into PostgreSQL
 * session settings on the same connection (so it also works inside
 * transactions). Values are always (re)set, even when empty, so a pooled
 * connection never keeps the previous request's user.
 */
export function installAuditQueryHook(): void {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { PostgresQueryRunner } = require('typeorm/driver/postgres/PostgresQueryRunner');
  const proto = PostgresQueryRunner.prototype;
  if (proto.__auditHookInstalled) return;
  const originalQuery = proto.query;

  proto.query = async function (this: unknown, query: string, parameters?: unknown[], ...rest: unknown[]) {
    if (typeof query === 'string' && WRITE_QUERY.test(query)) {
      const ctx = auditStorage.getStore();
      const userCode = ctx?.req?.user?.code;
      await originalQuery.call(this, SET_CONTEXT, [
        userCode != null ? String(userCode) : '',
        ctx?.ip ?? '',
        ctx?.requestId ?? '',
      ]);
    }
    return originalQuery.call(this, query, parameters, ...rest);
  };
  proto.__auditHookInstalled = true;
}
