import { derive, useStore } from "../../state/store";
import { selectApiPreset, selectSettings } from "../../state/selectors";
import { cardTeaser } from "../../engine/card-text";
import { isMostlyChinese, translateTagToZh, usesSmallModel } from "../../engine/small-model-helper";
import type { CharacterCard, DiscoverCardItem } from "../../types/models";
import { tr } from "../../ui";
import { keyOf } from "./results";
import { useDiscover } from "./store";

/** Cards of the library that came from the workshop, by where they came from. */
const selectOwned = derive([(s) => s.cards], (cards) => {
  const owned = new Map<string, CharacterCard>();
  for (const card of cards) {
    if (!card.source || !card.remoteId) continue;
    const key = keyOf({ source: card.source, remoteId: card.remoteId });
    // The newest comes first.
    if (!owned.has(key)) owned.set(key, card);
  }
  return owned;
});
export const useOwned = (): ReadonlyMap<string, CharacterCard> => useStore(selectOwned);

/** How many cards of an entry are in the library already. */
export const ownedCount = (item: DiscoverCardItem, owned: ReadonlyMap<string, CharacterCard>): number =>
  (item.seriesMembers ?? [item]).filter((member) => owned.has(keyOf(member))).length;

/** The names to show: translated ones when the player wants them. */
export function useNames() {
  const audits = useDiscover((s) => s.audits);
  const { smallModelConfig } = useStore(selectSettings);
  const translate = smallModelConfig.autoTranslateZh;
  return {
    translate,
    nameOf: (item: DiscoverCardItem): string =>
      (translate && audits[keyOf(item)]?.nameZh) || item.name,
    taglineOf: (item: DiscoverCardItem): string =>
      (translate && audits[keyOf(item)]?.taglineZh) || cardTeaser({ ...item, opening: item.firstMesPreview }, tr("你", "you")),
    tagOf: (tag: string): string => translateTagToZh(tag, translate),
  };
}

export const isForeign = (item: DiscoverCardItem): boolean =>
  !isMostlyChinese(`${item.description || item.tagline} ${item.firstMesPreview}`);

export function useModelAnswers(): boolean {
  const { smallModelConfig } = useStore(selectSettings);
  return usesSmallModel(smallModelConfig, useStore(selectApiPreset));
}
