import { openDialog } from "../../state/navigation";
import { derive, useStore } from "../../state/store";

/** The parts of the window. On a wide screen the models stand beside the others. */
export type ModelsPart = "model" | "reply" | "story" | "params";

let asked: ModelsPart = "model";

/** Opens the window at one of its parts. */
export function openModels(part: ModelsPart = "model"): void {
  asked = part;
  openDialog("models");
}

export const askedPart = (): ModelsPart => asked;

/** Whoever opens the window without a wish gets the models. */
export const forgetAskedPart = (): void => void (asked = "model");

const selectOpen = derive([(s) => s.dialog], (dialog) => dialog === "models");
export const useModelsOpen = (): boolean => useStore(selectOpen);
