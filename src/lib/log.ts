type Ctx = Record<string, unknown>;

function line(level: string, msg: string, ctx?: Ctx): string {
  return JSON.stringify({ level, msg, ...ctx, time: new Date().toISOString() });
}

/** Minimal structured logger. Never use console.log directly in app code. */
export const log = {
  info: (msg: string, ctx?: Ctx) => console.info(line('info', msg, ctx)),
  warn: (msg: string, ctx?: Ctx) => console.warn(line('warn', msg, ctx)),
  error: (msg: string, ctx?: Ctx) => console.error(line('error', msg, ctx)),
};
