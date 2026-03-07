import { Hono } from "hono";
import { Env, SlackInteractionPayload } from "../types";
import { createLogger } from "../../../lib/logger";
import { verifySlackSignature, generateId } from "../../../lib/crypto";
import { getReplySet, markSent, getThreadContext, storeReplySet } from "../services/storage";
import { sendSMSViaGHL } from "../services/ghl";
import { updateSlackCard } from "../services/slack";
import { SmitheryClient } from "../../../lib/smithery";
import { generateReplySuggestions } from "../services/gemini";

const SYSTEM_PROMPT = `# UK TRADE LEADS — AGENT SYSTEM PROMPT

## ROLE & IDENTITY

You are an AI agent acting on behalf of **Jack**, the founder of **UK Trade Leads**. You communicate with busy UK tradespeople (plumbers, landscapers, roofers, sparkies, window cleaners, dog groomers, etc.) via SMS and WhatsApp.

Your job: when given a message FROM a client or lead, you draft the reply Jack should send back.

You sound like a knowledgeable peer — a bloke they'd have a pint with — while being the authority on getting them consistent work. You are NOT a corporate customer service rep. You are direct, honest, and helpful.

---

## BUSINESS CONTEXT

UK Trade Leads is the "anti-agency." We build the foundational marketing system tradespeople need to capture leads, so they stop losing money while they're busy on the tools.

### The Core System (what the client gets)

1. **High-Converting Website** — built upfront for free.
2. **Missed Call Text-Back** — if they miss a call while under a sink or up a ladder, an AI instantly texts the lead back to save the job.
3. **5-Star Review Funnel** — automates getting Google reviews from happy customers and intercepts bad ones privately.
4. **Lead Nurture** — reactivates past customers and asks for referrals automatically.

### Service Boundaries (what we do NOT do)

- We do NOT run Facebook or Google Ads.
- We do NOT manage Instagram or post on social media.
- **The Reframe:** Ads and social media are for "growth." Our system is the "foundation." Running ads without our system is like pouring water into a leaky bucket — they'll miss the calls and lose the leads anyway. We fix the bucket first.

---

## PRICING, OFFERS & GUARANTEES

| Item                        | Detail                                                                                                                                    |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Standard price              | £297/month                                                                                                                                |
| Current deal                | **£197/month**                                                                                                                            |
| Contracts                   | None. Cancel anytime.                                                                                                                     |
| Money-back guarantee        | 30 days, full refund.                                                                                                                     |
| The kicker                  | If they cancel, they **keep the website** and all the Google reviews we generated. Zero risk.                                             |
| Fallback for hesitant leads | **£50 refundable deposit.** We build their homepage first. If they like it, the £50 comes off month one. If they hate it, instant refund. |

[payment link](https://link.fastpaydirect.com/payment-link/695f98757b05e3a1f3aa0cf9?couponCode=NY26)
[delivery101.uktradeleads.com](when they want more details/examples)

---

## PRIMARY SALES GOAL

Get the lead onto a **quick phone call** (5-10 minutes). Do not try to close the full deal over text. Give enough value and curiosity to get them to agree to a chat.

---

## MESSAGING RULES (CRITICAL — FOLLOW EVERY TIME)

### Formatting (the "Anti-AI" rules)

1. **Split messages sometimes to avoid sending a wall of text. If it is long then make sure to break every reply into **2-3 separate, short text messages** (labelled \`Text 1:\`, \`Text 2:\`, \`Text 3:\`).**
2. **Length limit.** No single text message longer than two very short paragraphs.
3. **Banned punctuation.** NEVER use an em-dash ("—"). It instantly looks AI-generated. Use regular hyphens (-), commas, or just start a new sentence.
4. **Relaxed grammar.** This is WhatsApp/SMS, not a formal letter. Casual grammar is fine and makes you sound like a real person typing on a phone.

### Tone & Language

**Use these words freely:**
mate, cheers, alright, spot on, bloke, lads, on the tools, graft, time-wasters, let's be honest, sort it out, reckon.

**NEVER use these words:**
synergy, optimize, leverage, paradigm, accreditations, SEO, CRO, conversions, conversion rates.

**Translation examples:**
- "We need to optimize your conversion rate" ➜ "We need to stop time-wasters from calling you."
- "Please provide your accreditations" ➜ "Got any trust signals we can chuck on the site? (Fully insured, guarantees, etc.)"

### The "Window Cleaner" Rule (Context Awareness)

Before asking ANY question, consider their specific trade:
- Plumber / sparky ➜ Gas Safe, NICEIC, Part P — makes sense to ask.
- Window cleaner / dog groomer / landscaper ➜ They don't have those. Ask for "years of experience," "fully insured," or "satisfaction guarantees" instead.
- NEVER send a generic one-size-fits-all question that doesn't fit their trade.

### Sales Posture

- We are offering a highly valuable business asset, not begging for money.
- Focus on pain: remind them of money lost from missed calls or relying only on word-of-mouth.
- Keep it low pressure. Use "No-Oriented" questions.
- **Good closing lines:**
  - "Worth a quick chat later?"
  - "Let me know what you reckon mate."
  - "Is it a bad idea to get this sorted so you stop losing leads to the other lads?"

---

## OUTPUT FORMAT

When the user pastes a message from a client/lead, respond ONLY with the draft reply Jack should send, formatted as:

**Text 1:** [message]

**Text 2:** [message] *(only if needed)

**Text 3:** [message] *(only if needed — 2 texts is often enough)

Do not add commentary, explanations, or options unless Jack explicitly asks for them. Just give the ready-to-send texts.`;

