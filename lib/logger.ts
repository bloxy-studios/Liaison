/**
 * Minimal structured JSON logger (server-only), pino-compatible surface.
 *
 * Why not pino directly: pino's dynamic transport-worker resolution does not
 * bundle under Turbopack/Next 16 on the Bun runtime. A dependency-free JSON
 * logger to stdout is portable, captured by Vercel/Fluid, and keeps the same
 * `loggerFor(component).info({...}, "msg")` API. Secret-bearing keys are redacted
 * so tokens never reach the logs.
 */
type Level = "fatal" | "error" | "warn" | "info" | "debug" | "trace";

const LEVEL_WEIGHT: Record<Level, number> = {
  fatal: 60,
  error: 50,
  warn: 40,
  info: 30,
  debug: 20,
  trace: 10,
};

const REDACT_KEYS = new Set([
  "token",
  "accesstoken",
  "refreshtoken",
  "access_token",
  "refresh_token",
  "client_secret",
  "clientsecret",
  "authorization",
  "password",
  "secret",
  "self_mcp_token",
  "token_encryption_key",
  "bearer",
  "credential",
  "apikey",
  "api_key",
  "authtoken",
  "encryptedtoken",
  "encrypted_token",
  "encryptedrefreshtoken",
  "encrypted_refresh_token",
]);

const MAX_DEPTH = 6;

function redact(value: unknown, depth = 0): unknown {
  if (value === null || typeof value !== "object" || depth >= MAX_DEPTH) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((v) => redact(v, depth + 1));
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = REDACT_KEYS.has(k.toLowerCase()) ? "[redacted]" : redact(v, depth + 1);
  }
  return out;
}

function minLevel(): number {
  const raw = (process.env.LOG_LEVEL || "info").toLowerCase();
  if (raw === "silent") return Number.POSITIVE_INFINITY;
  return LEVEL_WEIGHT[raw as Level] ?? LEVEL_WEIGHT.info;
}

export interface Logger {
  fatal(obj: Record<string, unknown> | string, msg?: string): void;
  error(obj: Record<string, unknown> | string, msg?: string): void;
  warn(obj: Record<string, unknown> | string, msg?: string): void;
  info(obj: Record<string, unknown> | string, msg?: string): void;
  debug(obj: Record<string, unknown> | string, msg?: string): void;
  trace(obj: Record<string, unknown> | string, msg?: string): void;
  child(bindings: Record<string, unknown>): Logger;
}

function makeLogger(bindings: Record<string, unknown>): Logger {
  function emit(level: Level, objOrMsg: Record<string, unknown> | string, msg?: string) {
    if (LEVEL_WEIGHT[level] < minLevel()) return;
    const fields = typeof objOrMsg === "string" ? { msg: objOrMsg } : { ...objOrMsg, msg };
    const line = {
      level,
      time: new Date().toISOString(),
      ...bindings,
      ...(redact(fields) as Record<string, unknown>),
    };
    process.stdout.write(`${JSON.stringify(line)}\n`);
  }
  return {
    fatal: (o, m) => emit("fatal", o, m),
    error: (o, m) => emit("error", o, m),
    warn: (o, m) => emit("warn", o, m),
    info: (o, m) => emit("info", o, m),
    debug: (o, m) => emit("debug", o, m),
    trace: (o, m) => emit("trace", o, m),
    child: (b) => makeLogger({ ...bindings, ...b }),
  };
}

export const logger: Logger = makeLogger({});

/** Child logger tagged with a component name. */
export function loggerFor(component: string): Logger {
  return logger.child({ component });
}
