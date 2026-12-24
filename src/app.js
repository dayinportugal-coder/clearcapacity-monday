import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { loadConfig } from "./config.js";
import { createLogger } from "./logger.js";
import { createAuthMiddlewares } from "./middleware/auth.js";
import { createMondayApiClient, MondayApiError } from "./services/mondayApi.js";
import { createStorageResolver, InMemoryStorage } from "./services/storage.js";
import { createHealthRouter } from "./routes/health.js";
import { createCapacityRouter } from "./routes/capacity.js";
import { createSettingsRouter } from "./routes/settings.js";
import { createLifecycleRouter } from "./routes/lifecycle.js";
import { createAssistantRouter } from "./routes/assistant.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, "../public");

export function createApp(overrides = {}) {
  const config = loadConfig(overrides.config);
  const logger = overrides.logger || createLogger("clearcapacity", config.logLevel);
  const auth = createAuthMiddlewares(config);
  const memoryStore = overrides.memoryStore || new InMemoryStorage();
  const resolveStorage = overrides.resolveStorage || createStorageResolver({ config, memoryStore });
  const mondayApi =
    overrides.mondayApi ||
    createMondayApiClient({
      apiUrl: config.apiUrl,
      apiVersion: config.apiVersion,
      logger,
    });

  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "1mb" }));

  app.use(createHealthRouter({ config }));
  app.use(createCapacityRouter({ config, auth, resolveStorage, mondayApi }));
  app.use(createSettingsRouter({ config, auth, resolveStorage }));
  app.use(createLifecycleRouter({ auth, logger }));
  app.use(createAssistantRouter({ config, auth, resolveStorage, mondayApi }));

  app.use(express.static(PUBLIC_DIR));

  app.use((err, _req, res, _next) => {
    if (err instanceof MondayApiError) {
      logger.error("monday.com API error", { status: err.status, message: err.message });
      return res.status(err.status >= 400 && err.status < 600 ? err.status : 502).json({
        error: "monday_api_error",
        message: err.message,
      });
    }
    logger.error("Unhandled error", { message: err?.message || String(err) });
    return res.status(500).json({
      error: "internal_error",
      message: "An unexpected error occurred.",
    });
  });

  return { app, config, memoryStore };
}
