import { Hono } from "hono";
import { Env } from "../types";

export const healthRoute = new Hono<{ Bindings: Env }>();

healthRoute.get("/", (c) => {
  return c.json({ status: "ok", timestamp: new Date().toISOString() });
});
