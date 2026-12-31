import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/manrope";
import "@fontsource-variable/lora";
import "@fontsource-variable/lora/wght-italic.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Конспект — итоги встречи без перечитывания",
  description:
    "Вставьте расшифровку встречи и получите краткое резюме и список задач с ответственными и сроками — без ручного перечитывания.",
  applicationName: "Конспект",
  authors: [{ name: "Денис Прусов" }],
  keywords: ["встречи", "расшифровка", "резюме встречи", "задачи", "AI", "DeepSeek"],
  openGraph: {
    title: "Конспект — итоги встречи без перечитывания",
    description:
      "Вставьте расшифровку встречи и получите краткое резюме и список задач с ответственными и сроками.",
    type: "website",
    locale: "ru_RU",
  },
};

export const viewport: Viewport = {
  themeColor: "#f3eee3",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
