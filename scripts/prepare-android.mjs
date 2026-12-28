import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const root = process.cwd();
const outDir = path.join(root, "out");
const androidDir = path.join(root, "android");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const versionName = String(pkg.version || "1.0.0");
const versionCode = Number(process.env.ANDROID_VERSION_CODE || 1);

function run(cmd, cwd = root) {
  console.log(`> ${cmd}`);
  execSync(cmd, { cwd, stdio: "inherit" });
}

if (!fs.existsSync(path.join(outDir, "index.html"))) {
  console.error("Missing out/index.html. Run `npm run build:android` first.");
  process.exit(1);
}

if (!fs.existsSync(androidDir)) {
  run("npx cap add android");
}

// 1. Patch AndroidManifest.xml with required permissions, RTL support, and optional camera feature
const manifestPath = path.join(androidDir, "app", "src", "main", "AndroidManifest.xml");
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, "utf8");

  const permissions = [
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
    '<uses-permission android:name="android.permission.CAMERA" />',
    '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
    '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />',
    '<uses-permission android:name="android.permission.READ_CONTACTS" />',
    '<uses-feature android:name="android.hardware.camera" android:required="false" />',
    '<uses-feature android:name="android.hardware.microphone" android:required="false" />',
  ];

  const missing = permissions.filter((entry) => !manifest.includes(entry));
  if (missing.length > 0) {
    manifest = manifest.replace("<application", `${missing.join("\n    ")}\n\n    <application`);
  }

  if (!manifest.includes('android:supportsRtl=')) {
    manifest = manifest.replace("<application", '<application android:supportsRtl="true"');
  }
  if (!manifest.includes('android:usesCleartextTraffic=')) {
    manifest = manifest.replace("<application", '<application android:usesCleartextTraffic="false"');
  }

  fs.writeFileSync(manifestPath, manifest, "utf8");
  console.log("Updated AndroidManifest.xml permissions and RTL settings.");
}

// 2. Patch app/build.gradle version and optional release signing config
const gradlePath = path.join(androidDir, "app", "build.gradle");
if (fs.existsSync(gradlePath)) {
  let gradle = fs.readFileSync(gradlePath, "utf8");
  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${Math.max(1, Math.round(versionCode))}`);
  gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);

  if (!gradle.includes("MIZAN_RELEASE_SIGNING")) {
    const signingBlock = `
    // MIZAN_RELEASE_SIGNING
    signingConfigs {
        release {
            def keystorePath = System.getenv("ANDROID_KEYSTORE_PATH")
            if (keystorePath) {
                storeFile file(keystorePath)
                storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias System.getenv("ANDROID_KEY_ALIAS")
                keyPassword System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }`;
    gradle = gradle.replace(/buildTypes\s*\{/, `${signingBlock}\n\n    buildTypes {`);
    gradle = gradle.replace(
      /(release\s*\{[\s\S]*?minifyEnabled\s+false)/,
      `$1\n            if (System.getenv("ANDROID_KEYSTORE_PATH")) {\n                signingConfig signingConfigs.release\n            }`,
    );
  }

  fs.writeFileSync(gradlePath, gradle, "utf8");
  console.log(`Updated Android build.gradle (version ${versionName}, code ${versionCode}).`);
}

// 3. Copy Mizan brand icons into mipmap folders (replaces default Capacitor icon)
const icon512 = path.join(root, "public", "pwa-512x512.png");
const icon192 = path.join(root, "public", "pwa-192x192.png");
const iconMaskable = path.join(root, "public", "pwa-maskable-512x512.png");
const resDir = path.join(androidDir, "app", "src", "main", "res");

if (fs.existsSync(resDir) && fs.existsSync(icon512) && fs.existsSync(icon192)) {
  const targets = [
    { dir: "mipmap-mdpi", src: icon192 },
    { dir: "mipmap-hdpi", src: icon192 },
    { dir: "mipmap-xhdpi", src: icon192 },
    { dir: "mipmap-xxhdpi", src: icon512 },
    { dir: "mipmap-xxxhdpi", src: icon512 },
  ];
  for (const t of targets) {
    const dirPath = path.join(resDir, t.dir);
    fs.mkdirSync(dirPath, { recursive: true });
    fs.copyFileSync(t.src, path.join(dirPath, "ic_launcher.png"));
    fs.copyFileSync(t.src, path.join(dirPath, "ic_launcher_round.png"));
    if (fs.existsSync(iconMaskable)) {
      fs.copyFileSync(iconMaskable, path.join(dirPath, "ic_launcher_foreground.png"));
    }
  }
  console.log("Copied Mizan brand icons to Android mipmap resources.");
}

// 4. Sync Capacitor web assets and native plugins
run("npx cap sync android");
console.log("Android project is ready under android/.");
