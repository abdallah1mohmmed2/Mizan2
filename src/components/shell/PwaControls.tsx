"use client";

import { useEffect, useState } from "react";
import { Download, WifiOff, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(() => {
    if (typeof window === "undefined") return false;
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true
    );
  });
  const [isIOS] = useState(() => {
    if (typeof window === "undefined") return false;
    return /iphone|ipad|ipod/.test(window.navigator.userAgent.toLowerCase());
  });

  useEffect(() => {

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return { isInstallable: !!deferredPrompt, isInstalled, isIOS, install };
}

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        onClick={() => void install()}
        title="تثبيت ميزان الذكي كتطبيق على الجهاز"
        className="hidden h-9 items-center gap-1.5 rounded-md border border-blue-mid/40 bg-blue-soft px-2.5 text-xs font-bold text-blue-mid hover:bg-surface-2 sm:inline-flex"
      >
        <Download size={14} /> تثبيت التطبيق
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          onClick={() => setShowIOSGuide(true)}
          className="hidden h-9 items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-2.5 text-xs font-bold text-ink hover:bg-surface-3 sm:inline-flex"
        >
          <Download size={14} /> تثبيت
        </button>
        {showIOSGuide && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && setShowIOSGuide(false)}>
            <div className="w-full max-w-sm rounded-xl border border-line bg-surface p-5 shadow-2xl" dir="rtl">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-base font-extrabold text-ink">تثبيت التطبيق على iPhone / iPad</h3>
                <button onClick={() => setShowIOSGuide(false)} aria-label="إغلاق" className="rounded p-1 text-muted hover:bg-surface-2 hover:text-ink"><X size={16} /></button>
              </div>
              <ol className="space-y-2 text-sm leading-relaxed text-ink">
                <li>1. اضغط على زر <b>المشاركة</b> في شريط Safari.</li>
                <li>2. اختر <b>إضافة إلى الشاشة الرئيسية</b> (Add to Home Screen).</li>
              </ol>
              <button onClick={() => setShowIOSGuide(false)} className="mt-4 h-9 w-full rounded-lg bg-accent text-xs font-bold text-accent-ink hover:bg-accent-hover">حسناً</button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production") return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
  }, []);
  return null;
}

export function OfflineIndicator() {
  const [isOnline, setIsOnline] = useState(typeof navigator !== "undefined" ? navigator.onLine : true);

  useEffect(() => {
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  if (isOnline) return null;
  return (
    <div role="status" className="no-print fixed bottom-20 start-4 z-50 flex items-center gap-2 rounded-lg border border-warn-border bg-warn-soft px-3 py-2 text-xs font-bold text-warn shadow-lg lg:bottom-4">
      <WifiOff size={15} />
      وضع عدم الاتصال — جميع البيانات المحلية (IndexedDB) تعمل كالمعتاد
    </div>
  );
}
