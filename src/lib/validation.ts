export const MAX_TRANSCRIPT_LENGTH = 30_000;

export type TranscriptValidation =
  | { ok: true; value: string }
  | {
      ok: false;
      status: 400 | 413;
      code: "EMPTY_TRANSCRIPT" | "TRANSCRIPT_TOO_LONG";
      message: string;
    };

export function validateTranscript(input: unknown): TranscriptValidation {
  if (typeof input !== "string" || input.trim().length === 0) {
    return {
      ok: false,
      status: 400,
      code: "EMPTY_TRANSCRIPT",
      message: "Введите текст встречи — без него не получится собрать итоги.",
    };
  }

  const value = input.trim();

  if (value.length > MAX_TRANSCRIPT_LENGTH) {
    return {
      ok: false,
      status: 413,
      code: "TRANSCRIPT_TOO_LONG",
      message: `Текст слишком длинный: ${value.length.toLocaleString(
        "ru-RU",
      )} символов. Максимум — ${MAX_TRANSCRIPT_LENGTH.toLocaleString(
        "ru-RU",
      )}. Сократите расшифровку или разбейте её на части.`,
    };
  }

  return { ok: true, value };
}
