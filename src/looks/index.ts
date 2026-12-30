import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import type { Section } from "../state/store";
import type { ThemeMode, UiStyle } from "../types/models";
import { tr } from "../ui/language";
import "./1999/look.css";
import { takeTicket } from "./1999/ticket";
import "./2077/look.css";
import "./premium/look.css";

/** What the thing at the head of the list is told. It must never need more. */
export interface SceneProps {
  section: Section;
  theme: ThemeMode;
  /** The section whose tab a finger is on right now */
  pressed: Section | null;
  /** 0 to 1: how restrained the light is, and how much the things have been used */
  light: number;
  wear: number;
  /** 0 to 1: how much a polished surface mirrors what stands on it */
  mirror: number;
}

export interface Look {
  id: UiStyle;
  name: () => string;
  about: () => string;
  /** Drawn at the head of the list, over all sections. Its height is --stage. */
  Scene?: LazyExoticComponent<ComponentType<SceneProps>>;
  /** A choice has been tapped and is on its way to the model. Called with its element while the choices still stand. */
  onChoice?: (offer: HTMLElement) => void;
  /** Values in the list of settings come in parts, each to be kept on one line. */
  partsOfValues?: boolean;
  /** Drawn once for the whole window: behind it, or over it as light. */
  Backdrop?: LazyExoticComponent<ComponentType<Pick<SceneProps, "theme" | "light" | "wear">>>;
}

export const LOOKS: readonly Look[] = [
  {
    id: "standard",
    name: () => tr("原版", "Standard"),
    about: () => tr("暖色纸页，安静好读。", "Warm paper, quiet and easy to read."),
  },
  {
    id: "premium_default",
    name: () => tr("典藏版", "Fine edition"),
    about: () => tr("同一本书，换成布面精装。", "The same book, bound in cloth."),
    Backdrop: lazy(() => import("./premium/Backdrop")),
  },
  {
    id: "1999",
    name: () => "1999",
    about: () => tr("末班车过后的旅店柜台：一盏灯，象牙纸和票根。", "The desk of an inn after the last train: one lamp, ivory paper, ticket stubs."),
    Scene: lazy(() => import("./1999/Scene")),
    onChoice: takeTicket,
  },
  {
    id: "2077",
    name: () => "2077",
    about: () => tr("雨城高处的终端：金属、玻璃、信号黄和青。", "A terminal high above a city in the rain: metal, glass, signal yellow and cyan."),
    partsOfValues: true,
    Scene: lazy(() => import("./2077/Scene")),
    Backdrop: lazy(() => import("./2077/Backdrop")),
  },
];

export const lookOf = (id: UiStyle): Look => LOOKS.find((look) => look.id === id) ?? LOOKS[0];

/**
 * What a look draws besides its pages. To save energy a look with a scene draws nothing at all: its CSS
 * has a still picture for `.backdrop` and a lower --stage, under [data-saving].
 */
export function sceneryOf({ uiStyle, energySaving }: { uiStyle: UiStyle; energySaving: boolean }) {
  const { Scene, Backdrop } = lookOf(uiStyle);
  return energySaving && Scene ? { still: Boolean(Backdrop) } : { Scene, Backdrop, still: false };
}
