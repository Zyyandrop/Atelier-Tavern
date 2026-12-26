import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { useBackLayer } from "../../state/navigation";
import { activeText } from "../../state/selectors";
import { useStore } from "../../state/store";
import { IconButton, TextInput, useUiLanguage } from "../../ui";

const MARK = "room-found";

/** Marks a word inside of a turn, where the browser can do it without touching the text. */
function mark(turn: HTMLElement | null, word: string): void {
  if (!("highlights" in CSS)) return;
  CSS.highlights.delete(MARK);
  if (!turn || !word) return;
  const ranges: Range[] = [];
  const texts = document.createTreeWalker(turn.querySelector(".turn-body") ?? turn, NodeFilter.SHOW_TEXT);
  for (let node = texts.nextNode(); node; node = texts.nextNode()) {
    const text = (node.textContent ?? "").toLowerCase();
    for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + word.length)) {
      const range = new Range();
      range.setStart(node, at);
      range.setEnd(node, at + word.length);
      ranges.push(range);
    }
  }
  if (ranges.length) CSS.highlights.set(MARK, new Highlight(...ranges));
}

/** Finds words in the chat, from the last message upwards. */
export function Search({ onClose, show }: { onClose: () => void; show: (messageId: string) => HTMLElement | null }) {
  const { t } = useUiLanguage();
  const messages = useStore((s) => s.messages);
  const [text, setText] = useState("");
  const [at, setAt] = useState(0);
  const word = text.trim().toLowerCase();
  const plain = useMemo(
    () => messages.map((m) => ({ id: m.id, text: activeText(m).replace(/<!--[\s\S]*?(?:-->|$)/g, "").toLowerCase() })),
    [messages]
  );
  const found = useMemo(() => (word ? plain.filter((m) => m.text.includes(word)).reverse() : []), [plain, word]);
  const current = found[at]?.id;
  useBackLayer(true, onClose);

  useEffect(() => {
    // Turns further up may have to be made first, which can't be done inside of an effect.
    const frame = requestAnimationFrame(() => mark(current ? show(current) : null, word));
    return () => cancelAnimationFrame(frame);
  }, [current, word, show]);
  useEffect(() => () => mark(null, ""), []);

  const go = (by: number) => found.length && setAt((at + by + found.length) % found.length);
  return (
    <search className="room-search">
      <TextInput
        type="search" autoFocus value={text} aria-label={t("在这段对话里找", "Search this chat")}
        placeholder={t("在这段对话里找…", "Search this chat…")}
        onChange={(value) => {
          setText(value);
          setAt(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) go(e.shiftKey ? -1 : 1);
        }}
      />
      <span className="room-search-count figure" role="status">{word && (found.length ? `${at + 1}/${found.length}` : t("没有", "None"))}</span>
      <IconButton label={t("更早的一处", "Earlier")} disabled={found.length < 2} onClick={() => go(1)}><ChevronUp /></IconButton>
      <IconButton label={t("更晚的一处", "Later")} disabled={found.length < 2} onClick={() => go(-1)}><ChevronDown /></IconButton>
      <IconButton label={t("关闭搜索", "Close search")} onClick={onClose}><X /></IconButton>
    </search>
  );
}
