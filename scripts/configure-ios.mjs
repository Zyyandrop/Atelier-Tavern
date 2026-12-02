import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf-8"));
const versionTs = fs.readFileSync(path.join(root, "src", "version.ts"), "utf-8");
const appVersion =
  versionTs.match(/APP_VERSION\s*=\s*"([^"]+)"/)?.[1] || pkg.appVersion || pkg.version;
const appVersionCode =
  versionTs.match(/APP_VERSION_CODE\s*=\s*(\d+)/)?.[1] || "2080";

const iosAppDir = path.join(root, "ios", "App", "App");
if (!fs.existsSync(iosAppDir)) {
  throw new Error(`Missing ${iosAppDir}. Run "npx cap add ios" first.`);
}

// 1. Inject custom CapacitorView.swift (registers AtelierHttpPlugin natively) & App.swift (safe-area framing)
const srcSwift = path.join(root, "ios-native", "CapacitorView.swift");
const dstSwift = path.join(iosAppDir, "CapacitorView.swift");
fs.copyFileSync(srcSwift, dstSwift);
console.log("Injected ios-native/CapacitorView.swift -> ios/App/App/CapacitorView.swift");

const srcAppSwift = path.join(root, "ios-native", "App.swift");
const dstAppSwift = path.join(iosAppDir, "App.swift");
if (fs.existsSync(srcAppSwift)) {
  fs.copyFileSync(srcAppSwift, dstAppSwift);
  console.log("Injected ios-native/App.swift -> ios/App/App/App.swift");
}

// 2. Replace AppIcon with Atelier Tavern 1024x1024 opaque iOS icon
const srcIcon = path.join(root, "build", "icon-ios.png");
const dstIcon = path.join(
  iosAppDir,
  "Assets.xcassets",
  "AppIcon.appiconset",
  "AppIcon-512@2x.png"
);
if (fs.existsSync(srcIcon) && fs.existsSync(path.dirname(dstIcon))) {
  fs.copyFileSync(srcIcon, dstIcon);
  console.log("Injected build/icon-ios.png -> AppIcon-512@2x.png");
}

// 3. Patch Info.plist (Display name, ATS for LAN Ollama/HTTP relays, Files app export)
const plistPath = path.join(iosAppDir, "Info.plist");
let plist = fs.readFileSync(plistPath, "utf-8");

plist = plist.replace(
  /(<key>CFBundleDisplayName<\/key>\s*<string>)[^<]*(<\/string>)/,
  `$1Atelier Tavern$2`
);

const extraKeys = [];
if (!plist.includes("<key>NSAppTransportSecurity</key>")) {
  extraKeys.push(`\t<key>NSAppTransportSecurity</key>
\t<dict>
\t\t<key>NSAllowsArbitraryLoads</key>
\t\t<true/>
\t</dict>`);
}
if (!plist.includes("<key>UIFileSharingEnabled</key>")) {
  extraKeys.push(`\t<key>UIFileSharingEnabled</key>
\t<true/>`);
}
if (!plist.includes("<key>LSSupportsOpeningDocumentsInPlace</key>")) {
  extraKeys.push(`\t<key>LSSupportsOpeningDocumentsInPlace</key>
\t<true/>`);
}
if (extraKeys.length > 0) {
  plist = plist.replace(/<\/dict>\s*<\/plist>\s*$/, `${extraKeys.join("\n")}\n</dict>\n</plist>\n`);
}
fs.writeFileSync(plistPath, plist, "utf-8");
console.log(
  `Patched Info.plist (DisplayName=Atelier Tavern, ATS=true, FileSharing=true, version=${appVersion}, build=${appVersionCode})`
);
