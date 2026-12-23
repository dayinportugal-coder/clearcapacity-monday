const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 99 };

export function createLogger(service = "clearcapacity", level = "info") {
  const minLevel = LEVELS[level] ?? LEVELS.info;

  function emit(lvl, message, meta) {
    if ((LEVELS[lvl] ?? 20) < minLevel) return;
    const entry = {
      ts: new Date().toISOString(),
      level: lvl,
      service,
      message,
      ...(meta ? { meta } : {}),
    };
    const line = JSON.stringify(entry);
    if (lvl === "error") console.error(line);
    else if (lvl === "warn") console.warn(line);
    else console.log(line);
  }

  return {
    debug: (msg, meta) => emit("debug", msg, meta),
    info: (msg, meta) => emit("info", msg, meta),
    warn: (msg, meta) => emit("warn", msg, meta),
    error: (msg, meta) => emit("error", msg, meta),
  };
}
