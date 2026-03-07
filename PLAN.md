# GHL SMS Slack Reply Assistant PRD

## Goal

Build a Cloudflare Worker in `aspect-tooling` that:

- checks GoHighLevel for new inbound SMS messages
- posts each new message into Slack channel `#uktl-ghl-chat`
- uses Gemini `gemini-3-flash-preview` to generate 2-3 suggested replies
- lets Jack click a Slack button to send the selected reply back through GoHighLevel
- remembers processed messages so nothing is reposted or double-sent

This version must use Smithery MCP for both GoHighLevel and Slack.

## Product Summary

This is an internal ops assistant for UK Trade Leads. The Worker acts like a message triage bot:

1. watch GHL for fresh inbound SMS
2. summarize the context into Slack
3. draft reply suggestions in the UK Trade Leads tone
4. let Jack approve a reply with one click
5. send the chosen reply via GHL

The Worker is the orchestration layer. Smithery Connect is the integration layer for both GHL and Slack. Slack still sends interactive button payloads directly to the Worker, but all Slack read/write actions and all GHL read/write actions go through Smithery MCP connections.

## Requirements

### In Scope

- SMS only for v1
- one Slack channel: `#uktl-ghl-chat`
- automatic polling for new GHL messages
- manual force-check endpoint/command
- Gemini-generated reply suggestions
- Slack buttons for send and regenerate
- persistent dedupe and idempotency
- Worker deployment on Cloudflare

### Out of Scope

- email handling
- WhatsApp handling
- auto-send without human approval
- multi-channel routing
- CRM updates beyond message read/send

## Core User Flow

```text
Customer sends SMS in GHL
  -> Cloudflare cron or manual force-check triggers Worker
  -> Worker calls Smithery GHL MCP: get_recent_messages / get_conversation
  -> Worker filters new inbound SMS and dedupes them
  -> Worker calls Gemini to generate 2-3 reply options
  -> Worker calls Smithery Slack MCP: send_message into #uktl-ghl-chat
  -> Slack card shows original message + reply buttons
  -> Jack clicks a button in Slack
  -> Slack sends interaction payload to Worker
  -> Worker loads stored reply option
  -> Worker calls Smithery GHL MCP: send_sms
  -> Worker calls Smithery Slack MCP: update message to mark as sent
```

## Architecture

### Runtime

- Cloudflare Worker for HTTP endpoints and cron triggers
- Cloudflare KV for dedupe, action state, and Slack/GHL linkage
- optional D1 later if audit/reporting becomes important

### External Services

- Smithery Connect API for MCP execution
- Smithery connection `gohighlevel-mcp` for GHL tools
- Smithery connection `slack` for Slack tools
- Gemini API for reply generation
- Slack App interactivity endpoint pointed at the Worker

### Why Smithery MCP

- user explicitly wants Smithery MCP for both integrations
- Smithery keeps connection/auth state outside the Worker
- Worker can call tools over Smithery's REST/MCP endpoint instead of shipping local CLI logic
- same integration pattern works for both GHL and Slack

## Smithery Integration Design

The Worker should use Smithery Connect over HTTPS, not `npx` or local CLI commands.

### Preferred Pattern

Use the Smithery Connect MCP endpoint directly:

`POST https://api.smithery.ai/connect/{namespace}/{connectionId}/mcp`

