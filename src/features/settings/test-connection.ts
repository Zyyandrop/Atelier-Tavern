import { estimateCostUsd } from "../../engine/billing";
import { streamChatCompletion } from "../../engine/llm-client";
import { presetNeedsApiKey } from "../../engine/provider-catalog";
import { refreshCredits } from "../../state/data";
import { selectSettings } from "../../state/selectors";
import { errorText, getState } from "../../state/store";
import type { ApiPreset } from "../../types/models";
import { tr } from "../../ui";

export type TestResult =
  | { ok: true; seconds: number; costUsd?: number }
  | { ok: false; why: string; todo: string; raw?: string };

const PATIENCE_MS = 45_000;

/** What went wrong and what helps, from the status that the service gave. */
function explain(raw: string, model: string): { why: string; todo: string } {
  const status = Number(/HTTP\s*(\d{3})/.exec(raw)?.[1]);
  switch (status) {
    case 401:
      return {
        why: tr("密钥不对，或已经失效。", "The key is wrong or no longer valid."),
        todo: tr("重新复制一次密钥，注意不要漏掉开头和结尾。", "Copy the key again, from the first letter to the last."),
      };
    case 402:
      return {
        why: tr("账户里没有余额了。", "There is no credit left on the account."),
        todo: tr("充值以后再测一次。", "Add credit, then test again."),
      };
    case 403:
      return {
        why: tr("服务拒绝了这个密钥。", "The service refused this key."),
        todo: tr("可能是所在地区不支持，或密钥没有这个模型的权限。换一个模型或换一家服务。", "Your region may not be served, or the key may not cover this model. Try another model or service."),
      };
    case 404:
      return {
        why: tr(`找不到「${model}」。`, `There is no “${model}”.`),
        todo: tr("在第三步换一个模型。自己填的地址也再看一眼。", "Choose another model in step 3. If you typed the address, check it too."),
      };
    case 400:
      return {
        why: tr("服务看不懂这个请求。", "The service did not understand the request."),
        todo: tr("多半是模型的名字不对，在第三步换一个。", "The name of the model is probably wrong. Choose another in step 3."),
      };
    case 429:
      return {
        why: tr("请求太多，或免费额度用完了。", "Too many requests, or the free allowance is used up."),
        todo: tr("等一分钟再试。", "Wait a minute, then try again."),
      };
  }
  if (status === 502 || !status) {
    return {
      why: tr("连不上这个服务。", "The service can't be reached."),
      todo: tr("看看网络和代理。本机的模型要先运行起来，地址也要对。", "Check your network. A model on your own computer has to be running, and its address has to be right."),
    };
  }
  return {
    why: tr(`服务出了问题（${status}）。`, `The service has a problem (${status}).`),
    todo: tr("过一会儿再试，或换一个模型。", "Try again in a while, or choose another model."),
  };
}

/** Sends one short real message: only that shows that key, credit and model all work. */
export async function testConnection(preset: ApiPreset, signal: AbortSignal): Promise<TestResult> {
  if (presetNeedsApiKey(preset) && !preset.apiKey.trim()) {
    return { ok: false, why: tr("还没有密钥。", "There is no key yet."), todo: tr("先完成第二步。", "Do step 2 first.") };
  }
  if (!/^https?:\/\//i.test(preset.baseUrl.trim())) {
    return {
      ok: false,
      why: tr("还没有地址。", "There is no address yet."),
      todo: tr("地址以 http:// 或 https:// 开头，服务的说明里有。", "It starts with http:// or https:// and is in the manual of the service."),
    };
  }
  const limit = new AbortController();
  const stop = () => limit.abort();
  signal.addEventListener("abort", stop, { once: true });
  const timer = setTimeout(stop, PATIENCE_MS);
  const begun = Date.now();
  try {
    const { modelPriceTable } = selectSettings(getState());
    const { usage } = await streamChatCompletion(
      { ...preset, maxTokens: 64, thinkingEffort: "off", enableWebSearch: false, enableToolCalling: false, enablePromptCaching: false, enableGeminiFlex: false },
      [{ role: "user", content: "Reply with the single word: ready" }],
      { onDelta: () => {}, onThinkingDelta: () => {} },
      limit.signal,
      { priceTable: modelPriceTable }
    );
    void refreshCredits(preset);
    return {
      ok: true,
      seconds: (Date.now() - begun) / 1000,
      costUsd: usage?.costUsd ?? (usage && estimateCostUsd(usage, preset.model, modelPriceTable)),
    };
  } catch (err) {
    if (limit.signal.aborted && !signal.aborted) {
      return {
        ok: false,
        why: tr("等了很久，没有回音。", "No answer after a long wait."),
        todo: tr("看看网络和代理，或换一个更快的模型。", "Check your network, or choose a faster model."),
      };
    }
    const raw = errorText(err);
    return { ok: false, ...explain(raw, preset.model), raw };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
}
