import { buildUserPrompt, SYSTEM_PROMPT } from "@/lib/prompt";
import type { MeetingSummary, SummarizeSuccess, Task } from "@/lib/types";

const DEFAULT_TIMEOUT_MS = 45_000;

export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly userMessage: string;

  constructor(status: number, code: string, userMessage: string, options?: ErrorOptions) {
    super(userMessage, options);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.userMessage = userMessage;
  }
}

type ProviderConfig =
  | {
      provider: "deepseek" | "openai" | "opencode-go";
      model: string;
      apiKey: string;
      baseUrl: string;
    }
  | {
      provider: "anthropic";
      model: string;
      apiKey: string;
      baseUrl: string;
    }
  | {
      provider: "mock";
      model: string;
    };

function readEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

function resolveProviderConfig(): ProviderConfig {
  const requested = readEnv("LLM_PROVIDER")?.toLowerCase();

  const deepseekKey = readEnv("DEEPSEEK_API_KEY");
  const openaiKey = readEnv("OPENAI_API_KEY");
  const anthropicKey = readEnv("ANTHROPIC_API_KEY");
  const opencodeGoKey = readEnv("OPENCODE_GO_API_KEY") ?? readEnv("OPENCODE_API_KEY");

  if (requested === "mock") {
    return { provider: "mock", model: "demo-mode" };
  }

  if (requested === "opencode-go") {
    if (!opencodeGoKey) {
      throw new AppError(
        503,
        "LLM_NOT_CONFIGURED",
        "Сервис ИИ не настроен. Добавьте API-ключ OpenCode Go (OPENCODE_GO_API_KEY) в переменные окружения.",
      );
    }
    return {
      provider: "opencode-go",
      model: readEnv("OPENCODE_GO_MODEL") ?? "deepseek-v4.1-flash",
      apiKey: opencodeGoKey,
      baseUrl: (
        readEnv("OPENCODE_GO_BASE_URL") ?? "https://opencode.ai/inference/go/openai/v1"
      ).replace(/\/+$/, ""),
    };
  }

  if (requested === "deepseek") {
    if (!deepseekKey) {
      throw new AppError(
        503,
        "LLM_NOT_CONFIGURED",
        "Сервис ИИ не настроен. Добавьте API-ключ DeepSeek в переменные окружения.",
      );
    }
    return {
      provider: "deepseek",
      model: readEnv("DEEPSEEK_MODEL") ?? "deepseek-chat",
      apiKey: deepseekKey,
      baseUrl: (readEnv("DEEPSEEK_BASE_URL") ?? "https://api.deepseek.com").replace(/\/+$/, ""),
    };
  }

  if (requested === "openai") {
    if (!openaiKey) {
      throw new AppError(
        503,
        "LLM_NOT_CONFIGURED",
        "Сервис ИИ не настроен. Добавьте API-ключ OpenAI в переменные окружения.",
      );
    }
    return {
      provider: "openai",
      model: readEnv("OPENAI_MODEL") ?? "gpt-4.1",
      apiKey: openaiKey,
      baseUrl: (readEnv("OPENAI_BASE_URL") ?? "https://api.openai.com/v1").replace(/\/+$/, ""),
    };
  }

  if (requested === "anthropic") {
    if (!anthropicKey) {
      throw new AppError(
        503,
        "LLM_NOT_CONFIGURED",
        "Сервис ИИ не настроен. Добавьте API-ключ Anthropic в переменные окружения.",
      );
    }
    return {
      provider: "anthropic",
      model: readEnv("ANTHROPIC_MODEL") ?? "claude-sonnet-4-20250514",
      apiKey: anthropicKey,
      baseUrl: (readEnv("ANTHROPIC_BASE_URL") ?? "https://api.anthropic.com").replace(/\/+$/, ""),
    };
  }

  if (requested) {
    throw new AppError(
      503,
      "LLM_NOT_CONFIGURED",
      "Неизвестный провайдер модели. Укажите opencode-go, deepseek, openai, anthropic или mock в LLM_PROVIDER.",
    );
  }

  if (opencodeGoKey) {
    return {
      provider: "opencode-go",
      model: readEnv("OPENCODE_GO_MODEL") ?? "deepseek-v4.1-flash",
      apiKey: opencodeGoKey,
      baseUrl: (
        readEnv("OPENCODE_GO_BASE_URL") ?? "https://opencode.ai/inference/go/openai/v1"
      ).replace(/\/+$/, ""),
    };
  }

  if (deepseekKey) {
    return {
      provider: "deepseek",
      model: readEnv("DEEPSEEK_MODEL") ?? "deepseek-chat",
      apiKey: deepseekKey,
      baseUrl: (readEnv("DEEPSEEK_BASE_URL") ?? "https://api.deepseek.com").replace(/\/+$/, ""),
    };
  }

  if (openaiKey) {
    return {
      provider: "openai",
      model: readEnv("OPENAI_MODEL") ?? "gpt-4.1",
      apiKey: openaiKey,
      baseUrl: (readEnv("OPENAI_BASE_URL") ?? "https://api.openai.com/v1").replace(/\/+$/, ""),
    };
  }

  if (anthropicKey) {
    return {
      provider: "anthropic",
      model: readEnv("ANTHROPIC_MODEL") ?? "claude-sonnet-4-20250514",
      apiKey: anthropicKey,
      baseUrl: (readEnv("ANTHROPIC_BASE_URL") ?? "https://api.anthropic.com").replace(/\/+$/, ""),
    };
  }

  throw new AppError(
    503,
    "LLM_NOT_CONFIGURED",
    "Сервис ИИ не настроен. Добавьте API-ключ OpenCode Go, DeepSeek, OpenAI или Anthropic в переменные окружения.",
  );
}

