import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.ateliertavern.furry",
  appName: "Atelier Tavern",
  webDir: "dist",
  android: {
    allowMixedContent: true,
  },
  ios: {
    contentInset: "never",
    backgroundColor: "#F5F5F7",
    allowsLinkPreview: false,
  },
  server: {
    androidScheme: "https",
    iosScheme: "https",
  },
};

export default config;
