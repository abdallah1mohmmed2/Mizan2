# دليل بناء تطبيق أندرويد ووندوز (ميزان الذكي)

تم تجهيز المشروع ليعمل **محلياً بالكامل بدون إنترنت (Local-First)** على كلٍ من **أندرويد** و**وندوز** باستخدام نفس حزمة الويب الثابتة (`out/`).

---

## 1. البناء التلقائي عبر GitHub Actions (الطريقة الأسهل بدون أي برامج)

بعد رفع التعديلات إلى فرع `main` على GitHub (أو تشغيل الـ workflow يدوياً من تبويب **Actions**):

- **أندرويد (`Mizan offline Android APK`)**: ينتج ملف `app-debug.apk` جاهز للتثبيت المباشر على الهاتف من قسم **Artifacts**.
  - لإنتاج نسخة متجر موقّعة (`Release APK + AAB`) أضف هذه الأسرار في `Settings → Secrets and variables → Actions`:
    - `ANDROID_KEYSTORE_BASE64`
    - `ANDROID_KEYSTORE_PASSWORD`
    - `ANDROID_KEY_ALIAS`
    - `ANDROID_KEY_PASSWORD`
- **وندوز (`Mizan Windows EXE (Setup & Portable)`)**: ينتج ملفين جاهزين في قسم **Artifacts**:
  - `Mizan-Smart-ERP-Setup-1.0.0-x64.exe` (برنامج تثبيت مع اختصار على سطح المكتب وقائمة ابدأ)
  - `Mizan-Smart-ERP-Portable-1.0.0-x64.exe` (نسخة محمولة تعمل مباشرة بدون تثبيت)

---

## 2. البناء المحلي على جهازك

### أ. بناء نسخة أندرويد (يتطلب Node.js + Java 21 + Android Studio / SDK)

```bash
npm install
npm run build:android
npm run prepare:android
```

بعد ذلك:
- عبر سطر الأوامر:
  ```bash
  cd android
  ./gradlew assembleDebug
  ```
  ستجد ملف APK في: `android/app/build/outputs/apk/debug/app-debug.apk`
- أو افتح مجلد `android/` داخل Android Studio لإنشاء نسخة Release موقّعة.

> ملاحظة: سكربت `prepare:android` يضيف تلقائياً الصلاحيات اللازمة (الكاميرا للباركود، الميكروفون للإدخال الصوتي، جهات الاتصال، ودعم RTL)، وينسخ أيقونة **ميزان الذكي** الرسمية، ويزامن الملفات مع Capacitor.

### ب. بناء نسخة وندوز EXE (على جهاز وندوز يتطلب Node.js فقط)

```bash
npm install
npm run build:windows:exe
```

ستجد ملفات التثبيت والنسخة المحمولة داخل مجلد `release/`.

> ملاحظة: يعمل تطبيق وندوز عبر خادم محلي داخلي مربوط على `127.0.0.1` فقط لضمان حفظ قاعدة البيانات المحلية (`SQLite / IndexedDB`) بأمان وثبات عبر كل تشغيل للتطبيق.
