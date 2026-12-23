import { EnvironmentVariablesManager } from "@mondaycom/apps-sdk";

let envManager = null;
try {
  envManager = new EnvironmentVariablesManager();
} catch {
  envManager = null;
}

function getEnv(key, fallback = undefined) {
  if (process.env[key] !== undefined && process.env[key] !== "") {
    return process.env[key];
  }
  if (envManager) {
    try {
      const val = envManager.get(key);
      if (val !== undefined && val !== null && val !== "") return String(val);
    } catch {
      // Fallback to undefined in local/test runs
    }
  }
  return fallback;
}

function parseBool(val, defaultVal = false) {
  if (val === undefined || val === null || val === "") return defaultVal;
  return ["1", "true", "yes", "on"].includes(String(val).toLowerCase().trim());
}

export function loadConfig(overrides = {}) {
  return {
    appName: overrides.appName ?? "ClearCapacity",
    appVersion: overrides.appVersion ?? "1.0.0",
    port: Number(overrides.port ?? getEnv("PORT", "8080")),
    logLevel: overrides.logLevel ?? getEnv("LOG_LEVEL", "info"),
    clientSecret: overrides.clientSecret ?? getEnv("MONDAY_CLIENT_SECRET", ""),
    signingSecret: overrides.signingSecret ?? getEnv("MONDAY_SIGNING_SECRET", ""),
    apiUrl: overrides.apiUrl ?? getEnv("MONDAY_API_URL", "https://api.monday.com/v2"),
    apiVersion: overrides.apiVersion ?? getEnv("MONDAY_API_VERSION", "2024-10"),
    enforceSubscription:
      overrides.enforceSubscription !== undefined
        ? Boolean(overrides.enforceSubscription)
        : parseBool(getEnv("ENFORCE_SUBSCRIPTION", "true"), true),
    allowDemoMode:
      overrides.allowDemoMode !== undefined
        ? Boolean(overrides.allowDemoMode)
        : parseBool(getEnv("ALLOW_DEMO_MODE", "false"), false),
    useInMemoryStorage:
      overrides.useInMemoryStorage !== undefined
        ? Boolean(overrides.useInMemoryStorage)
        : parseBool(getEnv("USE_IN_MEMORY_STORAGE", "false"), false),
  };
}
