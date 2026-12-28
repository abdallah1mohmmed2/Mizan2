export interface QuickActionDef {
  id: string;
  label: string;
  category: "مالية" | "مبيعات ومخزون" | "تقارير" | "أدوات";
  href?: string;
  modal?: "journal" | "sale" | "purchase" | "receipt" | "payment";
  color: string;
}

export const QUICK_ACTION_CATALOG: QuickActionDef[] = [
  { id: "simple-entry", label: "قيد بسيط وحوالة", category: "مالية", href: "/transfers", color: "bg-surface text-ink border border-line hover:border-line-strong hover:bg-surface-2" },
  { id: "journal-modal", label: "قيد مركب", category: "مالية", modal: "journal", color: "bg-surface text-ink border border-line hover:border-line-strong hover:bg-surface-2" },
  { id: "sale-modal", label: "فاتورة بيع جديدة", category: "مبيعات ومخزون", modal: "sale", color: "bg-surface text-ink border border-line hover:border-accent/60 hover:bg-surface-2" },
  { id: "purchase-modal", label: "فاتورة شراء جديدة", category: "مبيعات ومخزون", modal: "purchase", color: "bg-surface text-ink border border-line hover:border-line-strong hover:bg-surface-2" },
  { id: "receipt-modal", label: "سند قبض", category: "مالية", modal: "receipt", color: "bg-surface text-ink border border-line hover:border-ok-border hover:bg-surface-2" },
  { id: "payment-modal", label: "سند صرف", category: "مالية", modal: "payment", color: "bg-surface text-ink border border-line hover:border-bad-border hover:bg-surface-2" },
  { id: "pos", label: "نقطة البيع (POS)", category: "مبيعات ومخزون", href: "/pos", color: "bg-accent text-accent-ink border border-accent hover:bg-accent-hover" },
  { id: "metering", label: "مقاس / تمتير جديد", category: "مبيعات ومخزون", href: "/metering", color: "bg-surface text-ink border border-line hover:border-line-strong hover:bg-surface-2" },
  { id: "quotes", label: "عرض سعر / طلبية", category: "مبيعات ومخزون", href: "/quotes", color: "bg-surface text-ink border border-line hover:border-line-strong hover:bg-surface-2" },
  { id: "fx-exchange", label: "صرف عملات", category: "مالية", href: "/transfers?tab=fx", color: "bg-surface text-ink border border-line hover:border-line-strong hover:bg-surface-2" },
  { id: "remittance", label: "حوالة جديدة", category: "مالية", href: "/transfers?tab=remittance", color: "bg-surface text-ink border border-line hover:border-line-strong hover:bg-surface-2" },
  { id: "cash-banks", label: "الصناديق والبنوك", category: "مالية", href: "/cash-banks", color: "bg-surface text-ink border border-line hover:border-line-strong hover:bg-surface-2" },
  { id: "parties", label: "العملاء والموردون", category: "مالية", href: "/parties", color: "bg-surface text-ink border border-line hover:border-line-strong hover:bg-surface-2" },
  { id: "reports", label: "التقارير المالية", category: "تقارير", href: "/reports", color: "bg-surface text-ink border border-line hover:border-line-strong hover:bg-surface-2" },
  { id: "inventory", label: "المخزون والجرد", category: "مبيعات ومخزون", href: "/inventory", color: "bg-surface text-ink border border-line hover:border-line-strong hover:bg-surface-2" },
  { id: "audit-tools", label: "تحديث الأسعار والتدقيق", category: "أدوات", href: "/audit-tools", color: "bg-surface text-ink border border-line hover:border-line-strong hover:bg-surface-2" },
  { id: "payroll", label: "الموظفون والرواتب", category: "أدوات", href: "/payroll", color: "bg-surface text-ink border border-line hover:border-line-strong hover:bg-surface-2" },
  { id: "trash", label: "سلة المحذوفات", category: "أدوات", href: "/trash", color: "bg-surface text-muted border border-line hover:text-ink hover:bg-surface-2" },
];

export const DEFAULT_QUICK_ACTION_IDS: string[] = [
  "sale-modal",
  "purchase-modal",
  "receipt-modal",
  "payment-modal",
  "simple-entry",
  "journal-modal",
  "pos",
  "quotes",
  "metering",
];

export interface MessageTemplate {
  docType: string;
  title: string;
  whatsapp: string;
  sms: string;
}

