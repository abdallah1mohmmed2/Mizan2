"use client";

import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Coins,
  FileSpreadsheet,
  Landmark,
  Package,
  Ruler,
  Send,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Store,
  Trash2,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { QUICK_ACTION_CATALOG, type QuickActionDef } from "@/lib/app-prefs";

interface IsoTheme {
  icon: LucideIcon;
  pill: string;
  gradient: string;
  edgeColor: string;
  glowColor: string;
  hoverGlow: string;
  iconBg: string;
  iconShadow: string;
  hero?: boolean;
}

const ISO_THEMES: Record<string, IsoTheme> = {
  // الصف الأول: مبيعات (أزرق) · مشتريات (بنفسجي نيلي) · قبض (أخضر زمردي)
  "sale-modal": {
    icon: ShoppingCart,
    pill: "مبيعات",
    gradient: "linear-gradient(145deg, #3b82f6 0%, #2563eb 52%, #1d4ed8 100%)",
    edgeColor: "#1e40af",
    glowColor: "rgba(37, 99, 235, 0.38)",
    hoverGlow: "rgba(37, 99, 235, 0.56)",
    iconBg: "linear-gradient(145deg, rgba(255,255,255,0.42), rgba(147,197,253,0.22))",
    iconShadow: "0 14px 26px -8px rgba(37, 99, 235, 0.48), inset 0 1px 1px rgba(255,255,255,0.85)",
  },
  "purchase-modal": {
    icon: ShoppingBag,
    pill: "مشتريات",
    gradient: "linear-gradient(145deg, #818cf8 0%, #6366f1 52%, #4f46e5 100%)",
    edgeColor: "#3730a3",
    glowColor: "rgba(99, 102, 241, 0.38)",
    hoverGlow: "rgba(99, 102, 241, 0.56)",
    iconBg: "linear-gradient(145deg, rgba(255,255,255,0.42), rgba(199,210,254,0.22))",
    iconShadow: "0 14px 26px -8px rgba(79, 70, 229, 0.48), inset 0 1px 1px rgba(255,255,255,0.85)",
  },
  "receipt-modal": {
    icon: ArrowDownLeft,
    pill: "قبض",
    gradient: "linear-gradient(145deg, #34d399 0%, #10b981 52%, #059669 100%)",
    edgeColor: "#047857",
    glowColor: "rgba(16, 185, 129, 0.36)",
    hoverGlow: "rgba(16, 185, 129, 0.54)",
    iconBg: "linear-gradient(145deg, rgba(255,255,255,0.44), rgba(167,243,208,0.24))",
    iconShadow: "0 14px 26px -8px rgba(5, 150, 105, 0.46), inset 0 1px 1px rgba(255,255,255,0.85)",
  },

  // الصف الثاني: صرف (أحمر مرجاني) · حوالات (تركوازي) · قيود (بنفسجي)
  "payment-modal": {
    icon: ArrowUpRight,
    pill: "صرف",
    gradient: "linear-gradient(145deg, #fb7185 0%, #f43f5e 52%, #e11d48 100%)",
    edgeColor: "#be123c",
    glowColor: "rgba(244, 63, 94, 0.36)",
    hoverGlow: "rgba(244, 63, 94, 0.56)",
    iconBg: "linear-gradient(145deg, rgba(255,255,255,0.42), rgba(254,205,211,0.22))",
    iconShadow: "0 14px 26px -8px rgba(225, 29, 72, 0.46), inset 0 1px 1px rgba(255,255,255,0.85)",
  },
  "simple-entry": {
    icon: ArrowLeftRight,
    pill: "حوالات",
    gradient: "linear-gradient(145deg, #2dd4bf 0%, #14b8a6 52%, #0d9488 100%)",
    edgeColor: "#0f766e",
    glowColor: "rgba(20, 184, 166, 0.36)",
    hoverGlow: "rgba(20, 184, 166, 0.54)",
    iconBg: "linear-gradient(145deg, rgba(255,255,255,0.44), rgba(153,246,228,0.24))",
    iconShadow: "0 14px 26px -8px rgba(13, 148, 136, 0.46), inset 0 1px 1px rgba(255,255,255,0.85)",
  },
  "journal-modal": {
    icon: BookOpen,
    pill: "قيود",
    gradient: "linear-gradient(145deg, #a78bfa 0%, #8b5cf6 52%, #7c3aed 100%)",
    edgeColor: "#5b21b6",
    glowColor: "rgba(139, 92, 246, 0.38)",
    hoverGlow: "rgba(139, 92, 246, 0.56)",
    iconBg: "linear-gradient(145deg, rgba(255,255,255,0.44), rgba(221,214,254,0.24))",
    iconShadow: "0 14px 26px -8px rgba(124, 58, 237, 0.48), inset 0 1px 1px rgba(255,255,255,0.85)",
  },

  // الصف الثالث: نقطة البيع (أزرق ملكي محوري) · عروض (ذهبي) · تمتير (تركوازي سماوي)
  pos: {
    icon: Store,
    pill: "كاشير",
    gradient: "linear-gradient(135deg, #06b6d4 0%, #0284c7 52%, #2563eb 100%)",
    edgeColor: "#0369a1",
    glowColor: "rgba(2, 132, 199, 0.44)",
    hoverGlow: "rgba(6, 182, 212, 0.62)",
    iconBg: "linear-gradient(145deg, rgba(255,255,255,0.52), rgba(186,230,253,0.26))",
    iconShadow: "0 16px 30px -8px rgba(14, 165, 233, 0.58), inset 0 1px 1.5px rgba(255,255,255,0.92)",
    hero: true,
  },
  quotes: {
    icon: FileSpreadsheet,
    pill: "عروض",
    gradient: "linear-gradient(145deg, #fbbf24 0%, #f59e0b 52%, #d97706 100%)",
    edgeColor: "#b45309",
    glowColor: "rgba(245, 158, 11, 0.36)",
    hoverGlow: "rgba(245, 158, 11, 0.56)",
    iconBg: "linear-gradient(145deg, rgba(255,255,255,0.46), rgba(254,243,199,0.24))",
    iconShadow: "0 14px 26px -8px rgba(217, 119, 6, 0.48), inset 0 1px 1px rgba(255,255,255,0.88)",
  },
  metering: {
    icon: Ruler,
    pill: "تمتير",
    gradient: "linear-gradient(145deg, #22d3ee 0%, #06b6d4 52%, #0891b2 100%)",
    edgeColor: "#0e7490",
    glowColor: "rgba(6, 182, 212, 0.36)",
    hoverGlow: "rgba(6, 182, 212, 0.56)",
    iconBg: "linear-gradient(145deg, rgba(255,255,255,0.44), rgba(165,243,252,0.24))",
    iconShadow: "0 14px 26px -8px rgba(8, 145, 178, 0.48), inset 0 1px 1px rgba(255,255,255,0.88)",
  },

  // الوظائف الاختيارية الأخرى عند التخصيص
  "fx-exchange": {
    icon: Coins,
    pill: "صرف عملات",
    gradient: "linear-gradient(145deg, #fbbf24 0%, #f59e0b 52%, #d97706 100%)",
    edgeColor: "#b45309",
    glowColor: "rgba(245, 158, 11, 0.34)",
    hoverGlow: "rgba(245, 158, 11, 0.52)",
    iconBg: "linear-gradient(145deg, rgba(255,255,255,0.42), rgba(254,243,199,0.22))",
    iconShadow: "0 14px 24px -8px rgba(217, 119, 6, 0.45), inset 0 1px 1px rgba(255,255,255,0.85)",
  },
  remittance: {
    icon: Send,
    pill: "حوالة",
    gradient: "linear-gradient(145deg, #38bdf8 0%, #0ea5e9 52%, #0284c7 100%)",
    edgeColor: "#0369a1",
    glowColor: "rgba(14, 165, 233, 0.34)",
    hoverGlow: "rgba(14, 165, 233, 0.52)",
    iconBg: "linear-gradient(145deg, rgba(255,255,255,0.42), rgba(186,230,253,0.22))",
    iconShadow: "0 14px 24px -8px rgba(2, 132, 199, 0.45), inset 0 1px 1px rgba(255,255,255,0.85)",
  },
  "cash-banks": {
    icon: Landmark,
    pill: "خزينة",
    gradient: "linear-gradient(145deg, #2dd4bf 0%, #14b8a6 52%, #0d9488 100%)",
    edgeColor: "#0f766e",
    glowColor: "rgba(20, 184, 166, 0.34)",
    hoverGlow: "rgba(20, 184, 166, 0.52)",
    iconBg: "linear-gradient(145deg, rgba(255,255,255,0.42), rgba(153,246,228,0.22))",
    iconShadow: "0 14px 24px -8px rgba(13, 148, 136, 0.45), inset 0 1px 1px rgba(255,255,255,0.85)",
  },
  parties: {
    icon: Users,
    pill: "أطراف",
    gradient: "linear-gradient(145deg, #818cf8 0%, #6366f1 52%, #4f46e5 100%)",
    edgeColor: "#3730a3",
    glowColor: "rgba(99, 102, 241, 0.34)",
    hoverGlow: "rgba(99, 102, 241, 0.52)",
    iconBg: "linear-gradient(145deg, rgba(255,255,255,0.42), rgba(199,210,254,0.22))",
    iconShadow: "0 14px 24px -8px rgba(79, 70, 229, 0.45), inset 0 1px 1px rgba(255,255,255,0.85)",
  },
  reports: {
    icon: BarChart3,
    pill: "تقارير",
    gradient: "linear-gradient(145deg, #60a5fa 0%, #2563eb 52%, #1d4ed8 100%)",
    edgeColor: "#1e40af",
    glowColor: "rgba(37, 99, 235, 0.34)",
    hoverGlow: "rgba(37, 99, 235, 0.52)",
    iconBg: "linear-gradient(145deg, rgba(255,255,255,0.42), rgba(191,219,254,0.22))",
    iconShadow: "0 14px 24px -8px rgba(37, 99, 235, 0.45), inset 0 1px 1px rgba(255,255,255,0.85)",
  },
  inventory: {
    icon: Package,
    pill: "مخزون",
    gradient: "linear-gradient(145deg, #a78bfa 0%, #8b5cf6 52%, #7c3aed 100%)",
    edgeColor: "#5b21b6",
    glowColor: "rgba(139, 92, 246, 0.34)",
    hoverGlow: "rgba(139, 92, 246, 0.52)",
    iconBg: "linear-gradient(145deg, rgba(255,255,255,0.42), rgba(221,214,254,0.22))",
    iconShadow: "0 14px 24px -8px rgba(124, 58, 237, 0.45), inset 0 1px 1px rgba(255,255,255,0.85)",
  },
  "audit-tools": {
    icon: ShieldCheck,
    pill: "تدقيق",
    gradient: "linear-gradient(145deg, #34d399 0%, #10b981 52%, #059669 100%)",
    edgeColor: "#047857",
    glowColor: "rgba(16, 185, 129, 0.34)",
    hoverGlow: "rgba(16, 185, 129, 0.52)",
    iconBg: "linear-gradient(145deg, rgba(255,255,255,0.42), rgba(167,243,208,0.22))",
    iconShadow: "0 14px 24px -8px rgba(5, 150, 105, 0.45), inset 0 1px 1px rgba(255,255,255,0.85)",
  },
  payroll: {
    icon: Wallet,
    pill: "رواتب",
    gradient: "linear-gradient(145deg, #e879f9 0%, #c026d3 52%, #a21caf 100%)",
    edgeColor: "#86198f",
    glowColor: "rgba(192, 38, 211, 0.34)",
    hoverGlow: "rgba(192, 38, 211, 0.52)",
    iconBg: "linear-gradient(145deg, rgba(255,255,255,0.42), rgba(245,208,254,0.22))",
    iconShadow: "0 14px 24px -8px rgba(162, 28, 175, 0.45), inset 0 1px 1px rgba(255,255,255,0.85)",
  },
  trash: {
    icon: Trash2,
    pill: "أدوات",
    gradient: "linear-gradient(145deg, #94a3b8 0%, #64748b 52%, #475569 100%)",
    edgeColor: "#334155",
    glowColor: "rgba(100, 116, 139, 0.28)",
    hoverGlow: "rgba(100, 116, 139, 0.45)",
    iconBg: "linear-gradient(145deg, rgba(255,255,255,0.36), rgba(226,232,240,0.2))",
    iconShadow: "0 12px 20px -8px rgba(71, 85, 105, 0.42), inset 0 1px 1px rgba(255,255,255,0.75)",
  },
};

