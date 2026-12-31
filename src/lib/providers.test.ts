import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { generateMeetingSummary } from "@/lib/llm";

type Captured = {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  body: Record<string, unknown>;
};

async function withServer(
  handler: (req: IncomingMessage, res: ServerResponse, rawBody: string) => void,
  run: (baseUrl: string, captured: Captured[]) => Promise<void>,
) {
  const captured: Captured[] = [];
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      let body: Record<string, unknown> = {};
      try {
        body = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        // ignore
      }
      captured.push({ method: req.method, url: req.url, headers: req.headers, body });
      handler(req, res, raw);
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No server address");

  try {
    await run(`http://127.0.0.1:${address.port}`, captured);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

function jsonHandler(status: number, payload: unknown) {
  return (_req: IncomingMessage, res: ServerResponse) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(payload));
  };
}

describe("провайдеры LLM", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("DeepSeek: отправляет правильный запрос и разбирает ответ", async () => {
    await withServer(
      jsonHandler(200, {
        choices: [
          {
            message: {
              content: JSON.stringify({
                summary: "Команда согласовала релиз.",
                tasks: [{ title: "собрать сборку", assignee: "Иван", deadline: null }],
              }),
            },
          },
        ],
      }),
      async (baseUrl, captured) => {
        vi.stubEnv("LLM_PROVIDER", "deepseek");
        vi.stubEnv("DEEPSEEK_API_KEY", "test-deepseek-key");
        vi.stubEnv("DEEPSEEK_BASE_URL", baseUrl);

        const result = await generateMeetingSummary("Иван собрал сборку к релизу.");

        expect(captured).toHaveLength(1);
        expect(captured[0].url).toBe("/chat/completions");
        expect(captured[0].headers.authorization).toBe("Bearer test-deepseek-key");
        expect(captured[0].body.model).toBe("deepseek-chat");
        expect(captured[0].body.temperature).toBe(0.2);
        expect(captured[0].body.response_format).toEqual({ type: "json_object" });

        const messages = captured[0].body.messages as Array<{ role: string; content: string }>;
        expect(messages[0].role).toBe("system");
        expect(messages[0].content).toContain("summary");
        expect(messages[1].role).toBe("user");
        expect(messages[1].content).toContain("Иван собрал сборку к релизу.");

        expect(result.summary).toBe("Команда согласовала релиз.");
        expect(result.tasks).toEqual([
          { title: "собрать сборку", assignee: "Иван", deadline: null },
        ]);
        expect(result.meta).toMatchObject({ provider: "deepseek", model: "deepseek-chat" });
        expect(result.meta.durationMs).toBeGreaterThanOrEqual(0);
      },
    );
  });

  it("Anthropic: использует /v1/messages и свои заголовки", async () => {
    await withServer(
      jsonHandler(200, {
        content: [
          {
            type: "text",
            text: JSON.stringify({ summary: "Обсудили план.", tasks: [] }),
          },
        ],
      }),
      async (baseUrl, captured) => {
        vi.stubEnv("LLM_PROVIDER", "anthropic");
        vi.stubEnv("ANTHROPIC_API_KEY", "test-anthropic-key");
        vi.stubEnv("ANTHROPIC_BASE_URL", baseUrl);

        const result = await generateMeetingSummary("Обсудили план на квартал.");

        expect(captured).toHaveLength(1);
        expect(captured[0].url).toBe("/v1/messages");
        expect(captured[0].headers["x-api-key"]).toBe("test-anthropic-key");
        expect(captured[0].headers["anthropic-version"]).toBe("2023-06-01");
        expect(typeof captured[0].body.system).toBe("string");
        expect(captured[0].body.max_tokens).toBe(1400);

        expect(result.summary).toBe("Обсудили план.");
        expect(result.tasks).toEqual([]);
        expect(result.meta.provider).toBe("anthropic");
      },
    );
  });

  it("OpenCode Go: передаёт ключ, User-Agent, x-opencode-session и модель DeepSeek V4.1 Flash", async () => {
    await withServer(
      jsonHandler(200, {
        choices: [
          {
            message: {
              content: JSON.stringify({
                summary: "Команда договорилась о релизе.",
                tasks: [{ title: "подготовить макет", assignee: "Аня", deadline: null }],
              }),
            },
          },
        ],
      }),
      async (baseUrl, captured) => {
        vi.stubEnv("LLM_PROVIDER", "opencode-go");
        vi.stubEnv("OPENCODE_GO_API_KEY", "oc_sk_test_key");
        vi.stubEnv("OPENCODE_GO_BASE_URL", `${baseUrl}/openai/v1`);

        const result = await generateMeetingSummary("Аня подготовит макет к релизу.");

        expect(captured).toHaveLength(1);
        expect(captured[0].url).toBe("/openai/v1/chat/completions");
        expect(captured[0].headers.authorization).toBe("Bearer oc_sk_test_key");
        expect(captured[0].headers["user-agent"]).toBe("konspekt/1.0");
        expect(String(captured[0].headers["x-opencode-session"])).toMatch(/^ses_[a-f0-9]{32}$/);
        expect(captured[0].body.model).toBe("deepseek-v4.1-flash");
        expect(captured[0].body.max_tokens).toBe(3000);
        expect(captured[0].body.response_format).toEqual({ type: "json_object" });

        expect(result.summary).toBe("Команда договорилась о релизе.");
        expect(result.tasks).toEqual([
          { title: "подготовить макет", assignee: "Аня", deadline: null },
        ]);
        expect(result.meta).toMatchObject({
          provider: "opencode-go",
          model: "deepseek-v4.1-flash",
        });
      },
    );
  });

  it("OpenCode Go: выбирается автоматически, если задан только его ключ", async () => {
    await withServer(
      jsonHandler(200, {
        choices: [
          {
            message: {
              content: JSON.stringify({ summary: "Готово.", tasks: [] }),
            },
          },
        ],
      }),
      async (baseUrl, captured) => {
        vi.stubEnv("LLM_PROVIDER", "");
        vi.stubEnv("OPENCODE_API_KEY", "oc_sk_auto_key");
        vi.stubEnv("OPENCODE_GO_BASE_URL", `${baseUrl}/openai/v1`);
        vi.stubEnv("DEEPSEEK_API_KEY", "");
        vi.stubEnv("OPENAI_API_KEY", "");
        vi.stubEnv("ANTHROPIC_API_KEY", "");

        const result = await generateMeetingSummary("Короткая встреча.");

        expect(captured).toHaveLength(1);
        expect(captured[0].headers.authorization).toBe("Bearer oc_sk_auto_key");
        expect(result.meta.provider).toBe("opencode-go");
      },
    );
  });

  it("обрабатывает 429 от провайдера понятной ошибкой", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await withServer(
      jsonHandler(429, { error: { message: "rate limit" } }),
      async (baseUrl) => {
        vi.stubEnv("LLM_PROVIDER", "deepseek");
        vi.stubEnv("DEEPSEEK_API_KEY", "test-deepseek-key");
        vi.stubEnv("DEEPSEEK_BASE_URL", baseUrl);

        await expect(generateMeetingSummary("Текст встречи")).rejects.toMatchObject({
          code: "LLM_RATE_LIMIT",
          status: 503,
          userMessage: expect.stringContaining("перегружен"),
        });
      },
    );
  });

  it("обрабатывает 401 от провайдера понятной ошибкой", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await withServer(
      jsonHandler(401, { error: { message: "invalid api key" } }),
      async (baseUrl) => {
        vi.stubEnv("LLM_PROVIDER", "openai");
        vi.stubEnv("OPENAI_API_KEY", "test-openai-key");
        vi.stubEnv("OPENAI_BASE_URL", baseUrl);

        await expect(generateMeetingSummary("Текст встречи")).rejects.toMatchObject({
          code: "LLM_AUTH",
          status: 502,
          userMessage: expect.stringContaining("API-ключ"),
        });
      },
    );
  });
});
