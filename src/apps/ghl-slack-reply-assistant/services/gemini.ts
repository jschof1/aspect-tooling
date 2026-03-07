import { GoogleGenAI } from "@google/genai";
import { ReplySuggestion } from "../types";

const GEMINI_MODEL = "gemini-2.0-flash"; // Using gemini-2.0-flash for better performance

export async function generateReplySuggestions(
  apiKey: string,
  systemPrompt: string,
  contactName: string,
  contactPhone: string,
  inboundMessage: string,
  conversationContext?: string,
): Promise<ReplySuggestion[]> {
  const ai = new GoogleGenAI({ apiKey });
  
  const fullPrompt = buildUserPrompt(
    contactName,
    contactPhone,
    inboundMessage,
    conversationContext,
  );

  const result = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: [{ role: "user", parts: [{ text: fullPrompt }] }],
    config: {
      systemInstruction: systemPrompt,
      temperature: 0.7,
      maxOutputTokens: 2048,
    },
  });

  const text = result.text || "";

  return parseReplyOptions(text);
}

function buildUserPrompt(
  contactName: string,
  contactPhone: string,
  inboundMessage: string,
  conversationContext?: string,
): string {
  let prompt = `
---
INBOUND MESSAGE:
From: ${contactName}
Phone: ${contactPhone}
Message: ${inboundMessage}
`;

  if (conversationContext) {
    prompt += `
RECENT CONVERSATION:
${conversationContext}
`;
  }

  prompt += `
---

Generate exactly 3 SMS reply options that Jack could send. Each option should be:
- Conversational and friendly
- Following the messaging rules from the system prompt
- Split into Text 1/Text 2/Text 3 only if needed for length (max 2-3 short paragraphs total)

Output format (use exactly this format):
Option 1:
Text 1: [first part if splitting]
Text 2: [second part if needed]

Option 2:
Text 1: [reply text]

Option 3:
Text 1: [reply text]
Text 2: [second part if needed]

---

### IMPORTANT RULES FOR REPLIES:
1. **Never use em-dashes (—)**. Use regular hyphens (-) or commas.
2. **Casually professional tone**. Sound like a knowledgeable peer, not a corporate rep.
3. **Primary Goal**: Get them onto a quick 5-10 minute phone call.
4. **The Reframe**: We fix the "leaky bucket" (foundation) before they waste money on ads/social media.
5. **Window Cleaner Rule**: Only ask for relevant trust signals (e.g., don't ask a window cleaner for Gas Safe).
`;

  return prompt;
}

function parseReplyOptions(text: string): ReplySuggestion[] {
  const options: ReplySuggestion[] = [];
  const optionRegex = /Option \d+:\s*\n([\s\S]*?)(?=Option \d+:|$)/g;

  let match;
  while ((match = optionRegex.exec(text)) !== null && options.length < 3) {
    const optionText = match[1].trim();
    const suggestion = parseOptionText(optionText);
    options.push(suggestion);
  }

  // If we couldn't parse properly, create fallback options
  while (options.length < 3) {
    options.push({
      text1: "Thanks for your message! I'll get back to you shortly.",
    });
  }

  return options;
}

function parseOptionText(text: string): ReplySuggestion {
  const lines = text.split("\n").filter((l) => l.trim());
  const suggestion: ReplySuggestion = { text1: "" };

  let currentText = "";

  for (const line of lines) {
    const textMatch = line.match(/Text (\d+):\s*(.+)/i);
    if (textMatch) {
      const num = parseInt(textMatch[1]);
      const content = textMatch[2].trim();

      if (num === 1) {
        suggestion.text1 = content;
        currentText = "text1";
      } else if (num === 2) {
        suggestion.text2 = content;
        currentText = "text2";
      } else if (num === 3) {
        suggestion.text3 = content;
        currentText = "text3";
      }
    } else if (currentText === "text2") {
      suggestion.text2 = (suggestion.text2 || "") + " " + line;
    } else if (currentText === "text3") {
      suggestion.text3 = (suggestion.text3 || "") + " " + line;
    } else if (currentText === "text1") {
      suggestion.text1 = suggestion.text1 + " " + line;
    } else {
      // Fallback for lines before any "Text X:" marker
      suggestion.text1 = (suggestion.text1 + " " + line).trim();
      currentText = "text1";
    }
  }

  suggestion.text1 = suggestion.text1.trim();
  if (suggestion.text2) suggestion.text2 = suggestion.text2.trim();
  if (suggestion.text3) suggestion.text3 = suggestion.text3.trim();

  return suggestion;
}