export const DEFAULT_MESSAGE_TEMPLATES: MessageTemplate[] = [
  { docType: "sale", title: "فاتورة بيع", whatsapp: "مرحباً {name}،\nنرفق لك تفاصيل فاتورة البيع رقم {no} بتاريخ {date} بمبلغ {amount}.\nرصيدك الحالي: {balance}.\nمع تحيات {company}.", sms: "{company}: فاتورة بيع رقم {no} بمبلغ {amount}. رصيدك: {balance}." },
  { docType: "purchase", title: "فاتورة شراء", whatsapp: "مرحباً {name}،\nتم تسجيل فاتورة الشراء رقم {no} بتاريخ {date} بمبلغ {amount}.\n{company}", sms: "{company}: فاتورة شراء رقم {no} بمبلغ {amount}." },
  { docType: "receipt", title: "سند قبض", whatsapp: "شكراً لكم {name}،\nتم استلام مبلغ {amount} بموجب سند قبض رقم {no} بتاريخ {date}.\nرصيدكم المتبقي: {balance}.\n{company}", sms: "{company}: تم استلام {amount} (سند {no}). المتبقي: {balance}." },
  { docType: "payment", title: "سند صرف", whatsapp: "الأخ/ة {name}،\nتم صرف مبلغ {amount} بموجب سند صرف رقم {no} بتاريخ {date}.\n{company}", sms: "{company}: تم صرف {amount} (سند {no})." },
  { docType: "remittance", title: "حوالة مالية", whatsapp: "تم تنفيذ حوالة رقم {no} بمبلغ {amount} بتاريخ {date}.\n{name}\n{company}", sms: "{company}: حوالة {no} بمبلغ {amount}." },
  { docType: "statement", title: "كشف حساب", whatsapp: "مرحباً {name}،\nرصيد حسابكم الحالي حتى تاريخ {date} هو: {balance}.\nمع تحيات {company}.", sms: "{company}: رصيدكم حتى {date} هو {balance}." },
  { docType: "quote", title: "عرض سعر", whatsapp: "مرحباً {name}،\nنقدّم لكم عرض السعر رقم {no} بإجمالي {amount} بتاريخ {date}.\nيسعدنا تواصلكم.\n{company}", sms: "{company}: عرض سعر رقم {no} بمبلغ {amount}." },
  { docType: "order", title: "طلبية", whatsapp: "تم تسجيل طلبيتكم رقم {no} بمبلغ {amount} بتاريخ {date}.\n{company}", sms: "{company}: طلبية {no} بمبلغ {amount}." },
  { docType: "return", title: "مردود مبيعات", whatsapp: "تم تسجيل مردود رقم {no} بمبلغ {amount} لصالح {name}.\n{company}", sms: "{company}: مردود {no} بمبلغ {amount}." },
  { docType: "fx", title: "صرف عملات", whatsapp: "تم تنفيذ عملية صرف عملات رقم {no} بمبلغ {amount} بتاريخ {date}.\n{company}", sms: "{company}: صرف عملات {no} بمبلغ {amount}." },
  { docType: "metering", title: "فاتورة تمتير ومقاسات", whatsapp: "مرحباً {name}،\nإجمالي فاتورة المقاسات رقم {no} بتاريخ {date}: {amount}.\n{company}", sms: "{company}: فاتورة تمتير {no} بمبلغ {amount}." },
  { docType: "reminder", title: "تذكير بسداد رصيد", whatsapp: "تذكير لطيف للأخ/ة {name}:\nيوجد رصيد مستحق بقيمة {balance} حتى تاريخ {date}.\nشاكرين تعاونكم.\n{company}", sms: "{company}: تذكير برصيد مستحق {balance}." },
];

export interface PrintAndBehaviorSettings {
  paperSize: "A4" | "80mm" | "58mm";
  headerColor: string;
  showLogo: boolean;
  showStamp: boolean;
  showSignature: boolean;
  belowCostRule: "block" | "warn" | "none";
  decimals: 0 | 2 | 3;
  voucherSignRight: string;
  voucherSignLeft: string;
  invoiceFooter: string;
  whatsappCountryCode: string;
  whatsappIntro: string;
  whatsappOutro: string;
}

export const DEFAULT_PRINT_SETTINGS: PrintAndBehaviorSettings = {
  paperSize: "A4",
  headerColor: "#0b2554",
  showLogo: true,
  showStamp: true,
  showSignature: true,
  belowCostRule: "warn",
  decimals: 2,
  voucherSignRight: "المستلم",
  voucherSignLeft: "المدير المالي / المحاسب",
  invoiceFooter: "البضاعة المباعة لا تُرد ولا تُستبدل بعد 7 أيام إلا بإحضار الفاتورة الأصلية.",
  whatsappCountryCode: "967",
  whatsappIntro: "تحية طيبة",
  whatsappOutro: "شاكرين ثقتكم وتعاملكم معنا.",
};

export interface ThemeSettings {
  mode: "light" | "dark";
  font: "IBM Plex Sans Arabic" | "Cairo" | "Tajawal" | "Segoe UI" | "system-ui";
  accent: string;
  compact: boolean;
}

export const DEFAULT_THEME_SETTINGS: ThemeSettings = {
  mode: "light",
  font: "IBM Plex Sans Arabic",
  accent: "#2563eb",
  compact: false,
};

