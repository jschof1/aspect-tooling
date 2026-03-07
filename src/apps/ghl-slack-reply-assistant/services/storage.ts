import { Env, ReplySet, ThreadContext } from "../types";

const KV_PREFIX = {
  PROCESSED: "processed:",
  THREAD: "thread:",
  REPLYSET: "replyset:",
  SENT: "sent:",
};

export async function markProcessed(
  kv: KVNamespace,
  messageId: string,
): Promise<void> {
  await kv.put(`${KV_PREFIX.PROCESSED}${messageId}`, "1");
}

export async function isProcessed(
  kv: KVNamespace,
  messageId: string,
): Promise<boolean> {
  const value = await kv.get(`${KV_PREFIX.PROCESSED}${messageId}`);
  return value !== null;
}

export async function storeThreadContext(
  kv: KVNamespace,
  slackTs: string,
  context: ThreadContext,
): Promise<void> {
  await kv.put(
    `${KV_PREFIX.THREAD}${slackTs}`,
    JSON.stringify(context),
    { expirationTtl: 86400 * 7 }, // 7 days
  );
}

export async function getThreadContext(
  kv: KVNamespace,
  slackTs: string,
): Promise<ThreadContext | null> {
  const value = await kv.get(`${KV_PREFIX.THREAD}${slackTs}`);
  return value ? JSON.parse(value) : null;
}

export async function storeReplySet(
  kv: KVNamespace,
  replySet: ReplySet,
): Promise<void> {
  await kv.put(
    `${KV_PREFIX.REPLYSET}${replySet.id}`,
    JSON.stringify(replySet),
    { expirationTtl: 86400 * 7 }, // 7 days
  );
}

export async function getReplySet(
  kv: KVNamespace,
  replySetId: string,
): Promise<ReplySet | null> {
  const value = await kv.get(`${KV_PREFIX.REPLYSET}${replySetId}`);
  return value ? JSON.parse(value) : null;
}

export async function markSent(
  kv: KVNamespace,
  actionId: string,
): Promise<boolean> {
  const key = `${KV_PREFIX.SENT}${actionId}`;
  const existing = await kv.get(key);
  if (existing) {
    return false; // Already sent
  }
  await kv.put(key, "1", { expirationTtl: 86400 * 7 });
  return true;
}
