import { Router } from "express";

export function createHealthRouter({ config }) {
  const router = Router();
  router.get("/health", (_req, res) => {
    res.status(200).json({
      ok: true,
      app: config.appName || "ClearCapacity",
      version: config.appVersion || "1.0.0",
    });
  });
  return router;
}