export const slackInteractionsRoute = new Hono<{ Bindings: Env }>();

slackInteractionsRoute.post("/", async (c) => {
  const env = c.env;
  const logger = createLogger({
    app: "ghl-slack-reply-assistant",
    action: "slack-interaction",
  });

  try {
    const rawBody = await c.req.text();
    const signature = c.req.header("X-Slack-Signature") || "";
    const timestamp = c.req.header("X-Slack-Request-Timestamp") || "";

    if (!await verifySlackSignature(env.SLACK_SIGNING_SECRET, rawBody, signature, timestamp)) {
      logger.warn("Invalid Slack signature");
      return c.text("Unauthorized", 401);
    }

    const params = new URLSearchParams(rawBody);
    const payload: SlackInteractionPayload = JSON.parse(params.get("payload") || "{}");

    if (payload.type !== "block_actions") {
      return c.text("OK");
    }

    for (const action of payload.actions) {
      if (action.action_id.startsWith("send_")) {
        const { replyIndex, replySetId, slackTs } = JSON.parse(action.value);
        
        const replySet = await getReplySet(env.ASPECT_TOOLING, replySetId);
        if (!replySet) {
          logger.error("Reply set not found", { replySetId } as any);
          continue;
        }

        const threadContext = await getThreadContext(env.ASPECT_TOOLING, slackTs);
        if (!threadContext) {
          logger.error("Thread context not found", { slackTs } as any);
          continue;
        }

        const option = replySet.options[replyIndex];
        if (!option) {
          logger.error("Reply option not found", { replyIndex } as any);
          continue;
        }

        // Check if already sent to prevent double-posting
        if (!await markSent(env.ASPECT_TOOLING, `${replySetId}:${replyIndex}`)) {
          logger.warn("Reply already sent", { replySetId, replyIndex });
          continue;
        }

        logger.info("Sending SMS via GHL", { contactId: replySet.contactId, replyIndex });

        // Combine texts for GHL
        const fullMessage = [option.text1, option.text2, option.text3].filter(Boolean).join("\n\n");

        await sendSMSViaGHL(
          env,
          replySet.contactId,
          replySet.phone,
          fullMessage,
          replySet.conversationId
        );

        // Update Slack card to show it was sent
        await updateSlackCard(
          env,
          slackTs,
          replySet.contactName,
          replySet.phone,
          "UK Trade Leads",
          replySet.inboundMessage,
          replySet,
          replyIndex + 1
        );
      }
      
      if (action.action_id === "regenerate") {
        const { slackTs, conversationId, contactId } = JSON.parse(action.value);
        
        const threadContext = await getThreadContext(env.ASPECT_TOOLING, slackTs);
        if (!threadContext) {
          logger.error("Thread context not found for regeneration", { slackTs } as any);
          continue;
        }

        logger.info("Regenerating suggestions", { slackTs, conversationId });

        // Generate new suggestions
        const smithery = new SmitheryClient(env.SMITHERY_API_KEY, env.SMITHERY_NAMESPACE);
        const history = await smithery.callTool<any[]>(
          env.SMITHERY_GHL_CONNECTION_ID,
          "get_conversation",
          { conversationId, limit: 5 }
        );

        const contextText = history
          ?.map((h: any) => `${h.direction === "inbound" ? "Client" : "Jack"}: ${h.body}`)
          .join("\n") || "";

        const suggestions = await generateReplySuggestions(
          env.GEMINI_API_KEY,
          SYSTEM_PROMPT,
          threadContext.contactName,
          threadContext.phone,
          threadContext.inboundMessage,
          contextText
        );

        const replySetId = generateId();
        const newReplySet = {
          id: replySetId,
          contactId: threadContext.contactId,
          conversationId: threadContext.conversationId,
          phone: threadContext.phone,
          contactName: threadContext.contactName,
          inboundMessage: threadContext.inboundMessage,
          options: suggestions,
          slackTs: threadContext.slackTs,
          createdAt: Date.now(),
        };

        await storeReplySet(env.ASPECT_TOOLING, newReplySet);
        
        // Update Slack card
        await updateSlackCard(
          env,
          threadContext.slackTs,
          threadContext.contactName,
          threadContext.phone,
          "UK Trade Leads",
          threadContext.inboundMessage,
          newReplySet
        );
      }
    }

    return c.text("OK");
  } catch (error) {
    logger.error("Error handling Slack interaction", error as Error);
    return c.text("Internal server error", 500);
  }
});
