import { Capacitor } from "@capacitor/core";

export type Machine = "android" | "ios" | "computer";

/** What the app runs on: the APK and the iOS app say so themselves, a browser tells it by its name. */
export function machine(platform = Capacitor.getPlatform(), agent = navigator.userAgent, fingers = navigator.maxTouchPoints): Machine {
  if (platform === "android" || platform === "ios") return platform;
  if (/Android/i.test(agent)) return "android";
  // An iPad calls itself a Mac, but no Mac has a touch screen
  return /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && fingers > 1) ? "ios" : "computer";
}

/** A name in Chinese and in English */
type Named = readonly [zh: string, en: string];
export type Need = "saver" | "1999" | "1999-real" | "2077";
interface Needs { runs: readonly Named[]; smooth: readonly Named[] }

const snapdragon = (n: string): Named => [`骁龙 ${n}`, `Snapdragon ${n}`];
const dimensity = (n: string): Named => [`天玑 ${n}`, `Dimensity ${n}`];
const same = (name: string): Named => [name, name];
const core = (generation: number, model: string): Named => [`${generation} 代酷睿 ${model}`, `Gen ${generation} Core ${model}`];
const ryzen = (n: string): Named => [`锐龙 ${n}`, `Ryzen ${n}`];
const inside = (name: string): Named => [`${name} 核显`, name];

/**
 * Estimates. Measured on 2026-12-26 with the finished build on one computer, with its processor at full speed and slowed
 * down 2, 3 and 4 times; phones and other graphics chips are worked out from that and were not tried one by one.
 * One core of the processor decides, when pages change. The graphics chip has little to do: at most 8 % of a Tesla M60
 * (4.8 TFLOPS), so what is built into a processor will do. Real light costs 2077 next to nothing, and 1999 some memory.
 */
export const NEEDS: Record<Machine, Record<Need, Needs>> = {
  android: {
    saver: { runs: [snapdragon("680"), same("Helio G88")], smooth: [snapdragon("695"), dimensity("700")] },
    "1999": { runs: [snapdragon("695"), dimensity("700")], smooth: [snapdragon("778G"), dimensity("1080")] },
    "1999-real": { runs: [snapdragon("778G"), dimensity("1080")], smooth: [snapdragon("870"), dimensity("8100")] },
    "2077": { runs: [snapdragon("778G"), dimensity("1080")], smooth: [snapdragon("870"), dimensity("8100")] },
  },
  ios: {
    saver: { runs: [same("A12"), same("iPhone XR")], smooth: [same("A13"), same("iPhone 11")] },
    "1999": { runs: [same("A12"), same("iPhone XR")], smooth: [same("A13"), same("iPhone 11")] },
    "1999-real": { runs: [same("A13"), same("iPhone 11")], smooth: [same("A14"), same("iPhone 12")] },
    "2077": { runs: [same("A13"), same("iPhone 11")], smooth: [same("A14"), same("iPhone 12")] },
  },
  computer: {
    saver: { runs: [core(8, "i3"), inside("UHD 620")], smooth: [core(8, "i5"), inside("UHD 620")] },
    "1999": { runs: [core(8, "i5"), inside("UHD 620")], smooth: [core(10, "i5"), ryzen("5 4500U"), inside("UHD / Vega")] },
    "1999-real": { runs: [core(8, "i5"), inside("UHD 620")], smooth: [core(11, "i5"), ryzen("5 5500U"), inside("Iris Xe / Vega")] },
    "2077": { runs: [core(8, "i5"), inside("UHD 620")], smooth: [core(11, "i5"), ryzen("5 5500U"), inside("Iris Xe / Vega")] },
  },
};
