import jwt from "jsonwebtoken";

function extractToken(req) {
  const header = req.headers.authorization || req.headers.Authorization;
  if (header && typeof header === "string") {
    const trimmed = header.trim();
    if (trimmed) {
      if (trimmed.toLowerCase().startsWith("bearer ")) {
        return trimmed.slice(7).trim() || null;
      }
      return trimmed;
    }
  }
  return null;
}

function normalizeClaims(decoded) {
  const dat = decoded && typeof decoded.dat === "object" && decoded.dat !== null ? decoded.dat : {};
  const accountId = decoded.accountId ?? dat.account_id ?? dat.accountId ?? null;
  const userId = decoded.userId ?? dat.user_id ?? dat.userId ?? null;
  const userName = decoded.userName ?? dat.user_name ?? dat.userName ?? null;
  const shortLivedToken = decoded.shortLivedToken ?? dat.shortLivedToken ?? null;
  const subscription = decoded.subscription ?? dat.subscription ?? null;

  return {
    accountId: accountId !== null ? String(accountId) : null,
    userId: userId !== null ? String(userId) : null,
    userName: userName ? String(userName) : null,
    shortLivedToken,
    subscription,
    aud: decoded.aud ?? null,
    exp: decoded.exp ?? null,
    iat: decoded.iat ?? null,
    raw: decoded,
  };
}

function createJwtMiddleware(getSecret, modeName, config) {
  return (req, res, next) => {
    if (config.allowDemoMode && req.headers["x-demo-mode"] === "true") {
      req.mondayAuth = {
        accountId: String(req.headers["x-demo-account"] || "demo-account"),
        userId: String(req.headers["x-demo-user"] || "demo-user-1"),
        userName: String(req.headers["x-demo-username"] || "Demo User"),
        shortLivedToken: null,
        subscription: { plan_id: String(req.headers["x-demo-plan"] || "free"), is_trial: false },
        isDemo: true,
      };
      return next();
    }

    const token = extractToken(req);
    if (!token) {
      return res.status(401).json({
        error: "unauthorized",
        message: `Missing Authorization token for ${modeName}.`,
      });
    }

    const secret = getSecret();
    if (!secret) {
      return res.status(500).json({
        error: "server_misconfigured",
        message: `Missing secret configuration for ${modeName}.`,
      });
    }

    try {
      const decoded = jwt.verify(token, secret);
      req.mondayAuth = normalizeClaims(decoded);
      return next();
    } catch {
      return res.status(401).json({
        error: "invalid_token",
        message: `Invalid or expired ${modeName} token.`,
      });
    }
  };
}

export function createAuthMiddlewares(config) {
  return {
    verifyViewSession: createJwtMiddleware(() => config.clientSecret, "view session", config),
    verifyLifecycleWebhook: createJwtMiddleware(() => config.signingSecret, "lifecycle webhook", config),
  };
}
