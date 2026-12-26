// All shared parts and the chat classes on one page, to design against: parts.html?theme=dark. Not shipped.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ArrowUp, Copy, Inbox, Pencil, Trash2 } from "lucide-react";
import "../../src/looks/2077/look.css";
import "../../src/features/shell/shell.css";
import "../../src/styles/index.css";
import { Avatar, Button, Checkbox, Choices, Disclosure, Empty, Field, IconButton, List, Note, PageHead, Row, Section, Segmented, Select, Slider, Switch, Tabs, Tag, TextArea, TextInput } from "../../src/ui";

document.documentElement.dataset.theme = new URLSearchParams(location.search).get("theme") ?? "dark";
const none = () => {};
function Parts() {
  const [on, setOn] = useState(true);
  return (
    <div className="scroll" style={{ height: "100%", padding: "0 24px", background: "var(--bg)" }}>
      <PageHead title="对话 Chats" about="4 段故事"><IconButton label="edit" pressed><Pencil /></IconButton><Button kind="primary">新对话</Button></PageHead>
      <Tabs label="t" value="a" onChange={none} tabs={[{ id: "a", label: "记忆", count: 3 }, { id: "b", label: "世界书" }, { id: "c", label: "Regex", count: 12 }]} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px 28px", paddingTop: 16 }}>
        <Section title="按键 Keys">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
            <Button kind="primary">开始</Button><Button>取消</Button><Button kind="plain">More</Button><Button kind="danger" icon={<Trash2 />}>删除</Button>
            <Button busy>载入</Button><Button disabled>不可用</Button><IconButton label="c"><Copy /></IconButton>
          </div>
          <Segmented label="s" value="full" onChange={none} options={[{ value: "simple", label: "简洁" }, { value: "full", label: "完整" }, { value: "dev", label: "Developer" }]} />
          <Switch checked={on} onChange={setOn} label="自动归档" help="每十步写一次摘要" /><Switch checked={false} onChange={none} label="Web access" />
          <Checkbox checked onChange={none}>一并删除对话</Checkbox>
          <Choices label="c" value="a" onChange={none} options={[{ value: "a", label: "替我写并发送", help: "Writes and sends for you" }, { value: "b", label: "只往下写" }]} />
          <Slider label="s" value={0.7} min={0} max={1} step={0.1} onChange={none} />
        </Section>
        <Section title="字段 Fields" action={<Button size="small">导入</Button>}>
          <Field label="API Key" help="只存在本机"><TextInput value="" placeholder="sk-…" onChange={none} /></Field>
          <Field label="名称" error="不能为空"><TextInput aria-invalid value="狐狸邮差" onChange={none} /></Field>
          <Select value="a" onChange={none} options={[{ value: "a", label: "fake-large" }]} />
          <TextArea value={"第一行\n第二行"} onChange={none} />
          <Note tone="info">有 2 项高级设置在生效。</Note><Note tone="danger" action={<Button size="small">重试</Button>}>请求失败：401</Note>
          <div style={{ display: "flex", gap: 8 }}><Tag>兽人</Tag><Tag tone="accent">当前</Tag><Tag tone="warn">24k</Tag></div>
          <div className="toast" style={{ position: "static", margin: 0 }}>已保存 Saved</div>
        </Section>
        <Section title="列表 Lists">
          <List>
            <Row lead={<Avatar name="狐" />} title="狐狸邮差 · 倒过来的灯塔" meta="18:42" text="邮差把灯挪近一点。" onClick={none} current />
            <Row lead={<Avatar name="熊" />} title="钟表铺的熊" meta="昨天" text="“它停在三点十七分。”" onClick={none} />
          </List>
          <Disclosure title="高级" defaultOpen>温度与 Top P</Disclosure>
          <Empty icon={<Inbox />} title="还没有对话" text="选一个角色开始"><Button kind="primary">选角色</Button></Empty>
        </Section>
        <div className="room thread-inner" style={{ display: "grid", gap: 14, alignContent: "start" }}>
          <div className="turn turn-reply"><p className="turn-name">狐狸邮差</p><div className="prose"><p>她用袖口擦掉窗台的水珠，把一叠信翻过来。“雾灯号。它末班船的铃声，<strong>你听见了吗</strong>？”</p><blockquote>每个星期五的最后一班，都被划掉了。</blockquote></div></div>
          <div className="turn turn-player"><p className="turn-name">我</p><div className="prose"><p>我没有回答，先去看墙上旧的渡船时刻表。</p></div></div>
          <div className="offers" style={{ display: "grid", gap: 9 }}><button className="offer">扶住相框，让她把纸抽出来</button><button className="offer">Ask who crossed out the ferries</button></div>
          <div className="composer"><div className="composer-box" style={{ display: "flex", padding: 6, alignItems: "end" }}><textarea style={{ flex: 1, border: 0, minHeight: 44, padding: 10 }} placeholder="说点什么…" /><button className="icon-btn composer-send" aria-label="send"><ArrowUp /></button></div></div>
        </div>
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Parts />);
