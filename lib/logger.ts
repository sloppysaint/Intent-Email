// Minimal logger: everything in development, only warnings and errors in production.

const dev = process.env.NODE_ENV !== "production";
type Args = unknown[];

export const logger = {
  debug: (...a: Args) => dev && console.debug(...a),
  info: (...a: Args) => dev && console.info(...a),
  warn: (...a: Args) => console.warn(...a),
  error: (...a: Args) => console.error(...a),
};
