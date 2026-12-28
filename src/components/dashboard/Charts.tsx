"use client";

import { fmtCompact, fmtNum } from "@/lib/format";

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  const m = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return m * p;
}

/** مقارنة الإيرادات والمصروفات شهرياً — ألوان متجاوبة مع الوضع الداكن والفاتح والطباعة */
export function MonthlyChart({ data, fmt, onSelect }: {
  data: { label: string; revenue: number; expenses: number; profit: number }[];
  fmt: (v: number) => string;
  onSelect?: (i: number) => void;
}) {
  const maxVal = Math.max(0, ...data.flatMap((d) => [d.revenue, d.expenses]));
  if (maxVal <= 0) {
    return (
      <div className="flex h-[220px] flex-col items-center justify-center rounded-lg border border-dashed border-line px-4 text-center">
        <p className="text-[13px] font-medium text-sub">لا توجد إيرادات أو مصروفات مسجّلة خلال العام</p>
        <p className="mt-1 text-xs text-muted">ستظهر مقارنة الأداء الشهري تلقائياً فور ترحيل أول فاتورة أو قيد.</p>
      </div>
    );
  }

  const W = 640, H = 250, padL = 14, padR = 54, padT = 14, padB = 46;
  const max = niceMax(maxVal);
  const iw = W - padL - padR, ih = H - padT - padB;
  const slot = iw / Math.max(1, data.length);
  const bw = Math.min(24, slot / 3);
  const y = (v: number) => padT + ih - (v / max) * ih;
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="مقارنة الإيرادات والمصروفات الشهرية">
      {ticks.map((t) => (
        <g key={t}>
          <line
            x1={padL}
            x2={W - padR}
            y1={y(max * t)}
            y2={y(max * t)}
            stroke="var(--c-chart-grid)"
            strokeDasharray={t ? "3 4" : undefined}
          />
          <text x={W - padR + 8} y={y(max * t) + 4} fontSize="11" fill="var(--c-chart-text)">
            {fmtCompact(max * t)}
          </text>
        </g>
      ))}
      {data.map((d, i) => {
        const cx = W - padR - slot * (i + 0.5);
        return (
          <g key={d.label} className={onSelect ? "cursor-pointer" : ""} onClick={() => onSelect?.(i)}>
            <rect x={cx - slot / 2} y={padT} width={slot} height={ih + 4} fill="transparent" />
            <rect x={cx + 2} y={y(d.revenue)} width={bw} height={Math.max(0, padT + ih - y(d.revenue))} rx="3" fill="var(--c-chart-rev)">
              <title>{`${d.label} – الإيرادات: ${fmt(d.revenue)}`}</title>
            </rect>
            <rect x={cx - bw - 2} y={y(d.expenses)} width={bw} height={Math.max(0, padT + ih - y(d.expenses))} rx="3" fill="var(--c-chart-exp)">
              <title>{`${d.label} – المصروفات والتكاليف: ${fmt(d.expenses)}`}</title>
            </rect>
            <text x={cx} y={H - 26} fontSize="11.5" fontWeight="600" fill="var(--c-chart-label)" textAnchor="middle">
              {d.label}
            </text>
            <text x={cx} y={H - 10} fontSize="10.5" fontWeight="600" fill={d.profit >= 0 ? "var(--c-ok)" : "var(--c-bad)"} textAnchor="middle">
              {d.profit >= 0 ? "+" : ""}{fmtCompact(d.profit)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function DailyChart({ data, fmt }: { data: { date: string; value: number }[]; fmt: (v: number) => string }) {
  const maxVal = Math.max(0, ...data.map((d) => d.value));
  if (maxVal <= 0) {
    return (
      <div className="flex h-[178px] flex-col items-center justify-center rounded-lg border border-dashed border-line px-4 text-center">
        <p className="text-[13px] font-medium text-sub">لا توجد مبيعات في آخر 14 يوماً</p>
        <p className="mt-1 text-xs text-muted">تظهر حركة المبيعات اليومية بعد تسجيل فواتير البيع.</p>
      </div>
    );
  }

  const W = 420, H = 224, padL = 6, padR = 46, padT = 14, padB = 34;
  const max = niceMax(maxVal);
  const iw = W - padL - padR, ih = H - padT - padB;
  const slot = iw / Math.max(1, data.length);
  const bw = slot * 0.6;
  const y = (v: number) => padT + ih - (v / max) * ih;
  const avg = data.length ? data.reduce((s, d) => s + d.value, 0) / data.length : 0;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="المبيعات اليومية آخر 14 يوماً">
      {[0, 0.5, 1].map((t) => (
        <g key={t}>
          <line
            x1={padL}
            x2={W - padR}
            y1={y(max * t)}
            y2={y(max * t)}
            stroke="var(--c-chart-grid)"
            strokeDasharray={t ? "3 4" : undefined}
          />
          <text x={W - padR + 6} y={y(max * t) + 4} fontSize="10.5" fill="var(--c-chart-text)">
            {fmtCompact(max * t)}
          </text>
        </g>
      ))}
      <line x1={padL} x2={W - padR} y1={y(avg)} y2={y(avg)} stroke="var(--c-chart-avg)" strokeDasharray="4 4" strokeWidth="1.25" />
      {data.map((d, i) => {
        const cx = W - padR - slot * (i + 0.5);
        const last = i === data.length - 1;
        const day = Number(d.date.slice(8));
        const isFri = new Date(`${d.date}T00:00:00Z`).getUTCDay() === 5;
        return (
          <g key={d.date}>
            <rect
              x={cx - bw / 2}
              y={y(d.value)}
              width={bw}
              height={Math.max(0, padT + ih - y(d.value))}
              rx="3"
              fill={last ? "var(--c-chart-rev)" : "var(--c-chart-exp)"}
              opacity={isFri ? 0.35 : last ? 1 : 0.88}
            >
              <title>{`${d.date}${isFri ? " (جمعة – عطلة)" : ""}: ${fmt(d.value)}`}</title>
            </rect>
            <text
              x={cx}
              y={H - 14}
              fontSize="10.5"
              fontWeight={last ? 700 : 500}
              fill={last ? "var(--c-accent)" : "var(--c-chart-text)"}
              textAnchor="middle"
            >
              {day}
            </text>
          </g>
        );
      })}
      <text x={W - padR - 4} y={Math.max(padT + 10, y(avg) - 6)} fontSize="10" fill="var(--c-chart-avg)" fontWeight="600" textAnchor="start">
        المتوسط {avg >= 1000 ? `${fmtNum(avg / 1000, 1)} ألف` : fmtNum(avg)}
      </text>
    </svg>
  );
}
