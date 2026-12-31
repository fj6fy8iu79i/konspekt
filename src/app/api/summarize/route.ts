import { NextResponse } from "next/server";
import { AppError, generateMeetingSummary } from "@/lib/llm";
import { validateTranscript } from "@/lib/validation";
import type { ApiErrorBody } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

function errorResponse(status: number, code: string, message: string) {
  const body: ApiErrorBody = { error: { code, message } };
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return errorResponse(400, "BAD_REQUEST", "Некорректный запрос. Обновите страницу и попробуйте ещё раз.");
  }

  const transcript =
    typeof payload === "object" && payload !== null && "transcript" in payload
      ? (payload as { transcript?: unknown }).transcript
      : undefined;

  const validation = validateTranscript(transcript);
  if (!validation.ok) {
    return errorResponse(validation.status, validation.code, validation.message);
  }

  try {
    const result = await generateMeetingSummary(validation.value);
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof AppError) {
      console.error(`[api/summarize] ${error.code}: ${error.message}`);
      return errorResponse(error.status, error.code, error.userMessage);
    }

    console.error("[api/summarize] unexpected error", error);
    return errorResponse(
      500,
      "INTERNAL_ERROR",
      "Что-то пошло не так при обработке встречи. Попробуйте ещё раз.",
    );
  }
}
