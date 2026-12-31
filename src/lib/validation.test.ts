import { describe, expect, it } from "vitest";
import { MAX_TRANSCRIPT_LENGTH, validateTranscript } from "@/lib/validation";

describe("validateTranscript", () => {
  it("отклоняет пустую строку", () => {
    const result = validateTranscript("");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("EMPTY_TRANSCRIPT");
      expect(result.status).toBe(400);
      expect(result.message).toContain("Введите текст встречи");
    }
  });

  it("отклоняет строку из одних пробелов и переносов", () => {
    const result = validateTranscript("  \n\t   \n ");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("EMPTY_TRANSCRIPT");
    }
  });

  it("отклоняет нестроковые значения", () => {
    for (const value of [undefined, null, 42, {}, []]) {
      const result = validateTranscript(value);
      expect(result.ok).toBe(false);
    }
  });

  it("обрезает пробелы по краям и возвращает текст", () => {
    const result = validateTranscript("  Договорились о релизе.  \n");
    expect(result).toEqual({ ok: true, value: "Договорились о релизе." });
  });

  it("принимает текст ровно на границе лимита", () => {
    const result = validateTranscript("а".repeat(MAX_TRANSCRIPT_LENGTH));
    expect(result.ok).toBe(true);
  });

  it("отклоняет слишком длинный текст с понятным сообщением", () => {
    const result = validateTranscript("а".repeat(MAX_TRANSCRIPT_LENGTH + 1));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("TRANSCRIPT_TOO_LONG");
      expect(result.status).toBe(413);
      expect(result.message).toContain("слишком длинный");
      expect(result.message).toContain("30");
    }
  });
});
