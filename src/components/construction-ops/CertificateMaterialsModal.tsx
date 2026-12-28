"use client";

import { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Btn, Field, Modal, inputCls } from "@/components/ui/ui";
import type { Item } from "@/lib/demo-data";
import { round2 } from "@/lib/format";
import { computeCertificateMaterialTotal, type ProgressMaterialLine } from "@/lib/sector-deep-links";

interface MaterialDraftRow {
  id: string;
  itemCode: string;
  name: string;
  qty: string;
  unitCost: string;
}

export function CertificateMaterialsModal({
  certNo,
  projectName,
  items,
  money,
  onClose,
  onConfirm,
}: {
  certNo: string;
  projectName: string;
  items: Item[];
  money: (n: number) => string;
  onClose: () => void;
  onConfirm: (materials: ProgressMaterialLine[], totalCost: number) => void;
}) {
  const activeItems = useMemo(() => items.filter((i) => i.active !== false), [items]);
  const [rows, setRows] = useState<MaterialDraftRow[]>(() => {
    const first = activeItems[0];
    return [
      {
        id: "r1",
        itemCode: first?.code ?? "",
        name: first?.name ?? "",
        qty: "1",
        unitCost: first ? String(round2(first.cost || 0)) : "",
      },
    ];
  });

  const parsedLines = useMemo<ProgressMaterialLine[]>(
    () =>
      rows
        .map((r) => ({
          name: r.name.trim() || r.itemCode || "خامة",
          qty: Number(r.qty) || 0,
          unitCost: Number(r.unitCost) || 0,
        }))
        .filter((l) => l.qty > 0 && l.unitCost > 0),
    [rows],
  );
  const totalCost = useMemo(() => computeCertificateMaterialTotal(parsedLines), [parsedLines]);

  const updateRow = (id: string, patch: Partial<MaterialDraftRow>) =>
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  const pickItem = (id: string, code: string) => {
    const found = activeItems.find((i) => i.code === code);
    if (!found) {
      updateRow(id, { itemCode: "" });
      return;
    }
    updateRow(id, {
      itemCode: found.code,
      name: found.name,
      unitCost: String(round2(found.cost || 0)),
    });
  };

  return (
    <Modal
      onClose={onClose}
      title={`خصم خامات فعلية — مستخلص ${certNo}`}
      subtitle={`المشروع: ${projectName} · يُرحّل قيد (5101 / 1131) بالتكلفة الفعلية للأصناف`}
      size="lg"
      footer={
        <>
          <Btn onClick={onClose}>إلغاء</Btn>
          <Btn
            variant="primary"
            disabled={parsedLines.length === 0}
            onClick={() => onConfirm(parsedLines, totalCost)}
          >
            ترحيل خصم الخامات ({money(totalCost)})
          </Btn>
        </>
      }
    >
      <div className="space-y-3 text-xs">
        {rows.map((r) => (
          <div key={r.id} className="grid grid-cols-1 gap-2 rounded-xl border border-line bg-surface-2/40 p-2.5 sm:grid-cols-12 sm:items-end">
            <div className="sm:col-span-5">
              <Field label="الصنف من المخزون">
                {activeItems.length > 0 ? (
                  <select
                    value={r.itemCode}
                    onChange={(e) => pickItem(r.id, e.target.value)}
                    className={inputCls}
                  >
                    <option value="">إدخال يدوي…</option>
                    {activeItems.map((it) => (
                      <option key={it.code} value={it.code}>
                        {it.name} — تكلفة {round2(it.cost || 0)} / {it.unit}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={r.name}
                    onChange={(e) => updateRow(r.id, { name: e.target.value })}
                    placeholder="اسم الخامة (مثال: إسمنت بورتلاند)"
                    className={inputCls}
                  />
                )}
              </Field>
            </div>
            {activeItems.length > 0 && !r.itemCode && (
              <div className="sm:col-span-3">
                <Field label="البيان">
                  <input
                    value={r.name}
                    onChange={(e) => updateRow(r.id, { name: e.target.value })}
                    placeholder="اسم الخامة"
                    className={inputCls}
                  />
                </Field>
              </div>
            )}
            <div className={activeItems.length > 0 && !r.itemCode ? "sm:col-span-1" : "sm:col-span-3"}>
              <Field label="الكمية">
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={r.qty}
                  onChange={(e) => updateRow(r.id, { qty: e.target.value })}
                  className={`${inputCls} num font-bold`}
                />
              </Field>
            </div>
            <div className={activeItems.length > 0 && !r.itemCode ? "sm:col-span-2" : "sm:col-span-3"}>
              <Field label="تكلفة الوحدة الفعلية">
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={r.unitCost}
                  onChange={(e) => updateRow(r.id, { unitCost: e.target.value })}
                  className={`${inputCls} num font-bold`}
                />
              </Field>
            </div>
            <div className="flex justify-end sm:col-span-1">
              <button
                type="button"
                aria-label="حذف سطر"
                disabled={rows.length === 1}
                onClick={() => setRows((prev) => prev.filter((x) => x.id !== r.id))}
                className="grid h-9 w-9 place-items-center rounded-lg border border-line text-rose-600 hover:bg-rose-50 disabled:opacity-30"
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        ))}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <Btn
            size="sm"
            variant="secondary"
            onClick={() =>
              setRows((prev) => [
                ...prev,
                { id: `r-${Date.now()}`, itemCode: "", name: "", qty: "1", unitCost: "" },
              ])
            }
          >
            <Plus size={14} /> إضافة خامة أخرى
          </Btn>
          <div className="rounded-xl bg-emerald-50 px-3 py-1.5 font-extrabold text-emerald-800 border border-emerald-200">
            إجمالي التكلفة الفعلية للخامات: <span className="num">{money(totalCost)}</span>
          </div>
        </div>
      </div>
    </Modal>
  );
}
