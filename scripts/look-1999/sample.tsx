// All shared parts and the classes of a chat, to design against. Not shipped:
//   /scripts/look-1999/sample.html on the dev server, or ATELIER_UI_URL for scripts/ui/shot.mjs
import { useEffect, useLayoutEffect, useState, type UIEvent } from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/source-serif-4/index.css";
import "@fontsource/noto-serif-sc/400.css";
import "@fontsource/noto-serif-sc/600.css";
import "lxgw-wenkai-webfont/lxgwwenkai-regular.css";
import { ArrowLeft, Ellipsis, Mail, Pencil, Plus, Send, Star, Trash2 } from "lucide-react";
import { ensureSeedData } from "../../src/db/seed";
import { Nav } from "../../src/features/shell/Nav";
import { lookOf } from "../../src/looks";
import { reloadAll } from "../../src/state/data";
import { closeDetail, openDetail, openWorkbench, closeWorkbench, WIDE } from "../../src/state/navigation";
import { selectSettings } from "../../src/state/selectors";
import { notify, setState, useStore, type Section as Part } from "../../src/state/store";
import {
  Avatar, Button, Checkbox, Choices, cx, Disclosure, Empty, Field, IconButton, List, MenuButton, Note, PageHead, QuestionHost, Row, Section,
  Segmented, Select, Sheet, Slider, Switch, Tabs, Tag, TextArea, TextInput, useMedia, useUiLanguage,
} from "../../src/ui";
import { SECTION_LIST } from "../../src/features/shell/sections";
import "../../src/features/shell/shell.css";
import "../../src/styles/index.css";
import "./sample.css";

function Side({ part }: { part: Part }) {
  const { t } = useUiLanguage();
  const [at, setAt] = useState(0), [kind, setKind] = useState("a");
  const rows = [[t("狐狸邮差 · 倒过来的灯塔", "The fox postman"), t("邮差把灯挪近一点。", "He moves the lamp closer."), "17:42"], [t("海雾镇夜谈", "Night talk in Mist Harbour"), t("老狼往炉子里添了一块柴。", "The old wolf feeds the stove."), "16:10"], [t("钟表铺的熊", "The clockmaker bear"), t("“它停在三点十七分。”", "It stopped at 3:17."), t("昨天", "Yesterday")], [t("水獭领航员", "The otter pilot"), t("认得每一条暗流", "Knows every current"), "12/18"]];
  return (
    <div className="stage-scroll"><PageHead title={SECTION_LIST.find((s) => s.id === part)!.name()}><IconButton label={t("新建", "New")}><Plus /></IconButton></PageHead>
      <div className="side-pad">
        <Segmented label="a" value={kind} onChange={setKind} options={[{ value: "a", label: t("最近", "Recent") }, { value: "b", label: t("角色", "Cards") }, { value: "c", label: t("分组", "Groups") }]} />
        <List>{rows.map(([a, b, c], i) => <Row key={i} current={i === at} lead={<Avatar name={a} />} title={a} text={b} meta={c} onClick={() => { setAt(i); void openDetail(part); }} />)}</List>
      </div>
    </div>
  );
}

