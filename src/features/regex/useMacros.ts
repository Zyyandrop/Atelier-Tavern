import { selectCard } from "../../state/selectors";
import { useSubstitute } from "../../state/runtime";
import { useStore } from "../../state/store";

/** Fills in macros as the open chat does. */
export const useMacros = () => useSubstitute(useStore(selectCard)?.name ?? "");
