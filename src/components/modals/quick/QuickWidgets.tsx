"use client";

import { useEffect, useRef, useState } from "react";
import { Calculator, Camera, HelpCircle, Mic, MicOff, X } from "lucide-react";
import { safeCalcEval } from "@/lib/quick-forms-store";
import { parseSpokenNumber } from "@/lib/voice-parse";
import { fmtNum } from "@/lib/format";
import { useApp } from "../../AppProvider";

/** Orange live balance strip matching the quick-form layout. */
export function LiveBalanceBar({ label, amountText, tone = "orange" }: {
  label: string;
  amountText: string;
  tone?: "orange" | "blue" | "green";
}) {
  const cls = {
    orange: "border-warn-border bg-warn-soft text-warn",
    blue: "border-accent/30 bg-blue-soft text-blue-mid",
    green: "border-ok-border bg-ok-soft text-ok",
  }[tone];
  return (
    <div className={`mt-1.5 flex items-center justify-between rounded-md border px-2.5 py-1.5 text-[11.5px] font-bold ${cls}`}>
      <span className="truncate">{label}</span>
      <span className="num shrink-0">{amountText}</span>
    </div>
  );
}

/** Toggleable inline calculator that safely evaluates + - * / expressions into a numeric field. */
export function InlineCalcButton({ currentValue, onResult }: {
  currentValue: string;
  onResult: (val: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [expr, setExpr] = useState("");
  const preview = expr ? safeCalcEval(expr) : null;

  const openCalc = () => {
    setExpr(currentValue && Number(currentValue) > 0 ? currentValue : "");
    setOpen((v) => !v);
  };

  const apply = () => {
    const val = safeCalcEval(expr);
    if (val !== null && val >= 0) {
      onResult(String(val));
      setOpen(false);
    }
  };

  const keys = ["7", "8", "9", "÷", "4", "5", "6", "×", "1", "2", "3", "-", "0", ".", "(", "+"];

  return (
    <div className="relative">
      <button type="button" onClick={openCalc} title="حاسبة سريعة" aria-label="حاسبة سريعة"
        className="grid h-9 w-9 place-items-center rounded-md border border-line bg-white text-navy-800 hover:bg-surface-2">
        <Calculator size={16} />
      </button>
      {open && (
        <div className="anim-pop absolute end-0 top-full z-50 mt-1.5 w-60 rounded-lg border border-line bg-white p-2.5 shadow-xl">
          <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold text-navy-900">
            <span>الحاسبة السريعة</span>
            <button type="button" onClick={() => setOpen(false)} aria-label="إغلاق" className="text-muted hover:text-ink"><X size={13} /></button>
          </div>
          <input value={expr} onChange={(e) => setExpr(e.target.value)} dir="ltr" placeholder="مثلاً: 1500*3+200"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); apply(); } }}
            className="num mb-1.5 h-8 w-full rounded border border-line px-2 text-sm" />
          <div className="mb-2 flex items-center justify-between rounded bg-slate-50 px-2 py-1 text-[11px]">
            <span className="text-muted">النتيجة:</span>
            <span className="num font-extrabold text-navy-900">{preview !== null ? fmtNum(preview) : "—"}</span>
          </div>
          <div className="grid grid-cols-4 gap-1">
            {keys.map((k) => (
              <button key={k} type="button" onClick={() => setExpr((v) => v + k)}
                className="h-8 rounded border border-line bg-paper text-xs font-bold text-navy-900 hover:bg-surface-2">{k}</button>
            ))}
            <button type="button" onClick={() => setExpr("")} className="h-8 rounded border border-bad-border bg-bad-soft text-xs font-bold text-bad">C</button>
            <button type="button" onClick={() => setExpr((v) => v.slice(0, -1))} className="h-8 rounded border border-line bg-slate-100 text-xs font-bold text-navy-800">⌫</button>
            <button type="button" onClick={() => setExpr((v) => v + ")")} className="h-8 rounded border border-line bg-paper text-xs font-bold text-navy-900">)</button>
            <button type="button" onClick={apply} className="h-8 rounded bg-accent text-xs font-bold text-accent-ink hover:bg-accent-hover">=</button>
          </div>
        </div>
      )}
    </div>
  );
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e?: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

