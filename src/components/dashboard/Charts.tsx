"use client";

import { fmtCompact, fmtNum } from "@/lib/format";

const NAVY = "#153a77";
const MID = "#7ea6dc";

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  const m = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return m * p;
}

/** مقارنة الإيرادات والمصروفات شهرياً – الأشهر تتدرج من اليمين لليسار بحسب اتجاه القراءة */
export function MonthlyChart({ data, fmt, onSelect }: {
  data: { label: string; revenue: number; expenses: number; profit: number }[];
  fmt: (v: number) => string;
  onSelect?: (i: number) => void;
}) {
  const W = 640, H = 250, padL = 14, padR = 52, padT = 12, padB = 46;
  const max = niceMax(Math.max(...data.flatMap((d) => [d.revenue, d.expenses])));
  const iw = W - padL - padR, ih = H - padT - padB;
  const slot = iw / data.length;
  const bw = Math.min(26, slot / 3);
  const y = (v: number) => padT + ih - (v / max) * ih;
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="مقارنة الإيرادات والمصروفات الشهرية">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={padL} x2={W - padR} y1={y(max * t)} y2={y(max * t)} stroke="#e3e8f1" strokeDasharray={t ? "3 4" : undefined} />
          <text x={W - padR + 6} y={y(max * t) + 4} fontSize="11" fill="#66728a">{fmtCompact(max * t)}</text>
        </g>
      ))}
      {data.map((d, i) => {
        const cx = W - padR - slot * (i + 0.5); // الأول في أقصى اليمين
        return (
          <g key={d.label} className={onSelect ? "cursor-pointer" : ""} onClick={() => onSelect?.(i)}>
            <rect x={cx - slot / 2} y={padT} width={slot} height={ih + 4} fill="transparent" />
            <rect x={cx + 2} y={y(d.revenue)} width={bw} height={Math.max(0, padT + ih - y(d.revenue))} rx="2" fill={NAVY}><title>{`${d.label} – الإيرادات: ${fmt(d.revenue)}`}</title></rect>
            <rect x={cx - bw - 2} y={y(d.expenses)} width={bw} height={Math.max(0, padT + ih - y(d.expenses))} rx="2" fill={MID}><title>{`${d.label} – المصروفات والتكاليف: ${fmt(d.expenses)}`}</title></rect>
            <text x={cx} y={H - 26} fontSize="12" fontWeight="700" fill="#1b2437" textAnchor="middle">{d.label}</text>
            <text x={cx} y={H - 10} fontSize="11" fontWeight="700" fill={d.profit >= 0 ? "#14803c" : "#b42318"} textAnchor="middle">{d.profit >= 0 ? "+" : ""}{fmtCompact(d.profit)}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function DailyChart({ data, fmt }: { data: { date: string; value: number }[]; fmt: (v: number) => string }) {
  const W = 420, H = 230, padL = 6, padR = 44, padT = 12, padB = 34;
  const max = niceMax(Math.max(...data.map((d) => d.value)));
  const iw = W - padL - padR, ih = H - padT - padB;
  const slot = iw / data.length;
  const bw = slot * 0.62;
  const y = (v: number) => padT + ih - (v / max) * ih;
  const avg = data.reduce((s, d) => s + d.value, 0) / data.length;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="المبيعات اليومية آخر 14 يوماً">
      {[0, 0.5, 1].map((t) => (
        <g key={t}>
          <line x1={padL} x2={W - padR} y1={y(max * t)} y2={y(max * t)} stroke="#e3e8f1" strokeDasharray={t ? "3 4" : undefined} />
          <text x={W - padR + 5} y={y(max * t) + 4} fontSize="10.5" fill="#66728a">{fmtCompact(max * t)}</text>
        </g>
      ))}
      <line x1={padL} x2={W - padR} y1={y(avg)} y2={y(avg)} stroke="#14803c" strokeDasharray="5 3" strokeWidth="1.2" />
      {data.map((d, i) => {
        const cx = W - padR - slot * (i + 0.5);
        const last = i === data.length - 1;
        const day = Number(d.date.slice(8));
        const isFri = new Date(`${d.date}T00:00:00Z`).getUTCDay() === 5;
        return (
          <g key={d.date}>
            <rect x={cx - bw / 2} y={y(d.value)} width={bw} height={Math.max(0, padT + ih - y(d.value))} rx="2" fill={last ? "#2a65b5" : NAVY} opacity={isFri ? 0.35 : 1}>
              <title>{`${d.date}${isFri ? " (جمعة – عطلة)" : ""}: ${fmt(d.value)}`}</title>
            </rect>
            <text x={cx} y={H - 14} fontSize="10.5" fontWeight={last ? 800 : 500} fill={last ? "#2a65b5" : "#66728a"} textAnchor="middle">{day}</text>
          </g>
        );
      })}
      <text x={padL + 2} y={y(avg) - 4} fontSize="10" fill="#14803c" fontWeight="700">المتوسط {fmtNum(avg / 1000)} ألف</text>
    </svg>
  );
}
