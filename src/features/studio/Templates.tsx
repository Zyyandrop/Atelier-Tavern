import type { CharacterCard } from "../../types/models";
import { Button, confirm, Section, useUiLanguage } from "../../ui";
import { editCard } from "./edits";

const COMMENT_BLOCK = `<!--
📚 Lorebook Index（每回合原样抄）：条目1, 条目2
📍 Current：[{{user}} | 回合X | 当前章节 · Step X | 自由模式]
📖 Plot Basis：[对照剧情表或自由探索当前进度]
🎲 Event_Pool（每回合现算）：
- 候选日常/剧情互动 1（45%）
- 候选日常/剧情互动 2（35%）
- 环境与暗线微变动（20%）
-->`;

const STATUS_PANEL = `<hidden_state>
<div class="stat-panel">
  <div class="stat-head"><span>当前地点</span><span>时间 · 天气</span></div>
  <div class="stat-grid">
    <div><label>角色关系</label><strong>初识 · 审慎</strong></div>
    <div><label>耳尾与神态</label><strong>耳朵微动 · 尾尖轻摆</strong></div>
    <div><label>当前线索</label><strong>待探索</strong></div>
    <div><label>暗线状态</label><strong>平静</strong></div>
  </div>
</div>
<style>
  .stat-panel { font-size: 13px; }
  .stat-head { display:flex; justify-content:space-between; font-weight:600; opacity:.8; margin-bottom:8px; padding-bottom:6px; border-bottom:1px solid rgba(128,128,160,.25); }
  .stat-grid { display:grid; grid-template-columns:repeat(2,1fr); gap:8px 12px; }
  .stat-grid label { display:block; font-size:12.5px; opacity:.62; }
</style>
</hidden_state>`;

const FOUR_PARTS = `每条回复严格按四部分输出：①隐藏推演块 → ②剧情演绎 → ③行动选项 → ④状态栏。
① 写在 <!-- ... --> 里（玩家不可见，自动折叠），记录 Lorebook Index / Current / Plot Basis / Event_Pool；
② 正文细腻推进 Furry 兽人剧情，融入毛发质感、耳尾神态与知情边界，绝不代写 {{user}} 的台词与决定；
③ 正文末尾给出 2-3 条编号行动选项（1. / 2. / 3.），支持玩家一键点击；
④ 末尾输出 <hidden_state>...</hidden_state> 状态面板。`;

/** Ready-made pieces of the protocol that the app folds away or shows as a panel. */
export function Templates({ card }: { card: CharacterCard }) {
  const { t } = useUiLanguage();
  const hasComment = card.firstMes.includes("<!--");
  const hasStatus = card.firstMes.includes("<hidden_state>");
  const applyFormat = async () => {
    const yes = !card.responseFormat.trim() || await confirm({
      title: t("换掉现在的回复格式？", "Replace the present reply format?"),
      text: t("已经写的格式会被模板盖掉。", "What is written there now is replaced by the template."),
      confirm: t("换掉", "Replace"),
    });
    if (yes) await editCard(card.id, { responseFormat: FOUR_PARTS });
  };
  return (
    <Section
      className="studio-templates"
      title={t("协议模板", "Protocol templates")}
      about={t("<!-- --> 会折叠起来，<hidden_state> 显示成状态栏，编号的行动变成按钮。", "<!-- --> is folded away, <hidden_state> becomes a panel, numbered actions become buttons.")}
    >
      <div className="studio-buttons">
        <Button size="small" onClick={() => void applyFormat()}>{t("四段式格式", "Four-part format")}</Button>
        <Button size="small" disabled={hasComment} onClick={() => void editCard(card.id, (now) => ({ firstMes: `${COMMENT_BLOCK}\n${now.firstMes}` }))}>
          {hasComment ? t("开场已有推演块", "Opening has a planning block") : t("开场加推演块", "Planning block in the opening")}
        </Button>
        <Button size="small" disabled={hasStatus} onClick={() => void editCard(card.id, (now) => ({ firstMes: `${now.firstMes}\n\n${STATUS_PANEL}` }))}>
          {hasStatus ? t("开场已有状态栏", "Opening has a status panel") : t("开场加状态栏", "Status panel in the opening")}
        </Button>
      </div>
    </Section>
  );
}
