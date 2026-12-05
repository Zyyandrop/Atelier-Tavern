import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.ateliertavern.furry",
  appName: "Atelier Tavern",
  webDir: "dist",
  android: {
    allowMixedContent: true,
    backgroundColor: "#F4F1EA",
  },
  ios: {
    contentInset: "never",
    backgroundColor: "#F4F1EA",
    allowsLinkPreview: false,
  },
  server: {
    androidScheme: "https",
    iosScheme: "https",
  },
};

export default config;
