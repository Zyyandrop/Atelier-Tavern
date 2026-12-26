import { useEffect, useRef } from "react";
import { renderFragment } from "../engine/sanitize-html";

/** Shows HTML from a card, a script or a reply, cleaned and apart from the app. */
export function HtmlFragment({ html, isPlainText }: { html: string; isPlainText?: boolean }) {
  const host = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (host.current) renderFragment(host.current, html, isPlainText);
  }, [html, isPlainText]);
  return <div ref={host} className="fragment" />;
}
