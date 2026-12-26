// A model that costs nothing: answers like an OpenAI-compatible server, with
// canned text. For looking at the interface and testing the flow of a chat.
//   node scripts/ui/fake-model.mjs [port]
// Words in the last message steer it: "慢" slow, "错误" an error, "空" nothing.
import { createServer } from "node:http";

const PORT = Number(process.argv[2]) || 3899;
const REPLIES = [
  `*雨点敲着窗。* 狐狸邮差把灯往你这边推了推，影子跟着晃了一下。

“那就从第一封说起。”她抽出最上面的信封，火漆已经裂了，“寄信的人没留名字，只画了一只背着壳的船。你见过这种记号吗？”

灶上的水开了，她没有去管。

<details><summary>状态</summary>时间：亥时三刻 · 地点：渡口邮局 · 好感：+1</details>

**选项 1**: 说你在旧码头的木桩上见过同样的记号
**选项 2**: 先去把灶上的水提下来
**选项 3**: 问她为什么偏偏把这封信留到今晚
**选项 4**: 不说话，把信封翻到背面`,
  `门外有脚步声，停在台阶下，又退了回去。

她竖起耳朵听了一会儿，尾巴尖慢慢放平。“是巡夜的。他每晚都走到第三级台阶。”

她压低声音：“今晚他只走了两级。”

---

灯芯噼啪响了一声。

**选项 1**: 吹灭油灯，和她一起躲到柜台后
**选项 2**: 推门出去，叫住巡夜的人
**选项 3**: 问她第三级台阶下面藏着什么`,
];
const DRAFT = "我把信封翻到背面，用拇指擦掉那层潮气，“这不是船，是灯塔倒过来的样子。”";
const THOUGHTS = "先接住玩家的动作，再推进一点线索；保持三到五段，结尾给出可以选的行动。";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let count = 0;

createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (req.url.includes("/models")) {
    res.setHeader("content-type", "application/json");
    return res.end(JSON.stringify({ data: ["fake-large", "fake-small"].map((id) => ({ id, object: "model" })) }));
  }
  const body = JSON.parse(Buffer.concat(chunks).toString() || "{}");
  const all = JSON.stringify(body.messages ?? body);
  const said = (body.messages ?? []).filter((m) => m.role !== "system");
  const last = JSON.stringify(said.slice(-2).filter((m) => m.role === "user"));
  if (last.includes("错误")) {
    res.writeHead(429, { "content-type": "application/json" });
    return res.end(JSON.stringify({ error: { message: "Rate limit exceeded (fake model)" } }));
  }
  const draft = all.includes("[代写：");
  const text = last.includes("空") ? "" : draft ? DRAFT : REPLIES[count++ % REPLIES.length];
  const usage = { prompt_tokens: Math.round(all.length / 2), completion_tokens: Math.round(text.length / 1.5), total_tokens: 0 };
  usage.total_tokens = usage.prompt_tokens + usage.completion_tokens;
  if (!body.stream) {
    res.setHeader("content-type", "application/json");
    return res.end(JSON.stringify({ id: "fake", choices: [{ message: { role: "assistant", content: text }, finish_reason: "stop" }], usage }));
  }
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
  const send = (delta, extra = {}) => res.write(`data: ${JSON.stringify({ id: "fake", choices: [{ index: 0, delta, ...extra }] })}\n\n`);
  const pause = last.includes("慢") ? 120 : 12;
  for (const part of THOUGHTS.match(/.{1,6}/gu)) { send({ reasoning_content: part }); await sleep(pause); }
  for (const part of text.match(/[\s\S]{1,5}/gu) ?? []) {
    if (res.destroyed) return;
    send({ content: part });
    await sleep(pause);
  }
  send({}, { finish_reason: "stop" });
  res.write(`data: ${JSON.stringify({ id: "fake", choices: [], usage })}\n\n`);
  res.end("data: [DONE]\n\n");
}).listen(PORT, "127.0.0.1", () => console.log(`fake model on http://127.0.0.1:${PORT}/v1`));
