import { Fragment } from "react";
import { splitHtmlBlocks } from "../../engine/regex-pipeline";
import { HtmlFragment } from "../../ui";

const INLINE = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`\n]+`)/g;

function Line({ text }: { text: string }) {
  return text.split(INLINE).map((part, i) =>
    /^\*\*.+\*\*$/s.test(part) ? <strong key={i}>{part.slice(2, -2)}</strong>
    : /^\*.+\*$/.test(part) ? <em key={i}>{part.slice(1, -1)}</em>
    : /^`.+`$/.test(part) ? <code key={i}>{part.slice(1, -1)}</code>
    : <Fragment key={i}>{part}</Fragment>
  );
}

/** A text about as it looks in the chat: paragraphs, emphasis, quotes, and HTML where it stands. */
export function MessagePreview({ text }: { text: string }) {
  return (
    <div className="prose regex-message">
      {splitHtmlBlocks(text).map((part, i) =>
        part.kind === "html" || /<[a-z][^>]*>/i.test(part.text)
          ? <HtmlFragment key={i} html={part.kind === "html" ? part.text : part.text.trim().replace(/\n/g, "<br>")} />
          : part.text.split(/\n{2,}/).filter((p) => p.trim()).map((paragraph, j) => {
              const trimmed = paragraph.trim();
              if (/^([-*])(\s*\1){2,}$/.test(trimmed)) return <hr key={`${i}-${j}`} />;
              return trimmed.startsWith(">")
                ? <blockquote key={`${i}-${j}`}><Line text={trimmed.replace(/^>\s?/gm, "")} /></blockquote>
                : <p key={`${i}-${j}`}><Line text={trimmed} /></p>;
            })
      )}
    </div>
  );
}
