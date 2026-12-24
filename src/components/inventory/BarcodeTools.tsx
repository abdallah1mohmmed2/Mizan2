"use client";

import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { BrowserMultiFormatReader } from "@zxing/browser";
import { Camera, Printer, ScanBarcode } from "lucide-react";
import { Btn, Field, Modal, inputCls } from "../ui/ui";
import type { Item } from "@/lib/demo-data";
import { CURRENCIES, fmtNum, type CurCode } from "@/lib/format";

/** Renders a real scannable QR code data-URL image for receipts & labels. */
export function QrCodeImg({ value, size = 128, alt = "QR Code" }: { value: string; size?: number; alt?: string }) {
  const [src, setSrc] = useState<string>("");
  useEffect(() => {
    let cancelled = false;
    if (!value) return;
    QRCode.toDataURL(value, { width: size, margin: 1, errorCorrectionLevel: "M" })
      .then((url) => { if (!cancelled) setSrc(url); })
      .catch(() => { if (!cancelled) setSrc(""); });
    return () => { cancelled = true; };
  }, [value, size]);

  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} width={size} height={size} alt={alt} className="mx-auto rounded border border-line bg-white p-1" />;
}

/** Simple deterministic SVG barcode bars visual for printable price/barcode labels. */
export function BarcodeSvg({ value }: { value: string }) {
  const text = value || "000000000000";
  const bars: { x: number; w: number }[] = [];
  let x = 4;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const w1 = (code % 3) + 1;
    const gap = ((code >> 2) % 2) + 1;
    const w2 = ((code >> 3) % 2) + 1;
    bars.push({ x, w: w1 });
    x += w1 + gap;
    bars.push({ x, w: w2 });
    x += w2 + 1.5;
  }
  return (
    <svg viewBox={`0 0 ${Math.max(120, x + 4)} 38`} className="mx-auto h-10 w-full max-w-[180px]" aria-label={`Barcode ${text}`}>
      <rect width="100%" height="38" fill="#ffffff" />
      {bars.map((b, i) => <rect key={i} x={b.x} y={2} width={b.w} height={34} fill="#0b1f3a" />)}
    </svg>
  );
}

/** Camera scanner backed by ZXing, so scanning also works where BarcodeDetector is missing (including Android WebView). */
export function BarcodeScannerModal({ onDetected, onClose }: {
  onDetected: (code: string) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const detectedRef = useRef(onDetected);
  const [status, setStatus] = useState("جارٍ تشغيل الكاميرا…");
  const [manual, setManual] = useState("");

  useEffect(() => { detectedRef.current = onDetected; }, [onDetected]);

  useEffect(() => {
    let active = true;
    let controls: { stop: () => void } | undefined;
    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) {
        setStatus("الكاميرا تحتاج إلى اتصال آمن HTTPS أو تشغيل التطبيق المثبت. يمكنك إدخال الباركود يدوياً.");
        return;
      }
      try {
        const reader = new BrowserMultiFormatReader();
        const video = videoRef.current;
        if (!video) return;
        setStatus("يرجى السماح باستخدام الكاميرا…");
        controls = await reader.decodeFromConstraints(
          { video: { facingMode: { ideal: "environment" } }, audio: false },
          video,
          (result) => {
            if (!active || !result) return;
            const value = result.getText().trim();
            if (!value) return;
            active = false;
            controls?.stop();
            detectedRef.current(value);
          },
        );
        if (active) setStatus("وجّه الكاميرا نحو الباركود أو رمز QR…");
        else controls.stop();
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        setStatus(/NotAllowed|Permission|denied/i.test(message)
          ? "لم يُسمح بالوصول إلى الكاميرا. فعّل إذن الكاميرا للتطبيق من إعدادات الهاتف."
          : "تعذر تشغيل الكاميرا. تحقق من عدم استخدامها بواسطة تطبيق آخر، أو أدخل الرمز يدوياً.");
      }
    };
    void start();
    return () => {
      active = false;
      controls?.stop();
      const stream = videoRef.current?.srcObject;
      if (stream instanceof MediaStream) stream.getTracks().forEach((track) => track.stop());
    };
  }, []);

  return (
    <Modal title="مسح الباركود بالكاميرا" size="sm" onClose={onClose}
      footer={<Btn onClick={onClose}>إغلاق</Btn>}>
      <div className="space-y-3">
        <div className="overflow-hidden rounded-lg border border-line bg-navy-950">
          <video ref={videoRef} playsInline muted className="aspect-video w-full object-cover" />
        </div>
        <p className="flex items-center gap-1.5 text-xs font-bold text-navy-800"><Camera size={14} className="text-blue-mid" /> {status}</p>
        <div className="flex gap-1.5">
          <input value={manual} onChange={(e) => setManual(e.target.value)} dir="ltr" placeholder="أو اكتب/امسح الباركود هنا…"
            onKeyDown={(e) => { if (e.key === "Enter" && manual.trim()) onDetected(manual.trim()); }}
            className={`${inputCls} num`} />
          <Btn variant="primary" onClick={() => manual.trim() && onDetected(manual.trim())}><ScanBarcode size={15} /> إدخال</Btn>
        </div>
      </div>
    </Modal>
  );
}

/** Printable barcode & price label sheet modal. */
export function BarcodeLabelsModal({ items, companyName, baseCur, onClose }: {
  items: Item[];
  companyName: string;
  baseCur: CurCode;
  onClose: () => void;
}) {
  const [copies, setCopies] = useState("2");
  const [showPrice, setShowPrice] = useState(true);
  const count = Math.max(1, Math.min(20, Number(copies) || 1));
  const sym = CURRENCIES[baseCur].symbol;

  const labels = items.flatMap((it) => Array.from({ length: count }, (_, idx) => ({ item: it, idx })));

  return (
    <Modal title="طباعة ملصقات الباركود والأسعار" subtitle={`${items.length} صنف × ${count} نسخة`} size="lg" onClose={onClose}
      footer={
        <>
          <div className="flex items-center gap-3 text-xs">
            <Field label="عدد النسخ لكل صنف"><input type="number" min={1} max={20} value={copies} onChange={(e) => setCopies(e.target.value)} className={`${inputCls} num h-8 w-20`} /></Field>
            <label className="mt-4 flex cursor-pointer items-center gap-1.5 font-bold text-navy-900">
              <input type="checkbox" checked={showPrice} onChange={(e) => setShowPrice(e.target.checked)} /> عرض السعر
            </label>
          </div>
          <div className="flex gap-2">
            <Btn onClick={onClose}>إغلاق</Btn>
            <Btn variant="primary" onClick={() => window.print()}><Printer size={15} /> طباعة الملصقات</Btn>
          </div>
        </>
      }>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {labels.map(({ item, idx }) => (
          <div key={`${item.code}-${idx}`} className="print-card rounded-lg border border-dashed border-navy-200 bg-white p-2.5 text-center">
            <div className="truncate text-[10px] font-bold text-muted">{companyName}</div>
            <div className="truncate text-xs font-extrabold text-navy-900">{item.name}</div>
            <div className="my-1"><BarcodeSvg value={item.barcode || item.code} /></div>
            <div className="num text-[10px] font-bold text-ink" dir="ltr">{item.barcode || item.code}</div>
            {showPrice && <div className="num mt-0.5 text-xs font-extrabold text-blue-mid">{fmtNum(item.price)} {sym}</div>}
          </div>
        ))}
      </div>
    </Modal>
  );
}
