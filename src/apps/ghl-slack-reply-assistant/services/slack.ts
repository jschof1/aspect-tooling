import { getEnvVar } from "../../../lib/env";
import { ReplySuggestion, ReplySet } from "../types";
import { SmitheryClient } from "../../../lib/smithery";

export async function postSlackCard(
  env: any,
  contactName: string,
  contactPhone: string,
  locationName: string,
  inboundMessage: string,
  replySet: ReplySet,
): Promise<{ ts: string; channel: string }> {
  const smithery = new SmitheryClient(env.SMITHERY_API_KEY, env.SMITHERY_NAMESPACE);
  const blocks = buildSlackBlocks(
    contactName,
    contactPhone,
    locationName,
    inboundMessage,
    replySet,
  );

  const result = await smithery.callTool<{ ts: string; channel: string }>(
    env.SMITHERY_SLACK_CONNECTION_ID,
    "send_message",
    {
      channel: env.TARGET_SLACK_CHANNEL_ID,
      blocks,
      text: `New SMS from ${contactName}`,
    }
  );

  return result;
}

export async function updateSlackCard(
  env: any,
  ts: string,
  contactName: string,
  contactPhone: string,
  locationName: string,
  inboundMessage: string,
  replySet: ReplySet,
  sentOption?: number,
): Promise<void> {
  const smithery = new SmitheryClient(env.SMITHERY_API_KEY, env.SMITHERY_NAMESPACE);
  const blocks = buildSlackBlocks(
    contactName,
    contactPhone,
    locationName,
    inboundMessage,
    replySet,
    sentOption,
  );

  await smithery.callTool(
    env.SMITHERY_SLACK_CONNECTION_ID,
    "updates_a_slack_message",
    {
      channel: env.TARGET_SLACK_CHANNEL_ID,
      ts,
      blocks,
      text: sentOption
        ? `SMS sent to ${contactName}`
        : `New SMS from ${contactName}`,
    }
  );
}

function buildSlackBlocks(
  contactName: string,
  contactPhone: string,
  locationName: string,
  inboundMessage: string,
  replySet: ReplySet,
  sentOption?: number,
): unknown[] {
  const blocks: unknown[] = [
    {
      type: "header",
      text: {
        type: "plain_text",
        text: `📱 New SMS from ${contactName}`,
        emoji: true,
      },
    },
    {
      type: "section",
      fields: [
        {
          type: "mrkdwn",
          text: `*Phone:*\n${contactPhone}`,
        },
        {
          type: "mrkdwn",
          text: `*Location:*\n${locationName}`,
        },
      ],
    },
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*Message:*\n${inboundMessage}`,
      },
    },
    { type: "divider" },
  ];

  // Add reply options
  replySet.options.forEach((option, index) => {
    const optionNum = index + 1;
    const isSent = sentOption === optionNum;
    const text = formatReplyOption(option);

    const sectionBlock: unknown = {
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*Reply Option ${optionNum}:${isSent ? " ✅ SENT" : ""}*\n${text}`,
      },
    };

    if (!sentOption) {
      (sectionBlock as Record<string, unknown>).accessory = {
        type: "button",
        text: {
          type: "plain_text",
          text: `Send ${optionNum}`,
          emoji: true,
        },
        value: JSON.stringify({
          replyIndex: index,
          replySetId: replySet.id,
          slackTs: replySet.slackTs,
        }),
        action_id: `send_${optionNum}`,
      };
    }

    blocks.push(sectionBlock);
  });

  if (sentOption) {
    blocks.push({
      type: "context",
      elements: [
        {
          type: "mrkdwn",
          text: `Sent via GoHighLevel at ${new Date().toLocaleString("en-GB", {
            timeZone: "Europe/London",
          })}`,
        },
      ],
    });
  } else {
    blocks.push(
      { type: "divider" },
      {
        type: "actions",
        elements: [
          {
            type: "button",
            text: {
              type: "plain_text",
              text: "🔄 Regenerate",
              emoji: true,
            },
            value: JSON.stringify({
              slackTs: replySet.slackTs,
              conversationId: replySet.conversationId,
              contactId: replySet.contactId,
            }),
            action_id: "regenerate",
          },
        ],
      },
    );
  }

  return blocks;
}

function formatReplyOption(option: ReplySuggestion): string {
  let text = `Text 1: ${option.text1}`;
  if (option.text2) {
    text += `\nText 2: ${option.text2}`;
  }
  if (option.text3) {
    text += `\nText 3: ${option.text3}`;
  }
  return text;
}
