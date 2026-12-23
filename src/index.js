import { createApp } from "./app.js";
import { createLogger } from "./logger.js";

const { app, config } = createApp();
const logger = createLogger("clearcapacity", config.logLevel);

app.listen(config.port, () => {
  logger.info(`ClearCapacity server listening on port ${config.port}`, {
    version: config.appVersion,
    enforceSubscription: config.enforceSubscription,
  });
});
