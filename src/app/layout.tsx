import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/AppShell";
import "./globals.css";

export const metadata: Metadata = {
  title: "ميزان الذكي | Mizan Smart ERP",
  description: "نظام محاسبي وإداري متكامل يعمل محلياً (Local-First) لإدارة القيود والمبيعات والمخزون والتقارير.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "ميزان الذكي",
  },
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/pwa-192x192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
};

export const viewport: Viewport = { themeColor: "#f4f7fa", width: "device-width", initialScale: 1 };

const themeBootstrap = `(function(){try{var r=document.documentElement;var raw=localStorage.getItem("mizan-theme-settings");var m="light";if(raw){var p=JSON.parse(raw);if(p&&p.mode==="dark")m="dark";}if(m==="dark"){r.classList.remove("mizan-light");r.classList.add("dark","mizan-dark");r.dataset.theme="dark";}else{r.classList.remove("dark","mizan-dark");r.classList.add("mizan-light");r.dataset.theme="light";}}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className="mizan-light" data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@600;700;800&family=IBM+Plex+Mono:wght@500;600&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
