"use client";

import { useEffect, type ButtonHTMLAttributes, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { useApp } from "../AppProvider";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "success" | "outline";

export function Btn({
  variant = "secondary", size = "md", className = "", ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "lg" }) {
  const v: Record<Variant, string> = {
    primary: "bg-accent text-accent-ink hover:bg-accent-hover shadow-sm",
    secondary: "bg-surface-2 text-ink border border-line hover:bg-surface-3 hover:border-line-strong",
    outline: "bg-transparent text-accent border border-accent/40 hover:bg-blue-soft",
    ghost: "bg-transparent text-sub hover:bg-surface-2 hover:text-ink",
    danger: "bg-bad-btn text-white hover:opacity-90 shadow-sm",
    success: "bg-ok-btn text-white hover:opacity-90 shadow-sm",
  };
  const s = { sm: "h-8 px-2.5 text-xs", md: "h-9 px-3.5 text-sm", lg: "h-11 px-5 text-sm" }[size];
  return (
    <button
      {...p}
      className={`inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${v[variant]} ${s} ${className}`}
    />
  );
}

export function Badge({
  tone = "gray", children, className = "",
}: { tone?: "gray" | "green" | "red" | "amber" | "blue" | "navy"; children: ReactNode; className?: string }) {
  const t = {
    gray: "bg-surface-2 text-muted border border-line",
    green: "bg-ok-soft text-ok border border-ok-border",
    red: "bg-bad-soft text-bad border border-bad-border",
    amber: "bg-warn-soft text-warn border border-warn-border",
    blue: "bg-blue-soft text-accent border border-accent/25",
    navy: "bg-surface-3 text-sub border border-line-strong",
  }[tone];
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-bold ${t} ${className}`}>
      {children}
    </span>
  );
}

export function Panel({
  title, actions, children, className = "", bodyClass = "", icon,
}: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClass?: string; icon?: ReactNode }) {
  return (
    <section className={`print-card overflow-hidden rounded-xl border border-line bg-surface shadow-[var(--c-shadow)] ${className}`}>
      {title && (
        <header className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-line bg-surface/80 px-4 py-2.5">
          <h2 className="flex items-center gap-2 text-[14.5px] font-bold text-ink">{icon}{title}</h2>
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
    <div
      className="modal-root anim-fade fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-[2px] md:items-center md:p-6"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        className={`modal-panel flex max-h-[94dvh] w-full flex-col rounded-t-2xl border border-line bg-surface shadow-2xl md:max-h-[90dvh] md:rounded-xl ${w}`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="truncate text-base font-extrabold text-ink">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
          </div>
          <div className="no-print flex items-center gap-1.5">
            {headerExtra}
            <button
              onClick={onClose}
              aria-label="إغلاق"
              className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-ink"
            >
              <X size={18} />
            </button>
          </div>
        </div>
        <div className="modal-body scroll-thin min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="no-print flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-2/80 px-5 py-3 md:rounded-b-xl">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function Field({ label, children, hint, className = "" }: { label: string; children: ReactNode; hint?: string; className?: string }) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="mb-1.5 block text-xs font-bold text-sub">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-muted">{hint}</span>}
    </label>
  );
}

export const inputCls =
  "h-9 w-full min-w-0 rounded-lg border border-line bg-surface-2 px-3 text-sm text-ink placeholder:text-muted/80 transition-colors hover:border-line-strong focus:border-accent focus:bg-surface disabled:cursor-not-allowed disabled:opacity-55";

export function ErrorList({ errors }: { errors: string[] }) {
  if (!errors.length) return null;
  return (
    <div role="alert" className="mb-3 rounded-lg border border-bad-border bg-bad-soft p-3 text-sm text-bad">
      <div className="mb-1 flex items-center gap-1.5 font-bold"><XCircle size={16} /> تعذّر إتمام العملية</div>
      <ul className="list-disc space-y-0.5 pe-5 ps-0 marker:text-bad">
        {errors.map((e, i) => <li key={i} className="me-5">{e}</li>)}
      </ul>
    </div>
  );
}

export function Toasts() {
  const { toasts, dismissToast } = useApp();
  const icon = {
    success: <CheckCircle2 size={18} />,
    error: <XCircle size={18} />,
    warn: <AlertTriangle size={18} />,
    info: <Info size={18} />,
  };
  const tone = {
    success: "border-ok-border bg-ok-soft text-ok",
    error: "border-bad-border bg-bad-soft text-bad",
    warn: "border-warn-border bg-warn-soft text-warn",
    info: "border-accent/35 bg-blue-soft text-accent",
  };
  return (
    <div className="no-print pointer-events-none fixed inset-x-3 bottom-20 z-[70] flex flex-col items-center gap-2 md:inset-x-auto md:bottom-5 md:start-5 md:items-stretch">
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className={`anim-pop pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-xl border px-3.5 py-3 shadow-2xl ${tone[t.kind]}`}
        >
          <span className="mt-0.5 shrink-0">{icon[t.kind]}</span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold">{t.title}</div>
            {t.text && <div className="mt-0.5 text-xs leading-relaxed text-ink/85">{t.text}</div>}
          </div>
          <button onClick={() => dismissToast(t.id)} aria-label="إغلاق" className="shrink-0 opacity-65 hover:opacity-100">
            <X size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}

/** عرض مبلغ بعملة معيّنة مع عزل الاتجاه */
export function Num({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`num ${className}`}>{children}</span>;
}

/** حالة فراغ موحدة */
export function EmptyState({ icon, title, detail, action }: { icon?: ReactNode; title: string; detail?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
      {icon && <div className="grid h-11 w-11 place-items-center rounded-xl border border-line bg-surface-2 text-muted">{icon}</div>}
      <div className="text-sm font-bold text-ink">{title}</div>
      {detail && <p className="max-w-md text-xs text-muted">{detail}</p>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}

export function printModal(thermal = false) {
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
  window.print();
}
