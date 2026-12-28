import type { Item } from "./demo-data";
import type { ItemExtendedMeta } from "./items-pos-store";

/**
 * Legacy untagged items (created before strict per-activity isolation or demo general-trade items)
 * are strictly confined to general_trade so they NEVER leak into any other business activity.
 */
export const LEGACY_DEFAULT_ACTIVITY_ID = "general_trade";

/** Normalizes an activity identifier; falls back to general_trade when empty. */
export function normalizeActivityId(activityId?: string | null): string {
  const clean = (activityId ?? "").trim();
  return clean || LEGACY_DEFAULT_ACTIVITY_ID;
}

/** Resolves the owning activity for an item (item.activityId -> meta.activityId -> general_trade). */
export function resolveItemActivityId(
  item: Pick<Item, "activityId">,
  meta?: Pick<ItemExtendedMeta, "activityId">,
): string {
  const itemAct = (item.activityId ?? "").trim();
  if (itemAct) return itemAct;
  const metaAct = (meta?.activityId ?? "").trim();
  if (metaAct) return metaAct;
  return LEGACY_DEFAULT_ACTIVITY_ID;
}

/** Strictly checks whether an item belongs to the given active business activity. */
export function isItemInActivity(
  item: Pick<Item, "activityId">,
  meta: Pick<ItemExtendedMeta, "activityId"> | undefined,
  activityId: string,
): boolean {
  return resolveItemActivityId(item, meta) === normalizeActivityId(activityId);
}

/** Returns ONLY the items strictly owned by the given business activity. */
export function filterItemsByActivity<T extends Pick<Item, "code" | "activityId">>(
  items: T[],
  itemMeta: Record<string, ItemExtendedMeta>,
  activityId: string,
): T[] {
  const target = normalizeActivityId(activityId);
  return items.filter((item) => resolveItemActivityId(item, itemMeta[item.code]) === target);
}

/** Counts items that belong to OTHER activities and are hidden by isolation. */
export function countHiddenOtherActivityItems(
  items: Pick<Item, "code" | "activityId">[],
  itemMeta: Record<string, ItemExtendedMeta>,
  activityId: string,
): number {
  const target = normalizeActivityId(activityId);
  let hidden = 0;
  for (const item of items) {
    if (resolveItemActivityId(item, itemMeta[item.code]) !== target) hidden += 1;
  }
  return hidden;
}

/** Builds an isolated localStorage key scoped to both company workspace and business activity. */
export function activityStorageKey(prefix: string, companyId: string, activityId?: string | null): string {
  const cleanAct = (activityId ?? "").trim();
  return cleanAct ? `${prefix}:${companyId}:${cleanAct}` : `${prefix}:${companyId}`;
}

/** Returns an itemMeta subset restricted to items present in the given scoped list. */
export function filterItemMetaForItems(
  itemMeta: Record<string, ItemExtendedMeta>,
  scopedItems: Pick<Item, "code">[],
): Record<string, ItemExtendedMeta> {
  const allowed = new Set(scopedItems.map((i) => i.code));
  const out: Record<string, ItemExtendedMeta> = {};
  for (const [code, meta] of Object.entries(itemMeta)) {
    if (allowed.has(code)) out[code] = meta;
  }
  return out;
}

export const ACTIVITY_SCOPE_SEP = "__act__";

/**
 * Returns the isolated database/storage scope ID for a (companyId, activityId) pair.
 * Legacy `general_trade` retains the bare `companyId` so existing workspaces never lose data;
 * every other activity gets its own physically separate IndexedDB snapshot, localStorage keys,
 * and SQLite `.db` binary.
 */
export function activityDbScopeId(companyId: string, activityId?: string | null): string {
  const parsed = parseActivityDbScopeId(companyId);
  const base = parsed.companyId || "primary";
  const act = normalizeActivityId(activityId);
  return act === LEGACY_DEFAULT_ACTIVITY_ID ? base : `${base}${ACTIVITY_SCOPE_SEP}${act}`;
}

/** Splits a database scope ID back into its owning real company ID and activity ID. */
export function parseActivityDbScopeId(scopeId: string): { companyId: string; activityId: string } {
  const clean = (scopeId || "primary").trim();
  const idx = clean.indexOf(ACTIVITY_SCOPE_SEP);
  if (idx < 0) return { companyId: clean || "primary", activityId: LEGACY_DEFAULT_ACTIVITY_ID };
  const companyId = clean.slice(0, idx).trim() || "primary";
  const activityId = normalizeActivityId(clean.slice(idx + ACTIVITY_SCOPE_SEP.length));
  return { companyId, activityId };
}

/** Safe, deterministic SQLite filename for a single activity database export. */
export function activitySqliteFilename(companyId: string, activityId?: string | null): string {
  const base = parseActivityDbScopeId(companyId).companyId.replace(/[^a-zA-Z0-9_-]/g, "");
  const act = normalizeActivityId(activityId).replace(/[^a-zA-Z0-9_-]/g, "");
  return !base || base === "primary" ? `mizan_${act}.db` : `mizan_${base}_${act}.db`;
}

function scopesRegistryKey(companyId: string): string {
  const base = parseActivityDbScopeId(companyId).companyId;
  return `mizan-activity-dbs:${base}`;
}

/** Lists all activity IDs that have an initialized isolated database inside a company. */
export function loadActivityScopesRegistry(companyId: string): string[] {
  if (typeof window === "undefined") return [LEGACY_DEFAULT_ACTIVITY_ID];
  try {
    const raw = window.localStorage.getItem(scopesRegistryKey(companyId));
    const parsed = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string" && x.trim().length > 0)
      : [];
    return Array.from(new Set([LEGACY_DEFAULT_ACTIVITY_ID, ...list]));
  } catch {
    return [LEGACY_DEFAULT_ACTIVITY_ID];
  }
}

/** Records an activity ID as having an isolated database inside a company. */
export function registerActivityScope(companyId: string, activityId: string): string[] {
  const cleanAct = normalizeActivityId(activityId);
  const current = loadActivityScopesRegistry(companyId);
  const next = Array.from(new Set([...current, cleanAct]));
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(scopesRegistryKey(companyId), JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

