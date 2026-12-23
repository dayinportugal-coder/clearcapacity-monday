import { Router } from "express";

const KNOWN_EVENTS = new Set([
  "install",
  "uninstall",
  "app_subscription_created",
  "app_subscription_changed",
  "app_subscription_cancelled_by_user",
  "app_subscription_renewed",
  "app_trial_subscription_started",
  "app_trial_subscription_ended",
]);

export function createLifecycleRouter({ auth, logger }) {
  const router = Router();

  router.post("/lifecycle", auth.verifyLifecycleWebhook, (req, res) => {
    const eventType = String(req.body?.type || "unknown");
    const data = req.body?.data || {};

    logger?.info("Received monday.com lifecycle webhook", {
      eventType,
      known: KNOWN_EVENTS.has(eventType),
      accountId: data.account_id ?? req.mondayAuth?.accountId ?? null,
      userId: data.user_id ?? req.mondayAuth?.userId ?? null,
      planId: data.subscription?.plan_id ?? null,
      isTrial: data.subscription?.is_trial ?? null,
    });

    return res.status(200).json({
      received: true,
      type: eventType,
    });
  });

  return router;
}