With JSON-RPC calls such as:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "get_recent_messages",
    "arguments": {
      "limit": 10,
      "status": "unread"
    }
  }
}
```

### Worker Service Wrapper

Create a shared Smithery client wrapper that:

- signs each request with `Authorization: Bearer $SMITHERY_API_KEY`
- targets the correct namespace and connection id
- exposes `listTools()` and `callTool()` helpers
- normalizes Smithery tool responses into plain objects
- retries transient failures

### Connection IDs

- GHL connection: `gohighlevel-mcp`
- Slack connection: `slack`

### Namespace

Use one dedicated namespace for this Worker environment, for example:

- `aspect-tooling-prod`
- `aspect-tooling-dev`

If current connections live in a different namespace, recreate or move them before production cutover.

## GHL Tool Usage

### Read Path

Use Smithery GHL MCP tools:

- `get_recent_messages` to poll for unread/recent items
- `get_conversation` to load thread history for prompt context

### Write Path

Use Smithery GHL MCP tool:

- `send_sms` to send the selected approved reply

### Filtering Rules

Only process messages that are:

- inbound
- SMS
- not previously processed
- not already answered by this automation event

If `get_recent_messages` returns mixed channels, the Worker should skip non-SMS records.

## Slack Tool Usage

### Read/Write via Smithery Slack MCP

Use Smithery Slack MCP tools for:

- `send_message` to post the review card
- `updates_a_slack_message` to mark cards as sent or regenerated
- optional read/list helpers for diagnostics only

### Interaction Handling

Slack button clicks do not come through Smithery MCP. They arrive from Slack directly to the Worker's interactivity endpoint. After the Worker receives a click, it should use Smithery Slack MCP to update the original message.

That split is acceptable because the user's requirement is about Slack integration/tooling, and the actual channel operations still use Smithery MCP.

## Slack Message Design

Each inbound SMS becomes one Slack card in `#uktl-ghl-chat`.

### Card Content

- contact name
- phone number
- latest inbound SMS
- recent conversation summary if available
- 2-3 suggested replies
- actions:
  - `Send Reply 1`
  - `Send Reply 2`
  - `Send Reply 3`
  - `Regenerate`
  - optional `Force Refresh Thread`

### After Send

Update the same Slack message to show:

- which reply was sent
- sent timestamp
- conversation id
- locked buttons or replacement status text

## AI Prompting

### Prompt Source

Use `/Users/jack/Documents/GitHub/Life/1 Projects/UK Trade Leads/Trade Leads Chat.md` as the base system prompt.

### Model

- `gemini-3-flash-preview`

### Runtime Prompt Inputs

- full system prompt contents
- lead/contact name
- phone number
- latest inbound SMS
- last few messages from the same conversation when available
- explicit output instruction: return 2-3 reply options in ready-to-send SMS format

### Output Contract

Gemini should return structured JSON if possible:

```json
{
  "replies": [
    { "title": "Option 1", "texts": ["Text 1 body", "Text 2 body"] },
    { "title": "Option 2", "texts": ["Text 1 body"] },
    { "title": "Option 3", "texts": ["Text 1 body", "Text 2 body"] }
  ]
}
```

If the model returns plain text instead, parse and normalize before posting to Slack.

## State and Persistence

Use Cloudflare KV for v1.

### Keys

- `processed:{messageId}` -> marker that inbound SMS has already been posted
- `conversation:{conversationId}:latest` -> last seen message metadata
- `replyset:{replySetId}` -> generated reply options and source context
- `slackmsg:{channel}:{ts}` -> mapping to conversation/contact/message ids
- `action:{actionId}` -> idempotency record for button clicks

### Data Stored Per Reply Set

- GHL conversation id
- GHL contact id if available
- GHL message id
- contact name and phone
- raw inbound message
- selected context/history
- generated suggestions
- Slack channel and ts
- status: `pending | sent | regenerated | failed`

## Endpoints

### `GET /health`

Simple health check.

### `POST /tasks/force-check`

Manual endpoint to trigger an immediate GHL poll.

- protect with bearer token or shared secret
- useful for testing or when Jack wants to force a refresh

### `POST /slack/interactions`

Receives Slack button payloads.

Actions:

- verify Slack signature
- parse action and payload
- fetch stored reply set
- if `send_reply_n`: call Smithery GHL MCP `send_sms`
- if `regenerate`: rerun Gemini and update Slack card through Smithery Slack MCP
- persist result and update state

### `scheduled()` cron handler

Runs every 1-2 minutes.

Actions:

- call Smithery GHL MCP `get_recent_messages`
- filter new inbound SMS
- fetch thread context via `get_conversation`
- generate suggestions with Gemini
- post cards through Smithery Slack MCP
- store reply set and dedupe markers

## Security

### Secrets

Store as Worker secrets:

