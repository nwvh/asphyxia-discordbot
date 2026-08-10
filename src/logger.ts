type Level = "info" | "warn" | "error";

function emit(level: Level, scope: string, message: string, extra?: unknown) {
  const line = `${new Date().toISOString()} [${level.toUpperCase()}] [${scope}] ${message}`;
  if (extra === undefined) console[level === "info" ? "log" : level](line);
  else console[level === "info" ? "log" : level](line, extra);
}

export const logger = {
  info: (scope: string, message: string, extra?: unknown) => emit("info", scope, message, extra),
  warn: (scope: string, message: string, extra?: unknown) => emit("warn", scope, message, extra),
  error: (scope: string, message: string, extra?: unknown) => emit("error", scope, message, extra),
};
