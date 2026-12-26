import type { AppSettings, CharacterCard, RegexScript } from "../types/models";
import { upgradeRegexScript, type LegacyRegexScript } from "../engine/st-regex";

interface V3Data {
  settings: AppSettings[];
  regexScripts: Array<RegexScript | LegacyRegexScript>;
  cards: CharacterCard[];
}

/** True for settings written before version 4. */
export function isV3Settings(settings: AppSettings): boolean {
  return settings.uiMode === undefined;
}

/**
 * Brings the data of version 3 to version 4. Nothing may work differently
 * afterwards: scripts that ran keep running, and everything stays visible.
 */
export function upgradeToV4({ settings, regexScripts, cards }: V3Data): {
  settings: AppSettings[];
  regexScripts: RegexScript[];
} {
  const scripts = regexScripts.map(upgradeRegexScript);
  const owners = [
    ...new Set([
      ...scripts.flatMap((script) => (script.cardId ? [script.cardId] : [])),
      ...cards.filter((card) => card.protection?.sealedRegexCount).map((card) => card.id),
    ]),
  ];
  return {
    regexScripts: scripts,
    settings: settings.map((s) =>
      isV3Settings(s)
        ? { ...s, uiMode: "full", allowedRegexOwners: owners, askedRegexOwners: owners }
        : s
    ),
  };
}
