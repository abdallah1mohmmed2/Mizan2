"use client";

import { useEffect, type ButtonHTMLAttributes, type ReactNode } from "react";
import { X, CheckCircle2, AlertTriangle, XCircle, Info } from "lucide-react";
import { useApp } from "../AppProvider";
import { WebviewPrint } from "capacitor-webview-print";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "success" | "outline";

export function Btn({
  variant = "secondary", size = "md", className = "", ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "lg" }) {
  const v: Record<Variant, string> = {
    primary: "bg-navy-800 text-white hover:bg-navy-700 shadow-sm",
    secondary: "bg-white text-navy-800 border border-line hover:bg-navy-50",
    outline: "bg-transparent text-navy-800 border border-navy-200 hover:bg-navy-50",
    ghost: "bg-transparent text-navy-800 hover:bg-navy-50",
    danger: "bg-bad text-white hover:bg-red-800",
    success: "bg-ok text-white hover:bg-green-800",
  };
  const s = { sm: "h-8 px-2.5 text-xs", md: "h-9 px-3.5 text-sm", lg: "h-11 px-5 text-sm" }[size];
  return (
    <button
      {...p}
      className={`inline-flex items-center justify-center gap-1.5 rounded-md font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${v[variant]} ${s} ${className}`}
    />
  );
}

export function Badge({
  tone = "gray", children, className = "",
}: { tone?: "gray" | "green" | "red" | "amber" | "blue" | "navy"; children: ReactNode; className?: string }) {
  const t = {
    gray: "bg-slate-100 text-slate-700",
    green: "bg-ok-soft text-ok",
    red: "bg-bad-soft text-bad",
    amber: "bg-warn-soft text-warn",
    blue: "bg-blue-soft text-blue-mid",
    navy: "bg-navy-100 text-navy-800",
  }[tone];
  return <span className={`inline-flex items-center whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-bold ${t} ${className}`}>{children}</span>;
}

export function Panel({
  title, actions, children, className = "", bodyClass = "", icon,
}: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClass?: string; icon?: ReactNode }) {
  return (
    <section className={`print-card rounded-lg border border-line bg-white shadow-[0_1px_2px_rgba(15,47,102,.05)] ${className}`}>
      {title && (
        <header className="flex min-h-12 items-center justify-between gap-2 border-b border-line px-4 py-2">
          <h2 className="flex items-center gap-2 text-[15px] font-bold text-navy-900">{icon}{title}</h2>
          <div className="flex items-center gap-1.5">{actions}</div>
        </header>
      )}
      <div className={bodyClass}>{children}</div>
    </section>
  );
}

export function Modal({
  title, subtitle, onClose, children, footer, size = "md", headerExtra,
}: {
  title: ReactNode; subtitle?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl"; headerExtra?: ReactNode;
}) {
  const w = { sm: "md:max-w-md", md: "md:max-w-2xl", lg: "md:max-w-4xl", xl: "md:max-w-6xl" }[size];
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);
  return (
    <div className="modal-root anim-fade fixed inset-0 z-50 flex items-end justify-center bg-navy-950/55 md:items-center md:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" className={`modal-panel flex max-h-[94dvh] w-full flex-col rounded-t-2xl bg-white shadow-2xl md:max-h-[90dvh] md:rounded-xl ${w}`}>
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="truncate text-base font-extrabold text-navy-900">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
          </div>
          <div className="no-print flex items-center gap-1.5">
            {headerExtra}
            <button onClick={onClose} aria-label="إغلاق" className="rounded-md p-1.5 text-muted hover:bg-slate-100 hover:text-ink"><X size={18} /></button>
          </div>
        </div>
        <div className="modal-body scroll-thin min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="no-print flex flex-wrap items-center justify-between gap-2 border-t border-line bg-slate-50 px-5 py-3 md:rounded-b-xl">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, children, hint, className = "" }: { label: string; children: ReactNode; hint?: string; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-xs font-bold text-navy-800">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-muted">{hint}</span>}
    </label>
  );
}

export const inputCls =
  "h-9 w-full rounded-md border border-line bg-white px-2.5 text-sm text-ink placeholder:text-slate-400 focus:border-blue-mid";

export function ErrorList({ errors }: { errors: string[] }) {
  if (!errors.length) return null;
  return (
    <div role="alert" className="mb-3 rounded-md border border-red-200 bg-bad-soft p-3 text-sm text-bad">
      <div className="mb-1 flex items-center gap-1.5 font-bold"><XCircle size={16} /> تعذّر إتمام العملية</div>
      <ul className="list-disc space-y-0.5 pe-5 ps-0 marker:text-bad">
        {errors.map((e, i) => <li key={i} className="me-5">{e}</li>)}
      </ul>
    </div>
  );
}

export function Toasts() {
  const { toasts, dismissToast } = useApp();
  const icon = { success: <CheckCircle2 size={18} />, error: <XCircle size={18} />, warn: <AlertTriangle size={18} />, info: <Info size={18} /> };
  const tone = {
    success: "border-green-300 bg-ok-soft text-ok",
    error: "border-red-300 bg-bad-soft text-bad",
    warn: "border-amber-300 bg-warn-soft text-warn",
    info: "border-blue-200 bg-blue-soft text-blue-mid",
  };
  return (
    <div className="no-print pointer-events-none fixed inset-x-3 bottom-20 z-[70] flex flex-col items-center gap-2 md:inset-x-auto md:bottom-5 md:start-5 md:items-stretch">
      {toasts.map((t) => (
        <div key={t.id} role="status" className={`anim-pop pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-lg border px-3.5 py-3 shadow-lg ${tone[t.kind]}`}>
          <span className="mt-0.5 shrink-0">{icon[t.kind]}</span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold">{t.title}</div>
            {t.text && <div className="mt-0.5 text-xs leading-relaxed text-ink/80">{t.text}</div>}
          </div>
          <button onClick={() => dismissToast(t.id)} aria-label="إغلاق" className="shrink-0 opacity-60 hover:opacity-100"><X size={15} /></button>
        </div>
      ))}
    </div>
  );
}

/** عرض مبلغ بعملة معيّنة مع عزل الاتجاه */
export function Num({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`num ${className}`}>{children}</span>;
}

export async function printModal(thermal = false) {
  const b = document.body;
  b.classList.add("print-modal");
  let style: HTMLStyleElement | null = null;
  if (thermal) {
    b.classList.add("print-thermal");
    style = document.createElement("style");
    style.textContent = "@page{size:80mm auto;margin:3mm}";
    document.head.appendChild(style);
  }
  const done = () => {
    b.classList.remove("print-modal", "print-thermal");
    style?.remove();
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  try {
    // Android WebView does not expose window.print() reliably; use the native Capacitor print bridge.
    await WebviewPrint.print({ name: thermal ? "Mizan Receipt" : "Mizan Document" });
  } catch {
    // Keep browser/PWA printing available when the native bridge is not installed.
    window.print();
  }
}