const FALLBACK_THEME = ISO_THEMES["sale-modal"];

// إمالة منظورية خفيفة ومتدرجة تعطي عمقاً متناغماً دون إعاقة القراءة
const ISO_TRANSFORMS = [
  "perspective(1100px) rotateX(6deg) rotateY(-4deg) translateY(4px)",
  "perspective(1100px) rotateX(6deg) rotateY(0deg) translateY(-6px)",
  "perspective(1100px) rotateX(6deg) rotateY(4deg) translateY(6px)",
  "perspective(1100px) rotateX(5deg) rotateY(-3deg) translateY(-2px)",
  "perspective(1100px) rotateX(6deg) rotateY(0deg) translateY(5px)",
  "perspective(1100px) rotateX(5deg) rotateY(3deg) translateY(-4px)",
  "perspective(1100px) rotateX(6deg) rotateY(-4deg) translateY(6px)",
  "perspective(1100px) rotateX(6deg) rotateY(0deg) translateY(-5px)",
  "perspective(1100px) rotateX(6deg) rotateY(4deg) translateY(4px)",
];

function IsoFloatingTile({
  def,
  index,
  labelOverride,
  onOpenModal,
}: {
  def: QuickActionDef;
  index: number;
  labelOverride?: string;
  onOpenModal: (modal: NonNullable<QuickActionDef["modal"]>) => void;
}) {
  const theme = ISO_THEMES[def.id] ?? FALLBACK_THEME;
  const Icon = theme.icon;
  const restTransform = ISO_TRANSFORMS[index % ISO_TRANSFORMS.length];

  const baseShadow = `0 6px 0 ${theme.edgeColor}, 0 20px 34px -10px ${theme.glowColor}, inset 0 1px 0 rgba(255,255,255,0.42)`;
  const hoverShadow = `0 9px 0 ${theme.edgeColor}, 0 28px 46px -10px ${theme.hoverGlow}, inset 0 1.5px 0 rgba(255,255,255,0.58)`;

  const baseClass =
    "iso-card group relative flex min-h-[108px] flex-col items-center justify-end rounded-[22px] px-2.5 pb-4 pt-9 text-center sm:min-h-[132px] sm:rounded-[24px] sm:px-5 sm:pb-6 sm:pt-12";

  const dynamicStyle = {
    background: theme.gradient,
    boxShadow: baseShadow,
    border: "1px solid rgba(255,255,255,0.28)",
    animationDelay: `${index * 45}ms`,
    ["--iso-rest-transform" as string]: restTransform,
  };

  const inner = (
    <>
      {/* لمعة زجاجية مائلة على سطح البطاقة */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-[22px] sm:rounded-[24px]"
      >
        <span
          className="absolute -top-12 -end-8 h-32 w-32 rounded-full opacity-40 blur-2xl transition-opacity duration-300 group-hover:opacity-65"
          style={{ background: "rgba(255,255,255,0.65)" }}
        />
        <span
          className="absolute inset-x-0 top-0 h-1/2 opacity-20"
          style={{ background: "linear-gradient(180deg, rgba(255,255,255,0.7) 0%, transparent 100%)" }}
        />
      </span>

      {/* أيقونة ثلاثية الأبعاد زجاجية بارزة خارج الحد العلوي (Pop-out Effect) */}
      <span
        className="iso-icon-pop absolute -top-5 left-1/2 grid h-12 w-12 place-items-center rounded-[16px] border backdrop-blur-md sm:-top-7 sm:h-16 sm:w-16 sm:rounded-[20px]"
        style={{
          background: theme.iconBg,
          borderColor: "rgba(255, 255, 255, 0.55)",
          boxShadow: theme.iconShadow,
          color: "#ffffff",
        }}
      >
        <Icon size={23} strokeWidth={2} className="drop-shadow-[0_2px_4px_rgba(0,0,0,0.2)] sm:h-7 sm:w-7" />
      </span>

      {/* العنوان الأبيض العريض + شارة التصنيف الكبسولية شبه الشفافة */}
      <div className="relative z-10 w-full space-y-1.5 sm:space-y-2">
        <span
          className="block text-[11.5px] font-extrabold leading-snug sm:text-[15.5px] md:text-[16.5px]"
          style={{ color: "#ffffff", textShadow: "0 1px 2px rgba(15, 23, 42, 0.16)" }}
        >
          {labelOverride || def.label}
        </span>

        <span
          className="glass-badge inline-flex items-center justify-center border px-2.5 py-0.5 text-[9.5px] font-bold sm:px-3 sm:text-[11px]"
          style={{
            backgroundColor: "rgba(255, 255, 255, 0.22)",
            borderColor: "rgba(255, 255, 255, 0.36)",
            color: "#ffffff",
          }}
        >
          {theme.pill}
        </span>
      </div>
    </>
  );

  const handlers = {
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => {
      e.currentTarget.style.boxShadow = hoverShadow;
    },
    onMouseLeave: (e: React.MouseEvent<HTMLElement>) => {
      e.currentTarget.style.boxShadow = baseShadow;
    },
  };

  if (def.href) {
    return (
      <Link href={def.href} className={baseClass} style={dynamicStyle} {...handlers}>
        {inner}
      </Link>
    );
  }

  return (
    <button
      type="button"
      onClick={() => def.modal && onOpenModal(def.modal)}
      className={baseClass}
      style={dynamicStyle}
      {...handlers}
    >
      {inner}
    </button>
  );
}

export function CosmicActionGrid({
  ids,
  labelOverrides,
  onOpenModal,
}: {
  ids: string[];
  labelOverrides?: Partial<Record<string, string>>;
  onOpenModal: (modal: NonNullable<QuickActionDef["modal"]>) => void;
}) {
  const items = ids.slice(0, 9).map((id) => QUICK_ACTION_CATALOG.find((a) => a.id === id) ?? QUICK_ACTION_CATALOG[0]);

  return (
    <div className="iso-stage relative px-1 pb-6 pt-6 sm:px-2 sm:pb-8 sm:pt-9">
      {/* خطوط ربط هندسية منحنية رفيعة في الخلفية كمسار تدفق بصري */}
      <svg
        aria-hidden="true"
        viewBox="0 0 900 480"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-60 dark:opacity-35"
      >
        <defs>
          <linearGradient id="flow-line-1" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.15" />
            <stop offset="50%" stopColor="#6366f1" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.22" />
          </linearGradient>
          <linearGradient id="flow-line-2" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#f43f5e" stopOpacity="0.18" />
            <stop offset="50%" stopColor="#14b8a6" stopOpacity="0.38" />
            <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0.25" />
          </linearGradient>
        </defs>
        <path
          d="M 110 85 C 280 25, 360 155, 450 85 S 660 25, 790 95"
          fill="none"
          stroke="url(#flow-line-1)"
          strokeWidth="2"
          strokeDasharray="6 7"
          strokeLinecap="round"
        />
        <path
          d="M 790 95 C 835 170, 720 185, 450 245 S 120 190, 120 265"
          fill="none"
          stroke="url(#flow-line-2)"
          strokeWidth="1.75"
          strokeDasharray="5 8"
          strokeLinecap="round"
        />
        <path
          d="M 120 265 C 210 340, 340 415, 450 385 S 680 345, 790 400"
          fill="none"
          stroke="url(#flow-line-1)"
          strokeWidth="2"
          strokeDasharray="6 7"
          strokeLinecap="round"
        />
        {/* عقد ضوئية ناعمة عند تقاطعات المسار */}
        <circle cx="450" cy="85" r="4" fill="#6366f1" fillOpacity="0.35" />
        <circle cx="450" cy="245" r="4" fill="#14b8a6" fillOpacity="0.35" />
        <circle cx="450" cy="385" r="4" fill="#2563eb" fillOpacity="0.35" />
      </svg>

      <div
        className="relative z-10 grid grid-cols-3 gap-x-2.5 gap-y-9 sm:gap-x-6 sm:gap-y-12 md:gap-x-7 md:gap-y-14"
        aria-label="شبكة الأزرار السريعة 3×3"
      >
        {items.map((def, i) => (
          <IsoFloatingTile
            key={`${def.id}-${i}`}
            def={def}
            index={i}
            labelOverride={labelOverrides?.[def.id]}
            onOpenModal={onOpenModal}
          />
        ))}
      </div>
    </div>
  );
}
