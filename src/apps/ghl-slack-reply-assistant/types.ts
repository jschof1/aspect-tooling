export interface Env {
  GEMINI_API_KEY: string;
  SLACK_BOT_TOKEN: string;
  SLACK_SIGNING_SECRET: string;
  GHL_SEND_WEBHOOK_URL: string;
  GHL_SHARED_SECRET: string;
  TARGET_SLACK_CHANNEL_ID: string;
  SMITHERY_API_KEY: string;
  SMITHERY_NAMESPACE: string;
  SMITHERY_GHL_CONNECTION_ID: string;
  SMITHERY_SLACK_CONNECTION_ID: string;
  FORCE_CHECK_TOKEN: string;
  ASPECT_TOOLING: KVNamespace;
}

export interface GHLWebhookPayload {
  contact: {
    id: string;
    firstName?: string;
    lastName?: string;
    phone: string;
    email?: string;
  };
  message: {
    id: string;
    body: string;
    type: string;
    direction: string;
    dateAdded: string;
  };
  location?: {
    id: string;
    name: string;
  };
  conversation?: {
    id: string;
  };
}

export interface SlackInteractionPayload {
  type: "block_actions";
  actions: SlackAction[];
  user: {
    id: string;
    username: string;
    name: string;
  };
  channel: {
    id: string;
    name: string;
  };
  message: {
    ts: string;
    text?: string;
  };
  response_url: string;
}

export interface SlackAction {
  type: string;
  action_id: string;
  value: string;
}

export interface ReplySuggestion {
  text1: string;
  text2?: string;
  text3?: string;
}

export interface ReplySet {
  id: string;
  contactId: string;
  conversationId: string;
  phone: string;
  contactName: string;
  inboundMessage: string;
  options: ReplySuggestion[];
  slackTs: string;
  createdAt: number;
}

export interface ThreadContext {
  slackTs: string;
  contactId: string;
  conversationId: string;
  phone: string;
  contactName: string;
  inboundMessage: string;
  messageId: string;
  replySetId: string;
}
