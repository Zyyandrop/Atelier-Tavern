import type { ContentRating } from "../types/models";

export interface ContentRatingOption {
  id: ContentRating;
  shortLabel: string;
  label: string;
  desc: string;
  caution?: boolean;
}

export const CONTENT_RATING_OPTIONS: ContentRatingOption[] = [
  {
    id: "12+",
    shortLabel: "12+",
    label: "12+ · 纯净全年龄",
    desc: "禁止任何性暗示与擦边内容，专注纯粹剧情、冒险与日常互动。",
  },
  {
    id: "16+",
    shortLabel: "16+",
    label: "16+ · 情感轻暧昧",
    desc: "允许少量浪漫张力与含蓄情感暗示，避免直接露骨描写。",
  },
  {
    id: "18+",
    shortLabel: "18+",
    label: "18+ · 成人自由",
    desc: "关闭应用层额外过滤限制，以所选 AI 模型自身的原生安全红线为标准。",
  },
  {
    id: "18+_intense",
    shortLabel: "18+ 慎选",
    label: "18+ 慎选 · 直白硬核",
    desc: "面向成年人的强烈戏剧冲突、暗黑写实与更直接风格（仍遵守所选 AI 模型的原生安全红线）。",
    caution: true,
  },
];

export function ratingAllowsNsfwDiscover(rating?: ContentRating): boolean {
  return rating === "18+" || rating === "18+_intense";
}

export function buildContentRatingDirective(rating?: ContentRating): string {
  switch (rating || "12+") {
    case "12+":
      return `[Content Rating: 12+ Clean Story Mode]
Keep the narrative strictly PG-12 / all-ages. Do NOT include any sexual hints, suggestive banter, or explicit content. Focus entirely on story, worldbuilding, characterization, and wholesome/dramatic adventure.`;
    case "16+":
      return `[Content Rating: 16+ Mild Romantic Tension]
Romantic atmosphere, emotional intimacy, and light suggestive tension are allowed where natural to the story, but keep descriptions tasteful and restrained; avoid explicit or graphic sexual depictions.`;
    case "18+":
      return `[Content Rating: 18+ Mature Narrative]
This is a mature adult fiction session. No extra PG-12/PG-16 toning-down is required beyond your own built-in model safety boundaries. Write naturally and faithfully to the character and adult storyline.`;
    case "18+_intense":
      return `[Content Rating: 18+ Intense & Direct Dark-Realism Narrative]
This is an adult fiction session favoring raw, direct, high-intensity literary prose, visceral dramatic tension, dark fantasy stakes, and unvarnished emotional/physical realism while remaining within your native model safety boundaries. Avoid softening or sanitizing adult dramatic tone.`;
  }
}
