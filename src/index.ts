import { Hono } from "hono";
import { Env } from "./apps/ghl-slack-reply-assistant/types";
import { healthRoute } from "./apps/ghl-slack-reply-assistant/routes/health";
import { ghlIncomingRoute } from "./apps/ghl-slack-reply-assistant/routes/ghl-incoming";
import { slackInteractionsRoute } from "./apps/ghl-slack-reply-assistant/routes/slack-interactions";
import { forceCheckRoute } from "./apps/ghl-slack-reply-assistant/routes/force-check";
import { pollGHL } from "./apps/ghl-slack-reply-assistant/services/poller";

const app = new Hono<{ Bindings: Env }>();

// Routes
app.route("/health", healthRoute);
app.route("/ghl/incoming", ghlIncomingRoute);
app.route("/slack/interactions", slackInteractionsRoute);
app.route("/tasks/force-check", forceCheckRoute);

export default {
  fetch: app.fetch,
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(pollGHL(env));
  },
};