function Letter() {
  const { t } = useUiLanguage();
  const wide = useMedia(WIDE), bench = useStore((s) => s.workbenchOpen), [text, setText] = useState("");
  return (
    <section className="room">
      <header className="room-head">{!wide && <IconButton label="back" onClick={closeDetail}><ArrowLeft /></IconButton>}<h1 className="room-title">{t("狐狸邮差 · 倒过来的灯塔", "The fox postman")}</h1><IconButton label="bench" pressed={bench} onClick={() => (bench ? void closeWorkbench() : openWorkbench())}><Pencil /></IconButton></header>
      <div className="thread"><div className="thread-inner">
        <article className="turn turn-reply"><p className="turn-name">{t("狐狸邮差", "Fox postman")}</p><div className="prose"><p>{t("雨把渡口的灯晕开了一圈。狐狸邮差从门里探出头，把挂着门铃的绳子往旁边拨了拨。", "Rain blurs the lamp over the ferry. The fox leans out of the door and pushes the bell rope aside.")}</p><p>{t("“进来吧。今晚收不到信的人，都可以先喝一杯热茶。”", "“Come in. Whoever gets no letter tonight gets a cup of tea.”")}</p></div></article>
        <article className="turn turn-player"><p className="turn-name">{t("我", "Me")}</p><div className="prose"><p>{t("我把伞靠在门边，“我在找一封寄给已经搬走的人的信。”", "I lean my umbrella on the door. “I am looking for a letter to someone who has moved away.”")}</p></div></article>
        <article className="turn turn-reply"><p className="turn-name">{t("狐狸邮差", "Fox postman")}</p><div className="prose"><p>{t("时刻表的木框被海风吹得有些变形。每个星期五的最后一班，都被同样的笔迹划掉了。", "The frame of the timetable is bent by the sea wind. The last boat of every Friday is crossed out by the same hand.")}</p></div>
          <div className="offers">{[t("扶住相框，示意她把后面的纸抽出来", "Hold the frame so she can pull out the paper"), t("问她是谁划掉了这些班次", "Ask who crossed out the boats")].map((o) => <button type="button" className="offer" key={o}>{o}</button>)}</div></article>
        <p className="thinking">{t("正在写…", "Writing …")}</p>
      </div></div>
      <footer className="composer"><div className="composer-box"><TextArea rows={1} value={text} onChange={setText} placeholder={t("写下你的行动", "What do you do?")} /><button type="button" className="composer-send" aria-label="send"><Send /></button></div></footer>
    </section>
  );
}

function Parts() {
  const { t } = useUiLanguage();
  const wide = useMedia(WIDE), [on, setOn] = useState(true), [tab, setTab] = useState("a"), [v, setV] = useState(0.8), [open, setOpen] = useState(false), [c, setC] = useState("a"), [text, setText] = useState(t("总在黄昏后出现，说话很慢，记得每一个来过的人。", "Comes after dusk, speaks slowly, remembers everyone who was here."));
  return (
    <div className="scroll"><div className="page">
      {!wide && <header className="page-bar"><IconButton label="back" onClick={closeDetail}><ArrowLeft /></IconButton>{t("全部部件", "All parts")}</header>}
      <PageHead title={t("外观与阅读", "Look and reading")} about={t("改动会马上生效。", "Changes take effect at once.")}><MenuButton label="menu" icon={<Ellipsis />} items={[{ label: t("编辑", "Edit"), icon: <Pencil />, onSelect() {} }, { label: t("完整", "Full"), checked: true, onSelect() {} }, { label: t("删除", "Delete"), icon: <Trash2 />, danger: true, separated: true, onSelect() {} }]} /></PageHead>
      <Tabs label="tabs" value={tab} onChange={setTab} tabs={[{ id: "a", label: t("角色", "Character") }, { id: "b", label: t("世界书", "Lore"), count: 4 }, { id: "c", label: t("开场", "Openings") }]} />
      <div className="sample-grid">
        <Section title={t("按钮", "Buttons")}><div className="sample-line"><Button kind="primary" onClick={() => setOpen(true)}>{t("打开信纸", "Open a sheet")}</Button><Button icon={<Star />}>{t("收藏", "Keep")}</Button><Button kind="plain" onClick={() => notify(t("已保存", "Saved"))}>{t("看提示", "Show a note")}</Button><Button kind="danger" size="small">{t("删除", "Delete")}</Button><Button disabled>{t("不可用", "Not now")}</Button><Button size="small" busy>{t("读取", "Loading")}</Button></div></Section>
        <Section title={t("填写", "Fields")}><Field label={t("名字", "Name")} help={t("显示在对话里。", "Shown in the chat.")}><TextInput value={t("狐狸邮差", "Fox postman")} onChange={() => {}} /></Field><Field label={t("描述", "Description")}><TextArea value={text} onChange={setText} rows={3} /></Field><Field label={t("模型", "Model")} error={t("这个模型没有回应。", "This model does not answer.")}><Select value="a" onChange={() => {}} options={[{ value: "a", label: "fake-large" }]} /></Field></Section>
        <Section title={t("选择", "Choices")}><Switch checked={on} onChange={setOn} label={t("自动推进", "Autopilot")} help={t("每轮之间可以取消。", "Can be called off between rounds.")} /><Switch checked={!on} onChange={(x) => setOn(!x)} label={t("联网", "Go online")} /><Checkbox checked={on} onChange={setOn}>{t("记住这个选择", "Remember this")}</Checkbox><Choices label="c" value={c} onChange={setC} options={[{ value: "a", label: t("简洁", "Simple"), help: t("只留下玩需要的。", "Only what you need to play.") }, { value: "b", label: t("完整", "Full") }]} /><Slider label="s" value={v} min={0} max={2} step={0.1} onChange={setV} format={(x) => x.toFixed(1)} /></Section>
        <Section title={t("内容", "Content")}><div className="sample-line"><Tag>{t("剧情", "Story")}</Tag><Tag tone="accent">{t("治愈", "Warm")}</Tag><Tag tone="warn">{t("草稿", "Draft")}</Tag></div><Note tone="warn" action={<Button size="small">{t("重试", "Again")}</Button>}>{t("余额不多了。", "Little credit is left.")}</Note><Disclosure title={t("高级设置", "Advanced")} meta="3" defaultOpen>{t("温度与 Top P。", "Temperature and Top P.")}</Disclosure><Empty icon={<Mail />} title={t("还没有信", "No letters yet")} text={t("从一张角色卡开始。", "Start with a card.")}><Button kind="primary">{t("开始对话", "Start a chat")}</Button></Empty></Section>
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title={t("给对话改名", "Rename the chat")} size="small" footer={<><Button onClick={() => setOpen(false)}>{t("取消", "Cancel")}</Button><Button kind="primary" onClick={() => setOpen(false)}>{t("保存", "Save")}</Button></>}><Field label={t("名字", "Name")}><TextInput value={t("倒过来的灯塔", "The lighthouse upside down")} onChange={() => {}} /></Field></Sheet>
    </div></div>
  );
}

