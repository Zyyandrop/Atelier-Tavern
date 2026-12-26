import type { CharacterCard } from "../types/models";

/*
 * The text of a card, for reading. Cards are written for the model: with tags, markdown, W++ lists and lines
 * like "Name: …". Nobody wants to see that under a picture.
 */

/** Text of a card without markup, with the names filled in. */
export function plainText(raw: string, name: string, you: string): string {
  return raw
    .replace(/\{\{char\}\}|<BOT>/gi, name)
    .replace(/\{\{user\}\}|<USER>/gi, you)
    .replace(/<!--[\s\S]*?(?:-->|$)/g, "")
    .replace(/<(style|script)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, "")
    .replace(/<br\s*\/?>|<\/(?:p|div|li|h[1-6])>/gi, "\n")
    .replace(/<\/?[a-z\u4e00-\u9fff][^<>]*(?:>|$)/gi, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\(https?:[^)]*\)/g, "$1")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&amp;/g, "&")
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
    .replace(/(\*\*|__)(?=\S)([^\n]*?\S)\1/g, "$2")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** What stands before a colon and only says which field of the card follows. */
const KEY = new RegExp(`^(?:${[
  "(?:main |basic |core )?(?:characters?|char|persona|world|story|setting|scenario|profile|overview|summary|synopsis|about|intro(?:duction)?|premise|plot|genre|themes?|tags?|title|info(?:rmation)?|details?|notes?|lore)(?: (?:info(?:rmation)?|settings?|overview|description|details|name|profile))?",
  "(?:creator|author)(?:'s|s)? notes?", "(?:full |real |first |last |nick)?name", "alias(?:es)?", "age", "gender", "sex", "species", "race", "height", "weight",
  "birthday", "nationality", "occupation", "job", "role", "sexuality", "pronouns", "body", "build", "eyes?", "hair", "fur", "clothes", "clothing", "outfit", "appearance",
  "personality", "traits?", "mind", "likes?", "dislikes?", "habits?", "skills?", "speech", "background", "backstory", "history", "relationships?", "location", "time", "description",
  "角色(?:名|名称|设定|信息|简介|介绍)?", "人物(?:设定|信息|简介)?", "姓名", "名字", "名称", "昵称", "别名", "年龄", "性别", "种族", "物种", "身高", "体重", "生日", "职业", "身份", "体型", "外貌", "外观", "毛色",
  "性格", "爱好", "喜好", "喜欢", "讨厌", "背景(?:故事)?", "世界观?(?:设定|背景|信息)?", "设定", "基本信息", "基础信息", "故事(?:背景|简介)?", "剧情(?:简介)?", "简介", "介绍", "描述", "场景", "地点", "时间", "标签", "作者的?(?:话|说明|留言|注)?",
].join("|")})$`, "i");

/** Enough to say something: a few words, not a number or a name. */
const says = (text: string): boolean =>
  (text.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g)?.length ?? 0) + (text.match(/[A-Za-zÀ-žА-я]{2,}/g)?.length ?? 0) * 2 >= 7;

/** The lines of a text that read as sentences. A line that was written for people comes back as it is. */
function sentences(raw: string, name: string, you: string): string[] {
  const text = raw.slice(0, 4000);
  const lines = plainText(
    text
      // Headings say what a part is called, not what it is about.
      .replace(/^[ \t]*#{1,6}[ \t]*([^\n]{0,60})$/gm, (_, title: string) => title.match(/[:：][ \t]*(\S.*)$/)?.[1] ?? "")
      .replace(/^[ \t]*(?:[-*_=~][ \t]*){3,}$|^```.*$/gm, "")
      // W++ and its kin: Key("a" + "b") and [Key: a; …]
      .replace(/([\w /'-]+)\(\s*("[^()]*")\s*\)/g, (_, key: string, values: string) => `\n${key.trim()}: ${values.replace(/"\s*[+,]\s*"/g, ", ").replace(/"/g, "")}\n`)
      .replace(/^[ \t]*\[|\][ \t]*$/gm, ""),
    name, you
  ).split("\n");
  return lines.flatMap((line) => {
    let rest = line.replace(/^[\s>•·◆■*-]+/, "")
      .replace(/\{\{[^{}]*\}\}|[*`~|{}]+/g, " ").replace(/(^|[^\p{L}\p{N}])_+/gu, "$1").replace(/_+(?=[^\p{L}\p{N}]|$)/gu, "")
      .replace(/\s+([.,!?;:，。！？])/g, "$1").replace(/\s+/g, " ").trim();
    let key = false;
    for (let m; (m = rest.match(/^([^:：“”"]{1,32}?)\s*[:：]\s*[-•]?\s*/)) && KEY.test(m[1].trim()); key = true) rest = rest.slice(m[0].length);
    return !rest || KEY.test(rest) || rest === name || ((key || lines.length > 1) && !says(rest)) ? [] : [rest];
  });
}

/** A line about a card that a person can read: from its line, its description, its opening, or else its tags. */
export function cardTeaser(
  card: { name: string; tagline: string; description?: string; opening?: string; tags?: readonly string[] },
  you: string
): string {
  for (const raw of [card.tagline, card.description]) {
    const found = raw ? sentences(raw, card.name, you) : [];
    if (found.length) return found.join(" ").slice(0, 400);
  }
  return sentences(card.opening ?? "", card.name, you)[0] ?? (card.tags ?? []).slice(0, 6).join(" · ");
}

/** The line under the name of a card in the library. A card without one has none here either. */
export const cardLine = (card: CharacterCard, you: string): string =>
  card.tagline.trim() && cardTeaser({ name: card.name, tagline: card.tagline, opening: card.firstMes, tags: card.tags }, you);
