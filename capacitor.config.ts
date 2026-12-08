import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.varshith.aiassistant",
  appName: "VARSHITH AI",
  webDir: "dist/client",
  android: {
    androidScheme: "https",
  },
  plugins: {
    CapacitorHttp: { enabled: true },
  },
};

export default config;