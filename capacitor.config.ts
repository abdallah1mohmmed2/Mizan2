import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.mizan.smart",
  appName: "ميزان الذكي",
  webDir: "out",
  backgroundColor: "#081c40",
  server: {
    androidScheme: "https",
    cleartext: false,
  },
  plugins: {
    FirebaseAuthentication: {
      // Use native Google UI, then sign into the existing Firebase JS Auth instance.
      skipNativeAuth: true,
      providers: ["google.com"],
    },
  },
  android: {
    backgroundColor: "#081c40",
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
