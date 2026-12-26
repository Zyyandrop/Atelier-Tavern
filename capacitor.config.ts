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
  plugins: {
    // MainActivity makes room for the system bars and the keyboard. Twice would leave an empty band above it.
    SystemBars: { insetsHandling: "disable" },
  },
  server: {
    androidScheme: "https",
    iosScheme: "https",
  },
};

export default config;