function getTimeoutMs(): number {
  const raw = Number(readEnv("LLM_TIMEOUT_MS"));
  return Number.isFinite(raw) && raw >= 5_000 && raw <= 55_000 ? raw : DEFAULT_TIMEOUT_MS;
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), getTimeoutMs());

  try {
    return await fetch(url, { ...init, signal: controller.signal, cache: "no-store" });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new AppError(
        504,
        "LLM_TIMEOUT",
        "Сервис ИИ не ответил вовремя. Попробуйте ещё раз.",
        { cause: error },
      );
    }
    throw new AppError(
      502,
      "LLM_NETWORK",
      "Не удалось связаться с сервисом ИИ. Проверьте соединение и попробуйте ещё раз.",
      { cause: error },
    );
  } finally {
    clearTimeout(timeout);
  }
}

async function ensureUpstreamOk(response: Response, provider: string): Promise<string> {
  const rawBody = await response.text();

  if (!response.ok) {
    console.error(
      `[llm:${provider}] upstream returned ${response.status}: ${rawBody.slice(0, 400)}`,
    );

    if (response.status === 401 || response.status === 403) {
      throw new AppError(
        502,
        "LLM_AUTH",
        "Сервис ИИ отклонил запрос. Проверьте API-ключ и доступ к выбранной модели.",
      );
    }

    if (response.status === 429) {
      throw new AppError(
        503,
        "LLM_RATE_LIMIT",
        "Сервис ИИ перегружен запросами. Попробуйте ещё раз через минуту.",
      );
    }

    throw new AppError(
      502,
      "LLM_UPSTREAM",
      "Не удалось получить ответ от сервиса ИИ. Попробуйте ещё раз.",
    );
  }

  return rawBody;
}

