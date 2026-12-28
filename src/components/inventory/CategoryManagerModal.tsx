"use client";

import { useMemo, useState } from "react";
import { Plus, Tags, Trash2, Wallet } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, ErrorList, Field, Modal, inputCls } from "@/components/ui/ui";
import {
  defaultFundName,
  findExistingCategoryFund,
  nextCashAccountCode,
} from "@/lib/category-funds";
import {
  addCategoryToCatalog,
  loadCategoryFunds,
  removeCategoryFromCatalog,
  saveCategoryFunds,
  setCategoryFund,
  type ItemExtendedMeta,
} from "@/lib/items-pos-store";
import type { Account, Item } from "@/lib/demo-data";

export function CategoryManagerModal({
  companyId,
  activityId,
  fallbackCategories,
  categories,
  items,
  itemMeta,
  onChange,
  onClose,
}: {
  companyId: string;
  activityId?: string;
  fallbackCategories?: string[];
  categories: string[];
  items: Item[];
  itemMeta: Record<string, ItemExtendedMeta>;
  onChange: (next: string[]) => void;
  onClose: () => void;
}) {
  const { accounts, company, addAccount, addAccountsBatch, toast } = useApp();
  const [newName, setNewName] = useState("");
  const [autoCreateFund, setAutoCreateFund] = useState(true);
  const [fundMap, setFundMap] = useState<Record<string, string>>(() => loadCategoryFunds(companyId, activityId));
  const [errors, setErrors] = useState<string[]>([]);

  const cashAccounts = useMemo(
    () =>
      accounts.filter(
        (a) => a.leaf && a.active !== false && a.role === "cash" && (!a.cur || a.cur === company.baseCurrency),
      ),
    [accounts, company.baseCurrency],
  );

  const countInCategory = (cat: string) =>
    items.filter((it) => (itemMeta[it.code]?.category ?? "").trim() === cat).length;

  const missingCategories = useMemo(
    () => categories.filter((cat) => !findExistingCategoryFund(cat, accounts, fundMap, company.baseCurrency)),
    [categories, accounts, fundMap, company.baseCurrency],
  );

  const createAndLinkFundForCategory = (cat: string) => {
    const existing = findExistingCategoryFund(cat, accounts, fundMap, company.baseCurrency);
    if (existing) {
      const next = setCategoryFund(companyId, cat, existing.code, activityId);
      setFundMap(next);
      toast("info", "تم ربط الصنف بالصندوق الموجود", `${cat} ← ${existing.name}`);
      return;
    }
    const code = nextCashAccountCode(accounts);
    const name = defaultFundName(cat);
    const res = addAccount({
      code,
      name,
      type: "asset",
      parent: "11",
      leaf: true,
      role: "cash",
      cur: company.baseCurrency,
      active: true,
    });
    if (!res.ok) {
      setErrors([res.error ?? "تعذر إنشاء صندوق للفئة."]);
      return;
    }
    const next = setCategoryFund(companyId, cat, code, activityId);
    setFundMap(next);
    setErrors([]);
    toast("success", "تم إنشاء وربط الصندوق", `${name} (${code})`);
  };

  const handleCreateAllMissingFunds = () => {
    if (!missingCategories.length) return;
    const simulated: Account[] = [...accounts];
    const toAdd: Account[] = [];
    const nextMap: Record<string, string> = { ...fundMap };

    for (const cat of missingCategories) {
      const existing = findExistingCategoryFund(cat, simulated, nextMap, company.baseCurrency);
      if (existing) {
        nextMap[cat] = existing.code;
        continue;
      }
      const code = nextCashAccountCode(simulated);
      const acc: Account = {
        code,
        name: defaultFundName(cat),
        type: "asset",
        parent: "11",
        leaf: true,
        role: "cash",
        cur: company.baseCurrency,
        active: true,
      };
      simulated.push(acc);
      toAdd.push(acc);
      nextMap[cat] = code;
    }

    if (toAdd.length > 0) {
      const res = addAccountsBatch(toAdd);
      if (!res.ok) {
        setErrors([res.error ?? "تعذر إنشاء الصناديق."]);
        return;
      }
    }
    saveCategoryFunds(companyId, nextMap, activityId);
    setFundMap(nextMap);
    setErrors([]);
    toast("success", "تم ربط كل الفئات بصناديقها", `أُنشئ ${toAdd.length} صندوق نقدي جديد.`);
  };

  const handleAdd = () => {
    const res = addCategoryToCatalog(companyId, newName, activityId, fallbackCategories);
    if (!res.ok) {
      setErrors([res.error]);
      return;
    }
    if (autoCreateFund) {
      createAndLinkFundForCategory(res.added);
    }
    setErrors([]);
    setNewName("");
    onChange(res.list);
  };

  const handleRemove = (cat: string) => {
    const res = removeCategoryFromCatalog(companyId, cat, activityId, fallbackCategories);
    if (!res.ok) {
      setErrors([res.error]);
      return;
    }
    setErrors([]);
    onChange(res.list);
  };

  return (
    <Modal
      title="إدارة فئات الأصناف وصناديقها"
      subtitle="كل فئة ترتبط بصندوق نقدي مستقل باسمها لمعرفة مداخيل كل صندوق يومياً"
      size="md"
      onClose={onClose}
      footer={<Btn variant="primary" onClick={onClose}>تم</Btn>}
    >
      <div className="space-y-4">
        <ErrorList errors={errors} />

        <div className="space-y-2 rounded-lg border border-line bg-surface-2/40 p-3">
          <div className="flex items-end gap-2">
            <Field label="إضافة فئة جديدة" className="flex-1">
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAdd();
                  }
                }}
                placeholder="مثال: ألبان وأجبان"
                className={inputCls}
              />
            </Field>
            <Btn variant="primary" onClick={handleAdd} className="h-9 shrink-0">
              <Plus size={15} /> إضافة
            </Btn>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <label className="flex cursor-pointer items-center gap-2 text-muted">
              <input
                type="checkbox"
                checked={autoCreateFund}
                onChange={(e) => setAutoCreateFund(e.target.checked)}
              />
              <span>إنشاء صندوق نقدي باسم الفئة تلقائياً</span>
            </label>
            {missingCategories.length > 0 && (
              <Btn size="sm" variant="outline" onClick={handleCreateAllMissingFunds}>
                <Wallet size={13} /> إنشاء وربط صناديق ({missingCategories.length})
              </Btn>
            )}
          </div>
        </div>

        <div className="scroll-thin max-h-80 divide-y divide-line overflow-y-auto rounded-lg border border-line bg-surface">
          {categories.map((cat) => {
            const count = countInCategory(cat);
            const linked = findExistingCategoryFund(cat, accounts, fundMap, company.baseCurrency);
            const selectedCode = fundMap[cat] ?? linked?.code ?? "";
            return (
              <div key={cat} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs">
                <div className="flex min-w-0 items-center gap-2">
                  <Tags size={14} className="shrink-0 text-accent" />
                  <span className="truncate font-bold text-ink">{cat}</span>
                  <Badge tone={count > 0 ? "blue" : "gray"}>{count} صنف</Badge>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={selectedCode}
                    onChange={(e) => {
                      const next = setCategoryFund(companyId, cat, e.target.value, activityId);
                      setFundMap(next);
                    }}
                    aria-label={`صندوق فئة ${cat}`}
                    className="h-8 min-w-[155px] rounded-md border border-line bg-surface px-2 text-xs font-semibold text-ink"
                  >
                    <option value="">غير مربوط (تلقائي عند البيع)</option>
                    {cashAccounts.map((acc) => (
                      <option key={acc.code} value={acc.code}>
                        {acc.code} – {acc.name}
                      </option>
                    ))}
                  </select>

                  {!linked && (
                    <button
                      type="button"
                      onClick={() => createAndLinkFundForCategory(cat)}
                      title={`إنشاء صندوق باسم ${cat}`}
                      aria-label={`إنشاء صندوق لفئة ${cat}`}
                      className="inline-flex h-8 items-center gap-1 rounded-md border border-accent/40 bg-blue-soft/40 px-2 text-[11px] font-bold text-accent hover:bg-blue-soft"
                    >
                      <Wallet size={12} /> إنشاء صندوق
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleRemove(cat)}
                    disabled={categories.length <= 1}
                    title={`حذف فئة ${cat}`}
                    aria-label={`حذف فئة ${cat}`}
                    className="grid h-8 w-8 shrink-0 place-items-center rounded text-bad hover:bg-bad-soft disabled:opacity-35"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}