/** Browser Web Speech API button for Arabic dictation (amount/description/item commands). */
export function VoiceInputButton({
  onText,
  numericOnly = false,
  title = "إدخال صوتي",
  label,
  className = "",
}: {
  onText: (text: string) => void;
  numericOnly?: boolean;
  title?: string;
  label?: string;
  className?: string;
}) {
  const { toast } = useApp();
  const [listening, setListening] = useState(false);
  const recRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => () => {
    try {
      recRef.current?.abort?.();
    } catch { /* ignore */ }
    recRef.current = null;
  }, []);

  const stopListening = () => {
    try {
      recRef.current?.stop();
    } catch { /* ignore */ }
    recRef.current = null;
    setListening(false);
  };

  const toggle = () => {
    if (listening) {
      stopListening();
      return;
    }
    if (typeof window === "undefined") return;
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      toast("info", "الإدخال الصوتي غير مدعوم في هذا المتصفح", "يعمل عبر Chrome / Edge أو نسخة الأندرويد.");
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = "ar-YE";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      recRef.current = rec;
      setListening(true);
      rec.onresult = (event) => {
        const raw = event.results?.[0]?.[0]?.transcript ?? "";
        if (!raw) return;
        if (numericOnly) {
          const parsed = parseSpokenNumber(raw);
          if (parsed !== null) onText(String(parsed));
          else toast("warn", "لم يتم التقاط رقم واضح", raw);
        } else {
          onText(raw);
        }
      };
      rec.onerror = (ev) => {
        recRef.current = null;
        setListening(false);
        if (ev?.error === "aborted") return;
        toast("warn", "تعذر التقاط الصوت", "تأكد من إذن الميكروفون ثم حاول مجدداً.");
      };
      rec.onend = () => {
        recRef.current = null;
        setListening(false);
      };
      rec.start();
    } catch {
      recRef.current = null;
      setListening(false);
      toast("warn", "تعذر تشغيل الميكروفون");
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      title={listening ? "إيقاف الاستماع" : title}
      aria-label={listening ? "إيقاف الاستماع" : title}
      aria-pressed={listening}
      className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md border text-xs font-bold transition-colors ${
        label ? "h-9 px-3" : "h-9 w-9"
      } ${
        listening
          ? "animate-pulse border-bad bg-bad-soft text-bad"
          : "border-line bg-surface text-ink hover:bg-surface-2"
      } ${className}`}
    >
      {listening ? <MicOff size={15} /> : <Mic size={15} className="text-accent" />}
      {label && <span>{listening ? "جارٍ الاستماع…" : label}</span>}
    </button>
  );
}

/** Camera / receipt image attachment picker (client-side preview). */
export function ReceiptCameraButton({ imageName, onPick }: {
  imageName: string | null;
  onPick: (name: string | null, dataUrl: string | null) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);

  const handleFile = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => onPick(file.name, typeof reader.result === "string" ? reader.result : null);
    reader.readAsDataURL(file);
  };

  return (
    <div className="flex items-center gap-1">
      <input ref={ref} type="file" accept="image/*" capture="environment" className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])} />
      <button type="button" onClick={() => ref.current?.click()} title={imageName ? `مرفق: ${imageName}` : "إرفاق صورة سند بالكاميرا"}
        aria-label="إرفاق صورة سند"
        className={`grid h-9 w-9 shrink-0 place-items-center rounded-md border ${imageName ? "border-ok bg-ok-soft text-ok" : "border-line bg-white text-navy-800 hover:bg-surface-2"}`}>
        <Camera size={16} />
      </button>
      {imageName && (
        <button type="button" onClick={() => onPick(null, null)} title="إزالة المرفق" aria-label="إزالة المرفق"
          className="grid h-7 w-7 place-items-center rounded text-bad hover:bg-bad-soft">
          <X size={13} />
        </button>
      )}
    </div>
  );
}

/** Toggleable inline explanation banner for dialogs that expose a "شرح" button. */
export function HelpToggle({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="inline-flex flex-col items-start">
      <button type="button" onClick={() => setOpen((v) => !v)}
        className="inline-flex h-9 items-center gap-1 rounded-md border border-line bg-white px-2.5 text-xs font-bold text-navy-800 hover:bg-surface-2">
        <HelpCircle size={15} className="text-blue-mid" /> شرح
      </button>
      {open && (
        <div className="mt-2 w-full rounded-md border border-accent/30 bg-blue-soft px-3 py-2 text-[11.5px] leading-relaxed text-navy-900">
          {text}
        </div>
      )}
    </div>
  );
}
