import { selectPromptPreset } from "../../../state/selectors";
import { useStore } from "../../../state/store";
import type { PromptBlockKind } from "../../../types/models";

/** Whether the prompt preset in use has this part, and has it switched on. */
export const useBlockOn = (kind: PromptBlockKind): boolean =>
  useStore((s) => selectPromptPreset(s)?.blocks.some((b) => b.kind === kind && b.enabled) ?? true);
