import { buildV3CardJson, exportCardAsJsonBlob } from "../../engine/card-io";
import { gradeCardCraft, type CraftGradeResult } from "../../engine/craft-grader";
import { publishWorkshopCard, publishWorkshopSeries } from "../../engine/platform-http";
import { isSealedCard } from "../../engine/card-crypto";
import type { CardExportProtectionOptions, CharacterCard, ContentRating, LorebookEntry, RegexScript } from "../../types/models";
import { tr } from "../../ui";
import { weightOf } from "./text";

/** What the workshop takes for one card, its picture included. */
export const MAX_BYTES = 128_000;
export const MAX_SERIES = 12;

export const bytesOf = (card: CharacterCard, entries: LorebookEntry[], scripts: RegexScript[]): number =>
  new TextEncoder().encode(JSON.stringify(buildV3CardJson(card, entries, scripts))).length;

/** The grade that the workshop gives a card for how much is written, not for how well. */
export function gradeOf(card: CharacterCard, entries: LorebookEntry[]): CraftGradeResult {
  return gradeCardCraft({
    source: "", remoteId: "", author: card.creator, coverUrl: "", downloadFormat: "json",
    name: card.name, tagline: card.tagline, tags: card.tags,
    description: `${card.description}\n${card.scenario}`,
    firstMesPreview: card.firstMes, firstMesLength: card.firstMes.length,
    tokenCount: weightOf(card, entries).tokens,
    hasLorebook: entries.length > 0, lorebookCount: entries.length,
  });
}

const SECRETS: ReadonlyArray<[RegExp, () => string]> = [
  [/\b(?:sk|rk|pk|key)-[\w-]{16,}|\bAIza[\w-]{30,}/, () => tr("像密钥的一串字", "something like an API key")],
  [/[\w.+-]+@[\w-]+\.[\w.]{2,}/, () => tr("邮箱地址", "an e-mail address")],
  [/(?:^|\D)1[3-9]\d{9}(?:\D|$)/, () => tr("手机号", "a phone number")],
];

/** Private things that were left in a card: whoever gets it can read them. */
export function secretsIn(card: CharacterCard, entries: LorebookEntry[]): string[] {
  const { assets: _assets, ...written } = card;
  const text = JSON.stringify([written, entries.map((e) => [e.title, e.keys, e.content])]);
  return SECRETS.flatMap(([pattern, name]) => (pattern.test(text) ? [name()] : []));
}

/** Why a series can't be published as a whole. Undefined: it can. */
export function seriesObstacle(members: CharacterCard[]): string | undefined {
  if (members.length > MAX_SERIES) return tr(`这个系列超过 ${MAX_SERIES} 张，只能一张一张发。`, `This series has more than ${MAX_SERIES} cards, so they go one by one.`);
  if (members.some(isSealedCard)) return tr("系列里有别人的保护卡，只能单独发这一张。", "The series has someone's protected card in it, so only this card can be published.");
  return undefined;
}

export interface PublishChoice {
  rating: ContentRating;
  workshopTag: string;
  protection: CardExportProtectionOptions;
}

export async function publish(cards: CharacterCard[], seriesName: string | undefined, { rating, workshopTag, protection }: PublishChoice): Promise<void> {
  const texts: string[] = [];
  for (const card of cards) {
    const { blob } = await exportCardAsJsonBlob(card.id, {
      workshopTag, workshopRating: rating, includeWorkshopAvatar: Boolean(card.avatarAssetId), protection,
    });
    if (blob.size > MAX_BYTES) {
      throw new Error(tr(`「${card.name}」有 ${Math.ceil(blob.size / 1000)} KB，工坊最多收 128 KB，要写短一些。`, `“${card.name}” is ${Math.ceil(blob.size / 1000)} KB. The workshop takes 128 KB at most, so it has to be shorter.`));
    }
    texts.push(await blob.text());
  }
  if (seriesName) await publishWorkshopSeries(seriesName, texts);
  else await publishWorkshopCard(texts[0]);
}
