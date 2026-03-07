import { getEnvVar } from "../../../lib/env";
import { ReplySet, ThreadContext } from "../types";
import { SmitheryClient } from "../../../lib/smithery";

export async function sendSMSViaGHL(
  env: any,
  contactId: string,
  contactPhone: string,
  messageBody: string,
  conversationId?: string,
): Promise<void> {
  const smithery = new SmitheryClient(env.SMITHERY_API_KEY, env.SMITHERY_NAMESPACE);
  
  await smithery.callTool(
    env.SMITHERY_GHL_CONNECTION_ID,
    "send_sms",
    {
      contactId,
      phone: contactPhone,
      body: messageBody,
      conversationId,
    }
  );
}
