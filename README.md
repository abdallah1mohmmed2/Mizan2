# ميزان الذكي – Mizan Smart ERP

نظام محاسبي عربي قيد التطوير. التوجه المعماري المعتمد هو Local-First مع مزامنة سحابية اختيارية في مرحلة لاحقة.

## التشغيل

يتطلب Node.js وnpm:

```bash
npm install
npm run dev
```

## الفحوصات

```bash
npm run typecheck
npm run lint
npm run build
```

## التخزين

يحفظ إصدار الويب الحالي بياناته محلياً في IndexedDB داخل المتصفح. لا يحتاج إلى PostgreSQL أو Firebase لتخزين بيانات الواجهة الحالية. بيانات البداية تجريبية وليست بيانات شركة فعلية.

راجع `docs/architecture.md` لمعرفة ما اكتمل وما بقي قبل الاستخدام الإنتاجي.
