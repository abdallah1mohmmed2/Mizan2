import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.mizan.smart",
  appName: "ميزان الذكي",
  webDir: "out",
  server: {
    androidScheme: "https",
  },
};

export default config;
