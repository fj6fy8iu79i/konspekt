import { afterEach, describe, expect, it } from "vitest";
import { AppError, generateMeetingSummary, parseModelOutput } from "@/lib/llm";

describe("parseModelOutput", () => {
  it("разбирает валидный JSON с задачами", () => {
    const result = parseModelOutput(
      JSON.stringify({
        summary: "Команда договорилась выпустить первую версию в пятницу.",
        tasks: [
          { title: "подготовить макет", assignee: "Аня", deadline: null },
          { title: "проверить форму", assignee: "Борис", deadline: null },
        ],
      }),
    );

    expect(result).toEqual({
      summary: "Команда договорилась выпустить первую версию в пятницу.",
      tasks: [
        { title: "подготовить макет", assignee: "Аня", deadline: null },
        { title: "проверить форму", assignee: "Борис", deadline: null },
      ],
    });
  });

  it("разбирает JSON в markdown-обёртке и с текстом вокруг", () => {
    const raw = `Вот результат:\n\`\`\`json\n{"summary":"Итог встречи.","tasks":[{"title":"сделать отчёт","assignee":"Иван","deadline":"до пятницы"}]}\n\`\`\``;
    const result = parseModelOutput(raw);
    expect(result.summary).toBe("Итог встречи.");
    expect(result.tasks).toHaveLength(1);
    expect(result.tasks[0]).toEqual({
      title: "сделать отчёт",
      assignee: "Иван",
      deadline: "до пятницы",
    });
  });

  it("поддерживает пустой список задач", () => {
    const result = parseModelOutput('{"summary":"Просто обсудили статус.","tasks":[]}');
    expect(result.tasks).toEqual([]);
  });

  it("считает отсутствующее поле tasks пустым списком", () => {
    const result = parseModelOutput('{"summary":"Просто обсудили статус."}');
    expect(result.tasks).toEqual([]);
  });

  it("превращает пустые и неопределённые значения в null", () => {
    const result = parseModelOutput(
      JSON.stringify({
        summary: "Есть задачи.",
        tasks: [
          { title: "позвонить клиенту", assignee: "не указан", deadline: "" },
          { title: "обновить документацию", assignee: null, deadline: "—" },
          { title: "проверить сборку", assignee: "Олег", deadline: "до 15:00" },
        ],
      }),
    );

    expect(result.tasks).toEqual([
      { title: "позвонить клиенту", assignee: null, deadline: null },
      { title: "обновить документацию", assignee: null, deadline: null },
      { title: "проверить сборку", assignee: "Олег", deadline: "до 15:00" },
    ]);
  });

  it("пропускает задачи без заголовка", () => {
    const result = parseModelOutput(
      JSON.stringify({
        summary: "Есть задачи.",
        tasks: [{ title: "  ", assignee: "Аня" }, { title: "сделать X" }],
      }),
    );
    expect(result.tasks).toEqual([{ title: "сделать X", assignee: null, deadline: null }]);
  });

  it("выбрасывает ошибку при пустом или некорректном JSON", () => {
    for (const raw of ["", "не json", "```json\n{broken\n```", "[1,2,3]"]) {
      expect(() => parseModelOutput(raw)).toThrow(AppError);
      try {
        parseModelOutput(raw);
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        expect((error as AppError).code).toBe("LLM_INVALID_RESPONSE");
      }
    }
  });

  it("выбрасывает ошибку, если нет резюме", () => {
    expect(() => parseModelOutput('{"summary":"   ","tasks":[]}')).toThrow(AppError);
  });

  it("выбрасывает ошибку, если tasks не массив", () => {
    expect(() => parseModelOutput('{"summary":"Итог.","tasks":"нет"}')).toThrow(AppError);
  });
});

describe("generateMeetingSummary (mock-провайдер)", () => {
  afterEach(() => {
    delete process.env.LLM_PROVIDER;
  });

  it("возвращает пример из ТЗ и не придумывает дедлайны задачам", async () => {
    process.env.LLM_PROVIDER = "mock";
    const result = await generateMeetingSummary(
      "Договорились выпустить первую версию в пятницу. Аня подготовит макет, Борис проверит форму.",
    );

    expect(result.summary).toBe("Команда договорилась выпустить первую версию в пятницу.");
    expect(result.tasks).toEqual([
      { title: "Подготовить макет", assignee: "Аня", deadline: null },
      { title: "Проверить форму", assignee: "Борис", deadline: null },
    ]);
    expect(result.meta.provider).toBe("mock");
    expect(result.meta.durationMs).toBeGreaterThanOrEqual(0);
  });

  it("возвращает пустой список задач, если задач нет", async () => {
    process.env.LLM_PROVIDER = "mock";
    const result = await generateMeetingSummary("Обсудили планы на квартал и текущие метрики.");
    expect(result.tasks).toEqual([]);
    expect(result.summary.length).toBeGreaterThan(0);
  });

  it("кидает понятную ошибку, если провайдер не настроен", async () => {
    delete process.env.LLM_PROVIDER;
    const saved = {
      deepseek: process.env.DEEPSEEK_API_KEY,
      openai: process.env.OPENAI_API_KEY,
      anthropic: process.env.ANTHROPIC_API_KEY,
      opencodeGo: process.env.OPENCODE_GO_API_KEY,
      opencode: process.env.OPENCODE_API_KEY,
    };
    delete process.env.DEEPSEEK_API_KEY;
    delete process.env.OPENAI_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.OPENCODE_GO_API_KEY;
    delete process.env.OPENCODE_API_KEY;

    try {
      await expect(generateMeetingSummary("Текст встречи")).rejects.toMatchObject({
        code: "LLM_NOT_CONFIGURED",
        status: 503,
      });
    } finally {
      if (saved.deepseek !== undefined) process.env.DEEPSEEK_API_KEY = saved.deepseek;
      if (saved.openai !== undefined) process.env.OPENAI_API_KEY = saved.openai;
      if (saved.anthropic !== undefined) process.env.ANTHROPIC_API_KEY = saved.anthropic;
      if (saved.opencodeGo !== undefined) process.env.OPENCODE_GO_API_KEY = saved.opencodeGo;
      if (saved.opencode !== undefined) process.env.OPENCODE_API_KEY = saved.opencode;
    }
  });
});
