"use client";

import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Check,
  CheckCheck,
  ClipboardPaste,
  Copy,
  FileText,
  ListChecks,
  Loader2,
  Quote,
  RotateCcw,
  Sparkles,
  Trash2,
  User,
} from "lucide-react";
import type { ApiErrorBody, SummarizeSuccess } from "@/lib/types";

const MAX_TRANSCRIPT_LENGTH = 30_000;
const REQUEST_TIMEOUT_MS = 60_000;

const EXAMPLE_TRANSCRIPT =
  "Договорились выпустить первую версию в пятницу. Аня подготовит макет, Борис проверит форму.";

const EMPTY_FIELD_MESSAGE = "Введите текст встречи — без него не получится собрать итоги.";

function formatCount(value: number): string {
  return value.toLocaleString("ru-RU");
}

function buildCopyText(result: SummarizeSuccess): string {
  const lines: string[] = ["Резюме встречи", result.summary, "", "Задачи"];

  if (result.tasks.length === 0) {
    lines.push("На встрече не обсуждали задачи.");
  } else {
    for (const task of result.tasks) {
      const meta: string[] = [];
      if (task.assignee) meta.push(task.assignee);
      if (task.deadline) meta.push(`срок: ${task.deadline}`);
      lines.push(`• ${task.title}${meta.length ? ` — ${meta.join(", ")}` : ""}`);
    }
  }

  return lines.join("\n");
}

function getProviderLabel(provider: string, model: string): string {
  if (provider === "mock") return "демо-режим";
  if (provider === "opencode-go") return `OpenCode Go · ${model}`;
  return model;
}