async function completeOpenAICompatible(
  config: Extract<ProviderConfig, { provider: "deepseek" | "openai" | "opencode-go" }>,
  transcript: string,
): Promise<string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${config.apiKey}`,
    "Content-Type": "application/json",
  };

  if (config.provider === "opencode-go") {
    // OpenCode Go просит клиентов представляться и передавать ID сессии.
    headers["User-Agent"] = "konspekt/1.0";
    headers["x-opencode-session"] = `ses_${crypto.randomUUID().replace(/-/g, "")}`;
  }

  const response = await fetchWithTimeout(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: config.model,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: buildUserPrompt(transcript) },
      ],
      temperature: 0.2,
      // У DeepSeek V4.1 Flash через OpenCode Go есть reasoning-токены:
      // запас побольше, чтобы модель успела вернуть и финальный JSON.
      max_tokens: config.provider === "opencode-go" ? 3000 : 1400,
      response_format: { type: "json_object" },
      stream: false,
    }),
  });

  const rawBody = await ensureUpstreamOk(response, config.provider);
  let data: unknown;
  try {
    data = JSON.parse(rawBody);
  } catch (error) {
    throw new AppError(
      502,
      "LLM_INVALID_RESPONSE",
      "Модель вернула ответ в неожиданном формате. Попробуйте ещё раз.",
      { cause: error },
    );
  }

  const content = (data as { choices?: Array<{ message?: { content?: unknown } }> })?.choices?.[0]
    ?.message?.content;

  if (typeof content === "string") {
    return content;
  }

  if (Array.isArray(content)) {
    const text = content
      .map((part) =>
        typeof part === "object" && part !== null && "text" in part
          ? String((part as { text?: unknown }).text ?? "")
          : "",
      )
      .join("");
    if (text) return text;
  }

  throw new AppError(
    502,
    "LLM_INVALID_RESPONSE",
    "Модель вернула пустой ответ. Попробуйте ещё раз.",
  );
}

async function completeAnthropic(
  config: Extract<ProviderConfig, { provider: "anthropic" }>,
  transcript: string,
): Promise<string> {
  const response = await fetchWithTimeout(`${config.baseUrl}/v1/messages`, {
    method: "POST",
    headers: {
      "x-api-key": config.apiKey,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: config.model,
      max_tokens: 1400,
      temperature: 0.2,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: buildUserPrompt(transcript) }],
    }),
  });

  const rawBody = await ensureUpstreamOk(response, config.provider);
  let data: unknown;
  try {
    data = JSON.parse(rawBody);
  } catch (error) {
    throw new AppError(
      502,
      "LLM_INVALID_RESPONSE",
      "Модель вернула ответ в неожиданном формате. Попробуйте ещё раз.",
      { cause: error },
    );
  }

  const content = (data as { content?: Array<{ type?: string; text?: string }> })?.content;
  if (Array.isArray(content)) {
    const text = content
      .filter((block) => block?.type === "text" && typeof block.text === "string")
      .map((block) => block.text)
      .join("");
    if (text) return text;
  }

  throw new AppError(
    502,
    "LLM_INVALID_RESPONSE",
    "Модель вернула пустой ответ. Попробуйте ещё раз.",
  );
}

async function completeMock(transcript: string): Promise<string> {
  await new Promise((resolve) => setTimeout(resolve, 500));

  const isExample =
    /Аня/i.test(transcript) && /Борис/i.test(transcript) && /пятниц/i.test(transcript);

  if (isExample) {
    return JSON.stringify({
      summary: "Команда договорилась выпустить первую версию в пятницу.",
      tasks: [
        { title: "Подготовить макет", assignee: "Аня", deadline: null },
        { title: "Проверить форму", assignee: "Борис", deadline: null },
      ],
    });
  }

  const firstSentence = transcript.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s/)[0] ?? "";
  const cleaned = firstSentence
    .replace(/^(мы\s+)?(обсудили|поговорили о|рассмотрели|обсуждение)\s*/i, "")
    .trim();
  const short = cleaned.length > 180 ? `${cleaned.slice(0, 177)}…` : cleaned;

  return JSON.stringify({
    summary: short
      ? `Участники обсудили: ${short.charAt(0).toLowerCase()}${short.slice(1)}`
      : "Участники обсудили текущие рабочие вопросы и планы.",
    tasks: [],
  });
}

const NULLISH_PATTERN =
  /^(null|none|nil|n\/a|не указан[оа]?|не назван[оа]?|не определён[о]?|нет|—|-|)$/i;

function normalizeNullable(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") return null;

  const cleaned = value.trim().replace(/^["«]|["»]$/g, "").trim();
  return NULLISH_PATTERN.test(cleaned) ? null : cleaned;
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.replace(/^\uFEFF/, "").trim();
  const withoutFence = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const candidates = [withoutFence];

  const firstBrace = withoutFence.indexOf("{");
  const lastBrace = withoutFence.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(withoutFence.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      // пробуем следующий вариант
    }
  }

  throw new AppError(
    502,
    "LLM_INVALID_RESPONSE",
    "Модель вернула ответ в неожиданном формате. Попробуйте ещё раз.",
  );
}

export function parseModelOutput(raw: string): MeetingSummary {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    throw new AppError(
      502,
      "LLM_INVALID_RESPONSE",
      "Модель вернула пустой ответ. Попробуйте ещё раз.",
    );
  }

  const parsed = extractJsonObject(raw);

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new AppError(
      502,
      "LLM_INVALID_RESPONSE",
      "Модель вернула ответ в неожиданном формате. Попробуйте ещё раз.",
    );
  }

  const record = parsed as Record<string, unknown>;
  const summary = typeof record.summary === "string" ? record.summary.trim() : "";

  if (!summary) {
    throw new AppError(
      502,
      "LLM_INVALID_RESPONSE",
      "Модель вернула ответ без резюме. Попробуйте ещё раз.",
    );
  }

  let tasksInput: unknown = record.tasks;
  if (tasksInput === undefined || tasksInput === null) {
    tasksInput = [];
  }

  if (!Array.isArray(tasksInput)) {
    throw new AppError(
      502,
      "LLM_INVALID_RESPONSE",
      "Модель вернула список задач в неожиданном формате. Попробуйте ещё раз.",
    );
  }

  const tasks: Task[] = [];
  for (const item of tasksInput) {
    if (typeof item !== "object" || item === null) continue;
    const taskRecord = item as Record<string, unknown>;
    const title = typeof taskRecord.title === "string" ? taskRecord.title.trim() : "";
    if (!title) continue;

    tasks.push({
      title,
      assignee: normalizeNullable(taskRecord.assignee),
      deadline: normalizeNullable(taskRecord.deadline),
    });
  }

  return { summary, tasks };
}

export async function generateMeetingSummary(transcript: string): Promise<SummarizeSuccess> {
  const startedAt = Date.now();
  const config = resolveProviderConfig();

  let raw: string;
  if (config.provider === "mock") {
    raw = await completeMock(transcript);
  } else if (config.provider === "anthropic") {
    raw = await completeAnthropic(config, transcript);
  } else {
    raw = await completeOpenAICompatible(config, transcript);
  }

  const result = parseModelOutput(raw);

  return {
    ...result,
    meta: {
      provider: config.provider,
      model: config.model,
      durationMs: Date.now() - startedAt,
    },
  };
}
