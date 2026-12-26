import { Fragment, memo, useMemo, type CSSProperties, type ReactNode } from "react";
import { isNativeAndroid } from "../../engine/platform-http";
import { splitHtmlBlocks } from "../../engine/regex-pipeline";
import { sanitizeHtml } from "../../engine/sanitize-html";
import { HtmlFragment } from "../../ui";

/** Pictures come through the local server, which the packed app for Android does not have. */
const pictureUrl = (url: string) => (isNativeAndroid() ? url : `/api/media?url=${encodeURIComponent(url)}`);

const breaks = (text: string): ReactNode[] =>
  text.split("\n").flatMap((line, i) => (i ? [<br key={`b${i}`} />, line] : [line]));

const MARKS =
  /\*\*\*([^*]+)\*\*\*|\*\*((?:[^*]|\*(?!\*))+)\*\*|\*([^*\n]+)\*|`([^`\n]+)`|~~([^~\n]+)~~|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(“[^“”\n]*”|「[^「」\n]*」|『[^『』\n]*』|"[^"\n]+")/;

/** Bold, italics, code, links; and speech, so that a look can set it apart. */
function marks(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let rest = text;
  for (let i = 0; rest; i++) {
    const found = MARKS.exec(rest);
    if (!found) {
      out.push(<Fragment key={i}>{breaks(rest)}</Fragment>);
      break;
    }
    if (found.index) out.push(<Fragment key={`t${i}`}>{breaks(rest.slice(0, found.index))}</Fragment>);
    const [all, both, strong, em, code, del, label, href, said] = found;
    if (both) out.push(<strong key={i}><em>{marks(both)}</em></strong>);
    else if (strong) out.push(<strong key={i}>{marks(strong)}</strong>);
    else if (em) out.push(<em key={i}>{marks(em)}</em>);
    else if (code) out.push(<code key={i}>{code}</code>);
    else if (del) out.push(<del key={i}>{marks(del)}</del>);
    else if (href) out.push(<a key={i} href={href} target="_blank" rel="noopener noreferrer nofollow">{label}</a>);
    else if (said) out.push(<span key={i} className="said">{said[0]}{marks(said.slice(1, -1))}{said[said.length - 1]}</span>);
    rest = rest.slice(found.index + all.length);
  }
  return out;
}

const INLINE = new Set([
  "SPAN", "B", "STRONG", "I", "EM", "U", "S", "DEL", "INS", "SMALL", "BIG", "SUB", "SUP", "MARK", "Q", "CITE",
  "CODE", "KBD", "RUBY", "RB", "RT", "RP",
]);
const STYLES = ["color", "backgroundColor", "fontWeight", "fontStyle", "fontSize", "textDecoration", "opacity", "letterSpacing"] as const;

/** Cleaned HTML inside of a paragraph as elements: the tags of writing, with the styles of writing. */
function elements(nodes: Iterable<ChildNode>): ReactNode[] {
  return Array.from(nodes, (node, i) => {
    if (node.nodeType === Node.TEXT_NODE) return <Fragment key={i}>{marks(node.textContent ?? "")}</Fragment>;
    if (!(node instanceof HTMLElement)) return null;
    if (node.tagName === "BR") return <br key={i} />;
    const inside = elements(node.childNodes);
    if (node instanceof HTMLImageElement) {
      return /^https?:/.test(node.src) ? <img key={i} src={pictureUrl(node.src)} alt={node.alt} loading="lazy" /> : null;
    }
    if (node instanceof HTMLAnchorElement && /^https?:/.test(node.href)) {
      return <a key={i} href={node.href} target="_blank" rel="noopener noreferrer nofollow">{inside}</a>;
    }
    const style: CSSProperties = {};
    for (const name of STYLES) if (node.style[name]) Object.assign(style, { [name]: node.style[name] });
    const color = node.tagName === "FONT" && node.getAttribute("color");
    if (color) style.color = color;
    const Tag = (INLINE.has(node.tagName) ? node.tagName.toLowerCase() : "span") as "span";
    return <Tag key={i} style={style}>{inside}</Tag>;
  });
}

function inline(text: string): ReactNode[] {
  if (!/<\/?[a-z]/i.test(text)) return marks(text);
  // A mark may begin before a tag and end behind it.
  const marked = text
    .replace(/\*\*((?:<[^>]*>|[^*<])+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*((?:<[^>]*>|[^*<\n])+?)\*/g, "<em>$1</em>");
  return elements(new DOMParser().parseFromString(sanitizeHtml(marked), "text/html").body.childNodes);
}

const SCENE_BREAK = /^[ \t]*(?:\*(?:[ \t]*\*){2,}|-(?:[ \t]*-){2,}|_(?:[ \t]*_){2,})[ \t]*$/;
const SPLIT = /(^[ \t]*(?:\*(?:[ \t]*\*){2,}|-(?:[ \t]*-){2,}|_(?:[ \t]*_){2,})[ \t]*$)|(^```[^\n]*\n[\s\S]*?(?:^```[ \t]*$|$(?![\s\S])))|\n[ \t]*\n+/m;
const LIST_LINE = /^\s*(?:[-*•+]|\d{1,3}[.)、])\s+/;

/** What a paragraph begins with, for looks that hang the mark of speech in the margin. */
const beginning = (text: string) => {
  const first = text.replace(/^(?:\s|\*|<[^>]*>)+/, "")[0];
  return first === "“" ? "quote" : first === "「" || first === "『" ? "bracket" : undefined;
};

const Block = memo(function Block({ text }: { text: string }) {
  if (SCENE_BREAK.test(text)) return <div className="scene-break" role="separator" />;
  const fence = /^```[^\n]*\n([\s\S]*?)(?:\n?```\s*)?$/.exec(text);
  if (fence) return <pre className="mono">{fence[1]}</pre>;
  if (/^\s*>/.test(text)) return <blockquote>{inline(text.replace(/^\s*>[ \t]?/gm, ""))}</blockquote>;
  const picture = /^!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)$/.exec(text.trim());
  if (picture) {
    return (
      <figure>
        <img src={pictureUrl(picture[2])} alt={picture[1]} loading="lazy" />
        {picture[1] && <figcaption>{picture[1]}</figcaption>}
      </figure>
    );
  }
  const heading = /^\s*#{1,6}[ \t]+([^\n]+)(?:\n([\s\S]+))?$/.exec(text);
  if (heading) {
    return (
      <>
        <h4>{inline(heading[1])}</h4>
        {heading[2]?.trim() && <Block text={heading[2]} />}
      </>
    );
  }
  const lines = text.split("\n").filter((line) => line.trim());
  if (lines.length > 1 && lines.every((line) => LIST_LINE.test(line))) {
    const Tag = /^\s*\d/.test(lines[0]) ? "ol" : "ul";
    return <Tag>{lines.map((line, i) => <li key={i}>{inline(line.replace(LIST_LINE, ""))}</li>)}</Tag>;
  }
  return <p data-begins={beginning(text)}>{inline(text.trim())}</p>;
});

/** The text of a turn: paragraphs, and blocks of HTML where they stand. */
export const Prose = memo(function Prose({ text, live, className = "prose" }: {
  text: string;
  live?: boolean;
  className?: string;
}) {
  const parts = useMemo(() => splitHtmlBlocks(text.replace(/\r\n?/g, "\n")), [text]);
  return (
    <div className={className} data-live={live || undefined}>
      {parts.flatMap((part, i) =>
        part.kind === "html"
          ? [<HtmlFragment key={i} html={part.text} />]
          : part.text.split(SPLIT).filter((block) => block?.trim())
              .map((block, k) => <Block key={`${i}-${k}`} text={block.replace(/^\n+|\n+$/g, "")} />)
      )}
    </div>
  );
});