export default function MeetSummaryApp() {
  const [transcript, setTranscript] = useState("");
  const [result, setResult] = useState<SummarizeSuccess | null>(null);
  const [loading, setLoading] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const hasText = transcript.trim().length > 0;
  const charsCount = transcript.length;
  const overLimit = charsCount > MAX_TRANSCRIPT_LENGTH;

  async function requestSummary(rawText: string) {
    const trimmed = rawText.trim();

    if (!trimmed) {
      setFieldError(EMPTY_FIELD_MESSAGE);
      setRequestError(null);
      return;
    }

    if (trimmed.length > MAX_TRANSCRIPT_LENGTH) {
      setFieldError(
        `Текст слишком длинный: ${formatCount(trimmed.length)} символов. Максимум — ${formatCount(
          MAX_TRANSCRIPT_LENGTH,
        )}. Сократите расшифровку или разбейте её на части.`,
      );
      setRequestError(null);
      return;
    }

    setFieldError(null);
    setRequestError(null);
    setResult(null);
    setCopied(false);
    setLoading(true);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch("/api/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript: trimmed }),
        signal: controller.signal,
      });

      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      if (!response.ok) {
        const apiError = payload as ApiErrorBody | null;
        setRequestError(
          apiError?.error?.message ??
            "Не удалось обработать встречу. Проверьте соединение и попробуйте ещё раз.",
        );
        return;
      }

      if (!payload || typeof payload !== "object") {
        setRequestError("Сервер вернул неожиданный ответ. Попробуйте ещё раз.");
        return;
      }

      const success = payload as SummarizeSuccess;
      if (typeof success.summary !== "string" || !Array.isArray(success.tasks)) {
        setRequestError("Сервер вернул неполный результат. Попробуйте ещё раз.");
        return;
      }

      setResult(success);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        setRequestError("Запрос выполнялся слишком долго. Попробуйте ещё раз.");
      } else {
        setRequestError(
          "Не удалось связаться с сервером. Проверьте интернет-соединение и попробуйте ещё раз.",
        );
      }
    } finally {
      window.clearTimeout(timeoutId);
      setLoading(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    void requestSummary(transcript);
  }

  function handleTranscriptChange(value: string) {
    setTranscript(value);
    if (fieldError) setFieldError(null);
    if (copied) setCopied(false);
  }

  function handleExample() {
    setTranscript(EXAMPLE_TRANSCRIPT);
    setFieldError(null);
    setRequestError(null);
    setResult(null);
    setCopied(false);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(
        EXAMPLE_TRANSCRIPT.length,
        EXAMPLE_TRANSCRIPT.length,
      );
    });
  }

  function handleTranscriptKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      if (!loading) void requestSummary(transcript);
    }
  }

  function handleClear() {
    setTranscript("");
    setFieldError(null);
    setRequestError(null);
    setResult(null);
    setCopied(false);
    textareaRef.current?.focus();
  }

  async function handleCopy() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(buildCopyText(result));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="page">
      <div className="paper-grain" aria-hidden="true" />

      <div className="shell">
        <header className="topbar">
          <a className="brand" href="#" aria-label="Конспект — на главную">
            <span className="brand-mark" aria-hidden="true">
              <Sparkles size={18} strokeWidth={2.2} />
            </span>
            <span className="brand-word">
              конспект<span>.</span>
            </span>
          </a>
          <div className="topbar-note">
            <span className="pulse-dot" aria-hidden="true" />
            ИИ-помощник для ваших встреч
          </div>
        </header>

        <main>
          <section className="hero">
            <div className="hero-copy">
              <p className="eyebrow">Расшифровка → резюме и задачи</p>
              <h1>
                После созвона — <br />
                всё <em>по полочкам.</em>
              </h1>
              <p className="hero-lead">
                Вставьте расшифровку встречи — конспект выделит главное, договорённости
                и задачи. Без ручного перечитывания и ощущения, что что-то упустили.
              </p>
            </div>

            <div className="hero-art" aria-hidden="true">
              <div className="art-sheet art-sheet-back" />
              <div className="art-sheet art-sheet-mid" />
              <div className="art-sheet art-sheet-front">
                <div className="art-topline">
                  <span className="art-dot" />
                  <span className="art-label">Итоги встречи</span>
                </div>
                <div className="art-title-line" />
                <div className="art-text-line art-w-90" />
                <div className="art-text-line art-w-70" />
                <div className="art-divider" />
                <div className="art-task">
                  <span className="art-check" />
                  <span className="art-task-text">Аня — подготовить макет</span>
                </div>
                <div className="art-task">
                  <span className="art-check" />
                  <span className="art-task-text">Борис — проверить форму</span>
                </div>
                <span className="art-spark art-spark-one">✦</span>
                <span className="art-spark art-spark-two">✦</span>
              </div>
            </div>
          </section>

          <section className="workspace" aria-label="Рабочая область">
            <div className="pane pane-input">
              <div className="pane-head">
                <span className="step-badge">
                  <span className="step-num">1</span>
                  Расшифровка встречи
                </span>
                {hasText ? (
                  <button type="button" className="text-btn" onClick={handleClear}>
                    <Trash2 size={14} />
                    Очистить
                  </button>
                ) : null}
              </div>

              <form className="input-form" onSubmit={handleSubmit} noValidate>
                <label htmlFor="transcript" className="sr-only">
                  Расшифровка встречи
                </label>
                <p className="field-hint">
                  Вставьте текст из Zoom, Google Meet, Телемоста или заметок созвона.
                </p>

                <textarea
                  id="transcript"
                  ref={textareaRef}
                  className={`transcript-input${fieldError ? " is-invalid" : ""}`}
                  value={transcript}
                  onChange={(event) => handleTranscriptChange(event.target.value)}
                  onKeyDown={handleTranscriptKeyDown}
                  placeholder="Например: Договорились выпустить первую версию в пятницу. Аня подготовит макет, Борис проверит форму."
                  spellCheck
                  aria-invalid={Boolean(fieldError)}
                  aria-describedby="transcript-tools transcript-error"
                  disabled={loading}
                />

                <div className="field-tools" id="transcript-tools">
                  <button
                    type="button"
                    className="example-btn"
                    onClick={handleExample}
                    disabled={loading}
                  >
                    <ClipboardPaste size={15} />
                    Вставить пример
                  </button>
                  <span className={`char-counter${overLimit ? " is-over" : ""}`}>
                    {formatCount(charsCount)} / {formatCount(MAX_TRANSCRIPT_LENGTH)}
                  </span>
                </div>

                <div id="transcript-error" aria-live="polite">
                  {fieldError ? (
                    <p className="field-error" role="alert">
                      <AlertCircle size={16} aria-hidden="true" />
                      <span>{fieldError}</span>
                    </p>
                  ) : null}
                </div>

                <button type="submit" className="submit-btn" disabled={loading}>
                  {loading ? (
                    <>
                      <Loader2 size={19} className="spin" aria-hidden="true" />
                      Собираем итоги…
                    </>
                  ) : (
                    <>
                      Собрать итоги
                      <ArrowRight size={18} aria-hidden="true" />
                    </>
                  )}
                </button>

                <div className="submit-hint">
                  <span className="kbd">Ctrl</span>
                  <span className="plus">+</span>
                  <span className="kbd">Enter</span>
                  <span>— запустить обработку</span>
                </div>
              </form>
            </div>

            <div className="pane pane-result">
              <div className="pane-head result-head">
                <span className="step-badge">
                  <span className="step-num">2</span>
                  Итоги встречи
                </span>
                {result && !loading ? (
                  <button type="button" className="text-btn" onClick={handleCopy}>
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    {copied ? "Скопировано" : "Копировать"}
                  </button>
                ) : null}
              </div>

              {loading ? (
                <div className="loading-state" role="status" aria-live="polite">
                  <div className="loading-lead">
                    <span className="loading-icon">
                      <Loader2 size={20} className="spin" aria-hidden="true" />
                    </span>
                    <div>
                      <strong>Читаем расшифровку</strong>
                      <span>Выделяем договорённости, задачи и сроки</span>
                    </div>
                  </div>
                  <div className="skeleton-card">
                    <div className="skeleton-label" />
                    <div className="skeleton-line skeleton-w-95" />
                    <div className="skeleton-line skeleton-w-80" />
                    <div className="skeleton-line skeleton-w-55" />
                  </div>
                  <div className="skeleton-tasks">
                    <div className="skeleton-task">
                      <span className="skeleton-check" />
                      <div className="skeleton-task-body">
                        <div className="skeleton-line skeleton-w-65" />
                        <div className="skeleton-line skeleton-w-35" />
                      </div>
                    </div>
                    <div className="skeleton-task">
                      <span className="skeleton-check" />
                      <div className="skeleton-task-body">
                        <div className="skeleton-line skeleton-w-50" />
                        <div className="skeleton-line skeleton-w-30" />
                      </div>
                    </div>
                  </div>
                  <p className="loading-footnote">
                    Обычно это занимает несколько секунд. Не закрывайте страницу.
                  </p>
                </div>
              ) : requestError ? (
                <div className="error-state" role="alert">
                  <div className="error-icon">
                    <AlertCircle size={26} aria-hidden="true" />
                  </div>
                  <h2>Не получилось собрать итоги</h2>
                  <p>{requestError}</p>
                  <div className="error-note">
                    <FileText size={15} aria-hidden="true" />
                    Текст расшифровки сохранён — можно сразу попробовать снова.
                  </div>
                  <button
                    type="button"
                    className="retry-btn"
                    onClick={() => void requestSummary(transcript)}
                  >
                    <RotateCcw size={16} aria-hidden="true" />
                    Попробовать снова
                  </button>
                </div>
              ) : result ? (
                <div className="result-view" aria-live="polite">
                  <div className="result-meta">
                    <span className="result-ready">
                      <span className="ready-dot" aria-hidden="true" />
                      Готово
                    </span>
                    <span className="meta-sep">·</span>
                    <span>
                      {getProviderLabel(result.meta.provider, result.meta.model)}
                    </span>
                    <span className="meta-sep">·</span>
                    <span>{(result.meta.durationMs / 1000).toFixed(1)} с</span>
                  </div>

                  <section className="summary-card">
                    <h2 className="section-title">
                      <Quote size={16} aria-hidden="true" />
                      Резюме встречи
                    </h2>
                    <p className="summary-text">{result.summary}</p>
                  </section>

                  <section className="tasks-card">
                    <div className="tasks-header">
                      <h2 className="section-title">
                        <ListChecks size={17} aria-hidden="true" />
                        Задачи
                        <span className="count-badge">{result.tasks.length}</span>
                      </h2>
                      {result.tasks.length > 0 ? (
                        <span className="tasks-caption">только из расшифровки</span>
                      ) : null}
                    </div>

                    {result.tasks.length > 0 ? (
                      <ul className="tasks-list">
                        {result.tasks.map((task, index) => (
                          <li className="task-item" key={`${task.title}-${index}`}>
                            <span className="task-number" aria-hidden="true">
                              {index + 1}
                            </span>
                            <div className="task-body">
                              <p className="task-title">{task.title}</p>
                              {task.assignee || task.deadline ? (
                                <div className="task-meta">
                                  {task.assignee ? (
                                    <span className="meta-pill meta-assignee">
                                      <User size={13} aria-hidden="true" />
                                      {task.assignee}
                                    </span>
                                  ) : null}
                                  {task.deadline ? (
                                    <span className="meta-pill meta-deadline">
                                      <Calendar size={13} aria-hidden="true" />
                                      {task.deadline}
                                    </span>
                                  ) : null}
                                </div>
                              ) : null}
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="no-tasks">
                        <span className="no-tasks-icon" aria-hidden="true">
                          <CheckCheck size={22} />
                        </span>
                        <div>
                          <strong>На встрече не обсуждали задачи</strong>
                          <p>
                            Конкретных поручений и ответственных в расшифровке не прозвучало —
                            список задач пуст.
                          </p>
                        </div>
                      </div>
                    )}

                    {result.tasks.length > 0 ? (
                      <p className="tasks-note">
                        Ответственные и сроки указаны только там, где они прозвучали на встрече.
                      </p>
                    ) : null}
                  </section>
                </div>
              ) : (
                <div className="empty-state">
                  <div className="empty-visual" aria-hidden="true">
                    <div className="empty-ring empty-ring-one" />
                    <div className="empty-ring empty-ring-two" />
                    <div className="empty-doc">
                      <span className="empty-doc-line empty-doc-line-title" />
                      <span className="empty-doc-line empty-doc-line-long" />
                      <span className="empty-doc-line empty-doc-line-short" />
                      <div className="empty-doc-tasks">
                        <span className="empty-doc-task">
                          <i />
                          <b />
                        </span>
                        <span className="empty-doc-task">
                          <i />
                          <b />
                        </span>
                      </div>
                    </div>
                    <span className="empty-spark">
                      <Sparkles size={19} />
                    </span>
                  </div>
                  <h2>Здесь появится результат</h2>
                  <p>
                    Вставьте расшифровку слева и нажмите «Собрать итоги». Покажем краткое
                    резюме встречи и список задач с ответственными и сроками — если они
                    действительно прозвучали.
                  </p>
                  <div className="feature-row">
                    <span className="feature-chip">
                      <Quote size={13} aria-hidden="true" />
                      Короткое резюме
                    </span>
                    <span className="feature-chip">
                      <ListChecks size={13} aria-hidden="true" />
                      Задачи и ответственные
                    </span>
                    <span className="feature-chip">
                      <Calendar size={13} aria-hidden="true" />
                      Сроки без домыслов
                    </span>
                  </div>
                </div>
              )}
            </div>
          </section>

          <footer className="site-footer">
            <p>
              <span className="footer-mark" aria-hidden="true">
                ✦
              </span>
              Текст не сохраняется в приложении. Проверяйте итоги перед отправкой команде:
              модель может ошибаться.
            </p>
          </footer>
        </main>
      </div>
    </div>
  );
}