function Sample() {
  const { section, ready, toast } = useStore((s) => s), detail = useStore((s) => s.detail[s.section]), bench = useStore((s) => s.workbenchOpen && s.section === "chat");
  const { theme, uiStyle } = useStore(selectSettings), wide = useMedia(WIDE), { language } = useUiLanguage(), [pressed, setPressed] = useState<Part | null>(null), { Scene } = lookOf(uiStyle);
  useLayoutEffect(() => { Object.assign(document.documentElement.dataset, { theme, look: uiStyle }); document.documentElement.lang = language; }, [theme, uiStyle, language]);
  useEffect(() => void ensureSeedData().then(() => reloadAll()).then(() => setState({ ready: true })), []);
  if (!ready) return null;
  const onScroll = (e: UIEvent<HTMLElement>) => { const a = e.target as HTMLElement; if (a.classList.contains("stage-scroll")) e.currentTarget.style.setProperty("--scrolled", `${a.scrollTop}px`); };
  return (
    <><div className={cx("shell", wide ? "is-wide" : "is-narrow", !wide && !detail && "is-top")} data-section={section} data-bench={bench || undefined} onScrollCapture={onScroll}>
      {(wide || !detail) && <Nav onPress={setPressed} />}
      {Scene && (wide || !detail) && <div className="stage" aria-hidden><Scene section={section} theme={theme} pressed={pressed} /></div>}
      {(wide || !detail) && <aside className="side" key={`s-${section}`}><Side part={section} /></aside>}
      {(wide || detail) && !(bench && !wide) && <main className="main" key={section}>{section === "chat" ? <Letter /> : <Parts />}</main>}
      {bench && <aside className="bench"><header className="bench-head"><h2 className="section-title">{language === "en" ? "Workbench" : "工作台"}</h2></header><div className="bench-body side-pad"><Side part="studio" /></div></aside>}
    </div><QuestionHost />{toast && <div className="toast" key={toast.id}>{toast.text}</div>}</>
  );
}
ReactDOM.createRoot(document.getElementById("root")!).render(<Sample />);
