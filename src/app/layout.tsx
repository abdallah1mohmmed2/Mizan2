import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/AppShell";
import "./globals.css";

export const metadata: Metadata = {
  title: "ميزان الذكي | Mizan Smart ERP",
  description: "نظام محاسبي وإداري محلي يعمل دون اتصال بالإنترنت.",
};

export const viewport: Viewport = { themeColor: "#081c40", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