- `SMITHERY_API_KEY`
- `SMITHERY_NAMESPACE`
- `SMITHERY_GHL_CONNECTION_ID`
- `SMITHERY_SLACK_CONNECTION_ID`
- `GEMINI_API_KEY`
- `SLACK_SIGNING_SECRET`
- `FORCE_CHECK_TOKEN`
- `TARGET_SLACK_CHANNEL_ID`

### Key Notes

- the Gemini key pasted in chat should be rotated before production use
- never hardcode API keys in repo files
- Slack interactions must be signature-verified
- button actions must be idempotent

## Repo Plan

```text
aspect-tooling/
  docs/
    ghl-slack-reply-assistant-prd.md
  src/
    index.ts
    lib/
      env.ts
      smithery.ts
      gemini.ts
      storage.ts
      slack-blocks.ts
      logger.ts
    apps/
      ghl-slack-reply-assistant/
        poller.ts
        prompt.ts
        parser.ts
        actions.ts
        routes/
          health.ts
          force-check.ts
          slack-interactions.ts
```

## Implementation Phases

### Phase 1 - Foundation

- create Smithery client wrapper
- create KV helpers
- create health route
- create config/env parsing

### Phase 2 - Inbound Polling

- implement cron poll
- call `get_recent_messages`
- dedupe new SMS
- fetch conversation context

### Phase 3 - AI Suggestions

- load base prompt
- assemble runtime prompt
- call Gemini
- normalize into 2-3 reply options

### Phase 4 - Slack Posting

- build Block Kit message payloads
- send cards via Smithery Slack MCP
- store Slack message mapping

### Phase 5 - Action Handling

- verify Slack signatures
- handle reply buttons
- send approved SMS via Smithery GHL MCP `send_sms`
- update Slack card status via Smithery Slack MCP

### Phase 6 - Hardening

- retries and error messages
- force-check route
- regenerate action
- observability and logging

## Acceptance Criteria

- new inbound SMS in GHL appears in `#uktl-ghl-chat` within 2 minutes
- each Slack card contains the original message and 2-3 reply suggestions
- clicking a reply button sends exactly one SMS via GHL
- sent cards update visibly in Slack
- duplicate polling does not create duplicate Slack cards
- repeat button clicks do not double-send messages
- manual force-check works for testing

## Testing Plan

### Unit-Level

- parse Smithery responses correctly
- dedupe logic works
- Gemini output normalization handles malformed output
- Slack signature verification passes/fails correctly

### Integration-Level

- Worker can call Smithery GHL MCP with `get_recent_messages`
- Worker can call Smithery GHL MCP with `send_sms`
- Worker can post and update Slack messages through Smithery Slack MCP
- Slack interaction payloads resolve to stored reply sets

### End-to-End

1. send test SMS to GHL contact
2. wait for cron or call force-check
3. verify Slack card appears in `#uktl-ghl-chat`
4. click one reply option
5. confirm outbound SMS arrives in GHL/contact thread
6. confirm Slack card updates to sent state

## Risks and Mitigations

- `Smithery response shape differs by tool` -> isolate all parsing in one wrapper
- `Slack button payload missing context` -> store full reply set before posting card
- `Gemini output drifts from required format` -> request JSON and validate before posting
- `Poll window misses messages` -> overlap polling window and dedupe by message id
- `Smithery namespace mismatch in prod` -> validate both connection ids during startup

## Open Decisions

- whether to keep prompt text in repo or load from the external markdown file at build/deploy time
- whether to use KV only or add D1 for searchable audit history later
- whether manual force-check should be a signed HTTP endpoint only or also a Slack slash command

## Immediate Next Steps

1. keep this PRD as the source of truth for the first implementation pass
2. create a dedicated Smithery namespace for the Worker if needed
3. verify the Worker can call both connection ids over Smithery Connect API
4. scaffold the Worker and KV bindings
5. implement polling, prompt generation, Slack posting, and send actions

## References

- repo: `/Users/jack/Documents/GitHub/aspect-tooling`
- prompt: `/Users/jack/Documents/GitHub/Life/1 Projects/UK Trade Leads/Trade Leads Chat.md`
- Slack channel: `#uktl-ghl-chat`
- Slack channel id: `C0AJQNDU0UF`
- Smithery docs: `https://smithery.ai/docs/use/connect.md`
