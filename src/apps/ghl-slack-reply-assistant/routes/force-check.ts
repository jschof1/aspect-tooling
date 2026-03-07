import { Hono } from "hono";
import { Env } from "../types";
import { createLogger } from "../../../lib/logger";
import { pollGHL } from "../services/poller";

export const forceCheckRoute = new Hono<{ Bindings: Env }>();

forceCheckRoute.post("/", async (c) => {
  const env = c.env;
  const logger = createLogger({
    app: "ghl-slack-reply-assistant",
    action: "force-check",
  });

  const authHeader = c.req.header("Authorization");
  const expectedToken = `Bearer ${env.FORCE_CHECK_TOKEN}`;

  if (authHeader !== expectedToken) {
    logger.warn("Unauthorized force-check attempt");
    return c.json({ error: "Unauthorized" }, 401);
  }

  // Run poller in background (Cloudflare Workers will wait for waitUntil)
  c.executionCtx.waitUntil(pollGHL(env));

  return c.json({ status: "triggered" });
});
