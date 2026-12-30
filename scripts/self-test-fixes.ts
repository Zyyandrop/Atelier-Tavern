// The faults repaired in 4.01.1, each as it was reported.
import assert from "node:assert/strict";
import { chubNodeToCard } from "../src/engine/chub-card";
import { buildProviderRequestBody, temperatureFor } from "../src/engine/prompt-assembler";
import { showUnfinished } from "../src/features/chat/display";
import type { ApiPreset } from "../src/types/models";

const preset = (over: Partial<ApiPreset>): ApiPreset => ({
  id: "p", name: "p", protocol: "openrouter", baseUrl: "https://openrouter.ai/api/v1", apiKey: "k", model: "", temperature: 2, topP: 0.98,
  maxTokens: 1000, thinkingEffort: "off", enablePromptCaching: false, cacheTtl: "5m", openRouterPureLock: false, openRouterProviders: [],
  cachedModels: [], updatedAt: 0, ...over,
} as ApiPreset);
const sent = (over: Partial<ApiPreset>) =>
  buildProviderRequestBody(preset(over), [{ role: "user", content: "你好" }], true) as { temperature?: number; top_p?: number; generationConfig?: { temperature: number } };

export function testFixes(): void {
  // Random words in every language: a temperature set for Gemini went to models that can't take it
  for (const model of [
    "deepseek/deepseek-v4-pro", "deepseek/deepseek-v4.1-flash", "deepseek-chat", "deepseek-ai/DeepSeek-V3", "minimax/minimax-m4", "MiniMax-M4",
    "z-ai/glm-5.3", "THUDM/GLM-4-32B-0414", "moonshotai/kimi-k3", "qwen/qwen3.7-max", "Qwen/Qwen3-235B-A22B", "bytedance-seed/seed-2.0-lite",
    "doubao-seed-code", "tencent/hy4", "xiaomi/mimo-v2.6-pro",
  ]) {
    assert.equal(sent({ model }).temperature, 1, `${model} 的温度必须封顶到 1`);
    assert.equal(temperatureFor({ model, temperature: 0.85 }), 0.85, `${model} 低于 1 的温度不得改动`);
    assert.equal(sent({ model, protocol: "anthropic" }).temperature, 1, `${model} 走 Anthropic 协议也必须封顶`);
  }
  for (const model of ["google/gemini-3.5-pro", "openai/gpt-4.1", "x-ai/grok-4.7", "mistralai/mistral-large", "nousresearch/hermes-4"]) {
    assert.equal(sent({ model }).temperature, 2, `${model} 的温度不得改动`);
  }
  assert.equal(sent({ model: "gemini-3.5-pro", protocol: "gemini" }).generationConfig?.temperature, 2, "Gemini 直连的温度不得改动");

  // Offers that left and came back with every new line
  const rules = { scripts: [], usesDepth: false };
  for (const mark of ["**选项 #**：", "#. ", "**选项 #**: "]) {
    const story = "雨停了。\n\n她把灯挪近一点。\n\n";
    const whole = story + ["推门出去看看是谁", "问她信封里装了什么", "先把灶上的水提下来", "不说话，翻到背面"].map((c, i) => mark.replace("#", String(i + 1)) + c).join("\n");
    let most = 0;
    for (let n = story.length; n <= whole.length; n++) {
      const { actionChoices, cleanNarrative } = showUnfinished(whole.slice(0, n), rules, "狐狸");
      assert.ok(actionChoices.length >= most, `选项写到一半不得消失：${JSON.stringify(whole.slice(story.length, n))}`);
      assert.doesNotMatch(cleanNarrative, /选项|推门|^\d/m, `选项不得先闪成正文：${JSON.stringify(whole.slice(story.length, n))}`);
      most = actionChoices.length;
    }
    assert.equal(most, 4);
  }

  // Cards of Chub whose picture is not there (404)
  const card = chubNodeToCard({
    topics: ["Wolf"],
    definition: { name: "Fang", personality: "描述", tavern_personality: "性格", first_message: "开场", example_dialogs: "例", description: "作者的话", alternate_greetings: ["二"], embedded_lorebook: { entries: [] } },
  }, "someone/fang-1") as { spec: string; data: Record<string, unknown> };
  assert.equal(card.spec, "chara_card_v2");
  assert.deepEqual([card.data.name, card.data.description, card.data.first_mes, card.data.creator_notes, card.data.creator], ["Fang", "描述", "开场", "作者的话", "someone"]);
  assert.equal(chubNodeToCard({ definition: null }, "a/b"), null, "没有公开内容的卡必须明确报错，不得导入空卡");
  console.log("✓ 4.01.1 修复：国模温度封顶、选项不再跳动、Chub 备用下载");
}

if (process.argv[1]?.includes("self-test-fixes")) testFixes();
