const protocolVersions = ["2025-11-25", "2025-06-18", "2025-03-26"];
const maxResponseBytes = 1_048_576;

export class NseRequestError extends Error {
  readonly retryable: boolean;

  constructor(message: string, retryable = false) {
    super(message);
    this.retryable = retryable;
  }
}

export function object(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

async function readResponse(response: Response): Promise<unknown> {
  const mediaType = response.headers.get("Content-Type")?.split(";")[0].trim();
  if (!response.body || (mediaType !== "application/json" && mediaType !== "text/event-stream")) {
    throw new NseRequestError("unexpected response media type");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let body = "";
  let bytes = 0;
  let eventData: string[] = [];

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > maxResponseBytes) throw new NseRequestError("response too large");
      body += decoder.decode(value, { stream: true });
      if (mediaType === "application/json") continue;

      let newline = body.indexOf("\n");
      while (newline !== -1) {
        const line = body.slice(0, newline).replace(/\r$/, "");
        body = body.slice(newline + 1);
        if (line.startsWith("data:")) eventData.push(line.slice(5).replace(/^ /, ""));
        if (line === "" && eventData.length) {
          const message: unknown = JSON.parse(eventData.join("\n"));
          const envelope = object(message);
          if (envelope?.jsonrpc === "2.0" && typeof envelope.method === "string" &&
              !("id" in envelope)) {
            eventData = [];
          } else {
            return message;
          }
        }
        newline = body.indexOf("\n");
      }
    }
    if (mediaType === "application/json") return JSON.parse(body + decoder.decode());
    throw new NseRequestError("SSE stream ended before a response");
  } finally {
    void reader.cancel().catch(() => {});
  }
}

async function http(
  fetcher: typeof fetch,
  endpoint: string,
  headers: Headers,
  signal: AbortSignal,
  message: object,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetcher(endpoint, {
      method: "POST", redirect: "error", headers: new Headers(headers),
      body: JSON.stringify({ jsonrpc: "2.0", ...message }), signal,
    });
  } catch {
    throw new NseRequestError(signal.aborted ? "timed out" : "network request failed", true);
  }
  if (!response.ok) {
    void response.body?.cancel().catch(() => {});
    throw new NseRequestError(
      `HTTP ${response.status}`,
      response.status === 408 || response.status >= 500,
    );
  }
  return response;
}

interface NseSession {
  listTools(): Promise<number>;
  callTool(name: string, args: Record<string, unknown>): Promise<unknown>;
}

export async function useNseSession<T>(
  url: string,
  timeoutMs: number,
  use: (session: NseSession) => Promise<T>,
  fetcher: typeof fetch = fetch,
): Promise<T> {
  const endpoint = new URL(url);
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password) {
    throw new NseRequestError("invalid HTTPS endpoint");
  }
  const signal = AbortSignal.timeout(timeoutMs);
  const headers = new Headers({ Accept: "application/json, text/event-stream", "Content-Type": "application/json" });
  let nextId = 0;
  let catalog: Set<string> | undefined;

  async function request(method: string, params?: Record<string, unknown>) {
    try {
      const id = ++nextId;
      const response = await http(fetcher, endpoint.href, headers, signal, { id, method, params });
      const message = object(await readResponse(response));
      if (message?.jsonrpc !== "2.0" || message.id !== id || ("result" in message) === ("error" in message)) {
        throw new NseRequestError("invalid JSON-RPC response");
      }
      if ("error" in message) {
        const error = object(message.error);
        const code = typeof error?.code === "number" ? ` (${error.code})` : "";
        throw new NseRequestError(`JSON-RPC error${code}`);
      }
      return { result: message.result, headers: response.headers };
    } catch (error) {
      const detail = signal.aborted ? "timed out"
        : error instanceof NseRequestError ? error.message
        : "malformed response";
      throw new NseRequestError(
        `${method}: ${detail}`,
        signal.aborted || (error instanceof NseRequestError && error.retryable),
      );
    }
  }

  const initialized = await request("initialize", {
    protocolVersion: protocolVersions[0],
    capabilities: {},
    clientInfo: { name: "nse-research-workspace", version: "0.1.0" },
  });
  const info = object(initialized.result);
  const serverInfo = object(info?.serverInfo);
  if (typeof info?.protocolVersion !== "string" || !protocolVersions.includes(info.protocolVersion) ||
      !object(info.capabilities) || typeof serverInfo?.name !== "string" || typeof serverInfo.version !== "string") {
    throw new NseRequestError("initialize: invalid or unsupported negotiation");
  }
  headers.set("MCP-Protocol-Version", info.protocolVersion);
  const sessionId = initialized.headers.get("Mcp-Session-Id");
  if (sessionId) headers.set("Mcp-Session-Id", sessionId);

  try {
    const response = await http(fetcher, endpoint.href, headers, signal, {
      method: "notifications/initialized",
    });
    void response.body?.cancel().catch(() => {});
    if (response.status !== 202) throw new NseRequestError("expected HTTP 202");
  } catch (error) {
    if (!(error instanceof NseRequestError)) throw error;
    throw new NseRequestError(`notifications/initialized: ${error.message}`, error.retryable);
  }

  return use({
    async listTools() {
      const { result } = await request("tools/list");
      const tools = object(result)?.tools;
      if (!Array.isArray(tools) || !tools.length ||
          tools.some((tool) => typeof object(tool)?.name !== "string" || !object(tool)?.name)) {
        throw new NseRequestError("tools/list: missing or invalid tool catalog");
      }
      catalog = new Set(tools.map((tool) => object(tool)!.name as string));
      if (catalog.size !== tools.length) throw new NseRequestError("tools/list: duplicate tool name");
      return tools.length;
    },
    async callTool(name, args) {
      if (!catalog) await this.listTools();
      if (!catalog?.has(name)) throw new NseRequestError("tools/call: tool absent from catalog");
      const { result } = await request("tools/call", { name, arguments: args });
      const payload = object(result);
      if (!payload || payload.isError === true) throw new NseRequestError("tools/call: tool failed");
      if ("structuredContent" in payload) return payload.structuredContent;

      const block = Array.isArray(payload.content) && payload.content.length === 1
        ? object(payload.content[0])
        : undefined;
      if (block?.type === "text" && typeof block.text === "string") {
        try {
          return JSON.parse(block.text) as unknown;
        } catch {
          throw new NseRequestError("tools/call: malformed text payload");
        }
      }
      throw new NseRequestError("tools/call: missing structured payload");
    },
  });
}

export async function connectNse(
  url: string,
  timeoutMs: number,
  fetcher: typeof fetch = fetch,
): Promise<{ ok: boolean; toolCount: number; error?: string }> {
  try {
    const toolCount = await useNseSession(url, timeoutMs, (session) => session.listTools(), fetcher);
    return { ok: true, toolCount };
  } catch (error) {
    const diagnostic = error instanceof NseRequestError ? error.message : "invalid endpoint or timeout";
    return { ok: false, toolCount: 0, error: diagnostic };
  }
}
