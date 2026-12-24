import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, Hammer } from "lucide-react";
import { ALL_ITEMS } from "@/lib/nav";

export const dynamicParams = false;

export function generateStaticParams() {
  const planned = ALL_ITEMS.filter((i) => i.slug && !i.ready).map((i) => ({ module: i.slug }));
  // Static export requires at least one generated parameter for this dynamic route.
  // When every module is implemented, emit one deterministic not-found route.
  return planned.length > 0 ? planned : [{ module: "__unavailable__" }];
}

export default async function ModulePage({ params }: { params: Promise<{ module: string }> }) {
  const { module } = await params;
  const item = ALL_ITEMS.find((i) => i.slug === module && !i.ready);
  if (!item) notFound();
  const Icon = item.icon;
  return (
    <div className="mx-auto max-w-3xl">
      <nav className="mb-1 text-xs text-muted">الرئيسية / <span className="font-bold text-navy-800">{item.title}</span></nav>
      <div className="rounded-xl border border-line bg-white p-6 shadow-sm md:p-8">
        <div className="mb-4 flex items-center gap-3">
          <span className="grid h-12 w-12 place-items-center rounded-lg bg-navy-50 text-navy-700"><Icon size={26} /></span>
          <div>
            <h1 className="text-xl font-extrabold text-navy-900">{item.title}</h1>
            <span className="mt-1 inline-flex items-center gap-1 rounded bg-warn-soft px-2 py-0.5 text-[11px] font-bold text-warn"><Hammer size={12} /> مخطط له في {item.phase}</span>
          </div>
        </div>
        <p className="mb-4 leading-relaxed text-ink">{item.desc}</p>
        <h2 className="mb-2 text-sm font-bold text-navy-900">ما سيتضمنه هذا القسم</h2>
        <ul className="mb-6 space-y-1.5">
          {item.features.map((f) => (
            <li key={f} className="flex items-center gap-2 text-sm"><CheckCircle2 size={16} className="text-blue-mid" />{f}</li>
          ))}
        </ul>
        <p className="mb-5 rounded-md bg-blue-soft p-3 text-xs leading-relaxed text-blue-mid">
          المرحلة الأولى تشمل الهوية البصرية والهيكل الرئيسي ولوحة التحكم فقط. هذا القسم لم يبدأ تنفيذه بعد، وسيُبنى على نفس محرك القيد المزدوج المستخدم في لوحة التحكم.
        </p>
        <Link href="/" className="inline-flex h-10 items-center rounded-md bg-accent px-4 text-sm font-bold text-accent-ink hover:bg-accent-hover">العودة إلى لوحة التحكم</Link>
      </div>
    </div>
  );
}
