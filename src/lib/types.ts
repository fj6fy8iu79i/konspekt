export type Task = {
  title: string;
  assignee: string | null;
  deadline: string | null;
};

export type MeetingSummary = {
  summary: string;
  tasks: Task[];
};

export type SummarizeMeta = {
  provider: string;
  model: string;
  durationMs: number;
};

export type SummarizeSuccess = MeetingSummary & {
  meta: SummarizeMeta;
};

export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
  };
};
