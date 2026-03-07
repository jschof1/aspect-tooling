import { getEnvVar } from "./env";

export interface SmitheryResponse<T = any> {
  jsonrpc: string;
  id: number | string;
  result?: {
    content: Array<{
      type: string;
      text: string;
    }>;
    isError?: boolean;
  };
  error?: {
    code: number;
    message: string;
    data?: any;
  };
}

export class SmitheryClient {
  private apiKey: string;
  private namespace: string;
  private baseUrl = "https://api.smithery.ai/connect";

  constructor(apiKey: string, namespace: string) {
    this.apiKey = apiKey;
    this.namespace = namespace;
  }

  async callTool<T = any>(
    connectionId: string,
    toolName: string,
    args: Record<string, any> = {}
  ): Promise<T> {
    const url = `${this.baseUrl}/${this.namespace}/${connectionId}/mcp`;
    
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: Date.now(),
        method: "tools/call",
        params: {
          name: toolName,
          arguments: args,
        },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Smithery API error (${response.status}): ${errorText}`);
    }

    const data = (await response.json()) as SmitheryResponse;

    if (data.error) {
      throw new Error(`Smithery MCP error: ${data.error.message}`);
    }

    if (!data.result || data.result.isError) {
      const errorMsg = data.result?.content?.[0]?.text || "Unknown MCP error";
      throw new Error(`Smithery Tool error: ${errorMsg}`);
    }

    const content = data.result.content[0];
    if (content.type === "text") {
      try {
        return JSON.parse(content.text);
      } catch {
        return content.text as unknown as T;
      }
    }

    throw new Error(`Unexpected Smithery content type: ${content.type}`);
  }
}

export function createSmitheryClient(env: any) {
  const apiKey = getEnvVar(env, "SMITHERY_API_KEY");
  const namespace = getEnvVar(env, "SMITHERY_NAMESPACE");
  return new SmitheryClient(apiKey, namespace);
}