export function loadQuickActionIds(): string[] {
  if (typeof window === "undefined") return DEFAULT_QUICK_ACTION_IDS;
  try {
    const raw = window.localStorage.getItem("mizan-quick-actions-9");
    if (!raw) return DEFAULT_QUICK_ACTION_IDS;
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed) && parsed.length === 9 && parsed.every((id) => typeof id === "string")) {
      return parsed;
    }
    return DEFAULT_QUICK_ACTION_IDS;
  } catch {
    return DEFAULT_QUICK_ACTION_IDS;
  }
}

export const QUICK_ACTIONS_EVENT = "mizan-quick-actions-changed";

export function saveQuickActionIds(ids: string[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem("mizan-quick-actions-9", JSON.stringify(ids.slice(0, 9)));
    window.dispatchEvent(new Event(QUICK_ACTIONS_EVENT));
  } catch {
    // Ignore storage quota.
  }
}

export function loadMessageTemplates(): MessageTemplate[] {
  if (typeof window === "undefined") return DEFAULT_MESSAGE_TEMPLATES;
  try {
    const raw = window.localStorage.getItem("mizan-msg-templates");
    if (!raw) return DEFAULT_MESSAGE_TEMPLATES;
    const parsed = JSON.parse(raw) as MessageTemplate[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_MESSAGE_TEMPLATES;
  } catch {
    return DEFAULT_MESSAGE_TEMPLATES;
  }
}

export function saveMessageTemplates(list: MessageTemplate[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem("mizan-msg-templates", JSON.stringify(list));
  } catch {
    // Ignore quota.
  }
}

export function renderMessageTemplate(
  template: string,
  vars: Record<string, string>,
): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key: string) => vars[key] ?? `{${key}}`);
}

export function buildWhatsAppUrl(phone: string, text: string, countryCode = "967"): string {
  const digits = phone.replace(/[^\d]/g, "");
  const full = digits.startsWith(countryCode) || digits.length >= 11 ? digits : `${countryCode}${digits.replace(/^0+/, "")}`;
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
}

export function loadPrintSettings(): PrintAndBehaviorSettings {
  if (typeof window === "undefined") return DEFAULT_PRINT_SETTINGS;
  try {
    const raw = window.localStorage.getItem("mizan-print-settings");
    if (!raw) return DEFAULT_PRINT_SETTINGS;
    return { ...DEFAULT_PRINT_SETTINGS, ...(JSON.parse(raw) as Partial<PrintAndBehaviorSettings>) };
  } catch {
    return DEFAULT_PRINT_SETTINGS;
  }
}

export function savePrintSettings(s: PrintAndBehaviorSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem("mizan-print-settings", JSON.stringify(s));
  } catch {
    // Ignore quota.
  }
}

export function loadThemeSettings(): ThemeSettings {
  if (typeof window === "undefined") return DEFAULT_THEME_SETTINGS;
  try {
    const raw = window.localStorage.getItem("mizan-theme-settings");
    if (!raw) return DEFAULT_THEME_SETTINGS;
    return { ...DEFAULT_THEME_SETTINGS, ...(JSON.parse(raw) as Partial<ThemeSettings>) };
  } catch {
    return DEFAULT_THEME_SETTINGS;
  }
}

export function saveThemeSettings(t: ThemeSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem("mizan-theme-settings", JSON.stringify(t));
  } catch {
    // Ignore quota.
  }
}

function contrastInkForHex(hex: string): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return "#081120";
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (!Number.isFinite(r + g + b)) return "#081120";
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.56 ? "#081120" : "#ffffff";
}

export function applyThemeToDocument(t: ThemeSettings): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const isDark = t.mode === "dark";
  root.classList.toggle("dark", isDark);
  root.classList.toggle("mizan-dark", isDark);
  root.classList.toggle("mizan-light", !isDark);
  root.dataset.theme = isDark ? "dark" : "light";
  root.style.setProperty("--font-sans", `"${t.font}", "IBM Plex Sans Arabic", "Cairo", system-ui, sans-serif`);
  const isDefaultAccent = !t.accent || t.accent === "#82b4ff" || t.accent === "#60a5fa" || t.accent === "#0b2554" || t.accent === "#1e56a8" || t.accent === "#1d4ed8" || t.accent === "#2563eb";
  if (!isDefaultAccent) {
    root.style.setProperty("--c-accent", t.accent);
    root.style.setProperty("--c-accent-hover", t.accent);
    root.style.setProperty("--c-accent-ink", contrastInkForHex(t.accent));
  } else {
    root.style.removeProperty("--c-accent");
    root.style.removeProperty("--c-accent-hover");
    root.style.removeProperty("--c-accent-ink");
  }
  root.style.fontSize = t.compact ? "13px" : "14px";
}
