"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/ui";
import {
  FDI_LOWER_LEFT,
  FDI_LOWER_RIGHT,
  FDI_UPPER_LEFT,
  FDI_UPPER_RIGHT,
  TOOTH_CONDITION_META,
  type ToothCondition,
} from "@/lib/clinic-emr";
import {
  FDI_PEDIATRIC_LOWER_LEFT,
  FDI_PEDIATRIC_LOWER_RIGHT,
  FDI_PEDIATRIC_UPPER_LEFT,
  FDI_PEDIATRIC_UPPER_RIGHT,
  TOOTH_SURFACE_LABELS,
  checkDentalLabReadiness,
  type ToothSurface,
} from "@/lib/medical-pro-suite";

interface Props {
  teeth: Record<string, ToothCondition>;
  onChange: (next: Record<string, ToothCondition>) => void;
  dentalLabOrders?: Array<{ id: string; title: string; status: string }>;
}

const CONDITIONS: ToothCondition[] = [
  "healthy",
  "caries",
  "filling",
  "rct",
  "crown",
  "extraction",
  "implant",
];

const SURFACES: ToothSurface[] = ["M", "D", "O", "B", "L"];

export function DentalChartPicker({ teeth, onChange, dentalLabOrders = [] }: Props) {
  const [brush, setBrush] = useState<ToothCondition>("caries");
  const [dentition, setDentition] = useState<"adult" | "pediatric">("adult");
  const [selectedTooth, setSelectedTooth] = useState<string | null>(null);
  const [surfacesMap, setSurfacesMap] = useState<Record<string, ToothSurface[]>>({});

  const handleToothClick = (num: number) => {
    const key = String(num);
    setSelectedTooth(key);
    const next = { ...teeth };
    if (brush === "healthy") {
      delete next[key];
      setSurfacesMap((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
    } else {
      next[key] = next[key] === brush ? "healthy" : brush;
      if (next[key] === "healthy") delete next[key];
    }
    onChange(next);
  };

  const toggleSurface = (toothKey: string, surface: ToothSurface) => {
    setSurfacesMap((prev) => {
      const cur = prev[toothKey] ?? [];
      const next = cur.includes(surface) ? cur.filter((s) => s !== surface) : [...cur, surface];
      return { ...prev, [toothKey]: next };
    });
  };

  const renderArch = (label: string, right: number[], left: number[]) => (
    <div className="space-y-1.5">
      <div className="text-[10px] font-bold text-muted">{label}</div>
      <div className="overflow-x-auto pb-1">
        <div className="flex min-w-max items-center justify-center gap-1" dir="ltr">
          {[...right, -1, ...left].map((num, idx) => {
            if (num === -1) return <div key={`sep-${idx}`} className="mx-1 h-8 w-px bg-slate-300" />;
            const key = String(num);
            const cond = teeth[key] ?? "healthy";
            const toothSurfaces = surfacesMap[key] ?? [];
            return (
              <button
                key={num}
                type="button"
                onClick={() => handleToothClick(num)}
                title={`سن ${num} — ${TOOTH_CONDITION_META[cond].labelAr}${toothSurfaces.length ? ` (${toothSurfaces.join("")})` : ""}`}
                className={`flex h-12 min-w-[40px] flex-col items-center justify-center rounded-lg border px-1 text-[10px] font-extrabold transition hover:scale-105 ${
                  selectedTooth === key ? "ring-2 ring-cyan-600 " : ""
                }${TOOTH_CONDITION_META[cond].chipClass}`}
              >
                <span className="num leading-none">{num}</span>
                {cond !== "healthy" && (
                  <span className="mt-0.5 whitespace-nowrap text-[8px] leading-none opacity-90">
                    {TOOTH_CONDITION_META[cond].labelAr.split("/")[0].split(" ")[0]}
                  </span>
                )}
                {toothSurfaces.length > 0 && (
                  <span className="mt-0.5 font-mono text-[8px] leading-none text-cyan-900">
                    {toothSurfaces.join("")}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  const affected = Object.entries(teeth);
  const upperR = dentition === "adult" ? FDI_UPPER_RIGHT : FDI_PEDIATRIC_UPPER_RIGHT;
  const upperL = dentition === "adult" ? FDI_UPPER_LEFT : FDI_PEDIATRIC_UPPER_LEFT;
  const lowerR = dentition === "adult" ? FDI_LOWER_RIGHT : FDI_PEDIATRIC_LOWER_RIGHT;
  const lowerL = dentition === "adult" ? FDI_LOWER_LEFT : FDI_PEDIATRIC_LOWER_LEFT;

  return (
    <div className="space-y-3 rounded-2xl border border-cyan-200 bg-cyan-50/40 p-3.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-extrabold text-cyan-900">
          مخطط الأسنان التفاعلي ({dentition === "adult" ? "البالغين — 32 سناً" : "أسنان الأطفال اللبنية — 20 سناً"})
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-cyan-200 bg-white p-0.5 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => setDentition("adult")}
            className={`rounded-md px-2.5 py-1 ${dentition === "adult" ? "bg-cyan-700 text-white" : "text-sub"}`}
          >
            البالغين (32)
          </button>
          <button
            type="button"
            onClick={() => setDentition("pediatric")}
            className={`rounded-md px-2.5 py-1 ${dentition === "pediatric" ? "bg-cyan-700 text-white" : "text-sub"}`}
          >
            الأطفال اللبنية (20)
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {CONDITIONS.map((c) => {
          const m = TOOTH_CONDITION_META[c];
          const active = brush === c;
          return (
            <button
              key={c}
              type="button"
              onClick={() => setBrush(c)}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                active ? "ring-2 ring-blue-500 " + m.chipClass : m.chipClass + " opacity-80"
              }`}
            >
              {m.labelAr}
            </button>
          );
        })}
      </div>

      <div className="space-y-2.5 rounded-xl border border-line bg-white p-3">
        {renderArch(
          dentition === "adult" ? "الفك العلوي (Upper: 18–11 | 21–28)" : "الفك العلوي اللبني (55–51 | 61–65)",
          upperR,
          upperL,
        )}
        <div className="border-t border-dashed border-slate-200" />
        {renderArch(
          dentition === "adult" ? "الفك السفلي (Lower: 48–41 | 31–38)" : "الفك السفلي اللبني (85–81 | 71–75)",
          lowerR,
          lowerL,
        )}
      </div>

      {selectedTooth && teeth[selectedTooth] && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-cyan-200 bg-white px-3 py-2">
          <span className="text-[11px] font-extrabold text-cyan-900">
            أسطح السن #{selectedTooth}:
          </span>
          {SURFACES.map((s) => {
            const on = (surfacesMap[selectedTooth] ?? []).includes(s);
            return (
              <button
                key={s}
                type="button"
                onClick={() => toggleSurface(selectedTooth, s)}
                className={`rounded-md border px-2 py-0.5 text-[11px] font-bold transition ${
                  on ? "border-cyan-700 bg-cyan-700 text-white" : "border-line bg-slate-50 text-ink hover:border-cyan-400"
                }`}
              >
                {TOOTH_SURFACE_LABELS[s]}
              </button>
            );
          })}
        </div>
      )}

      {affected.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-[11px] font-bold text-sub">الأسنان المسجّلة ({affected.length}):</span>
          {affected.map(([num, cond]) => {
            const s = (surfacesMap[num] ?? []).join("");
            return (
              <Badge key={num} tone={TOOTH_CONDITION_META[cond].badgeTone}>
                #{num}{s ? ` (${s})` : ""}: {TOOTH_CONDITION_META[cond].labelAr}
              </Badge>
            );
          })}
        </div>
      )}

      {dentalLabOrders.length > 0 && (
        <div className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50/70 p-2.5">
          <div className="text-[11px] font-extrabold text-amber-900">تتبع وصول التركيبات من معمل الأسنان قبل الموعد</div>
          {dentalLabOrders.map((ord) => {
            const chk = checkDentalLabReadiness(ord.status);
            return (
              <div key={ord.id} className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-bold text-ink">{ord.title}</span>
                <Badge tone={chk.tone}>{chk.labelAr}</Badge>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
