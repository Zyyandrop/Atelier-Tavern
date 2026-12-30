import { useEffect, useState, type CSSProperties } from "react";
import { selectSession } from "../../state/selectors";
import { getState, useStore } from "../../state/store";
import { PrintedWord } from "../../ui";

const KEY = "atelier-titles-shown";
const LENGTH = 1400;

/** Once for each chat, as long as the app stays open. */
function firstTime(sessionId: string): boolean {
  const shown = sessionStorage.getItem(KEY) ?? "";
  if (shown === "all" || shown.split(",").includes(sessionId)) return false;
  sessionStorage.setItem(KEY, shown ? `${shown},${sessionId}` : sessionId);
  return true;
}

const roman = (n: number): string =>
  ([[100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]] as const)
    .reduce(([rest, text], [value, sign]) => [rest % value, text + sign.repeat(Math.floor(rest / value))] as [number, string], [n, ""] as [number, string])[1];

/**
 * Before a chat, as before a film: black, a name, the chapter and the hour. Only
 * looks that print show it. A tap or a key ends it; it never stands before a
 * reply that is being written, and not where movement is not wanted.
 */
export function TitleCard({ sessionId }: { sessionId: string }) {
  const [on, setOn] = useState(false);
  const [name, ...story] = (useStore((s) => selectSession(s)?.title) ?? "").split(" · ");
  const chapter = useStore((s) => s.messages.filter((m) => m.role === "user").length + 1);
  useEffect(() => {
    if (getState().stream || matchMedia("(prefers-reduced-motion: reduce)").matches || !firstTime(sessionId)) return;
    setOn(true);
    const end = () => setOn(false);
    const timer = window.setTimeout(end, LENGTH);
    window.addEventListener("keydown", end, { once: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", end);
    };
  }, [sessionId]);
  const writing = useStore((s) => s.stream !== null);
  if (!on || writing) return null;
  const hour = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return (
    <div className="title-card only-1999" aria-hidden onPointerDown={() => setOn(false)}>
      <i className="title-card-lamp"><i /></i>
      <b className="title-card-figure" style={{ "--n": roman(chapter).length } as CSSProperties}>{roman(chapter)}</b>
      <p className="title-card-name">{name}</p>
      <i className="title-card-line" />
      <PrintedWord className="title-card-word" text={`CHAPTER ${roman(chapter)} · ${hour}`} turned={2} />
      {story.length > 0 && <p className="title-card-story">{story.join(" · ")}</p>}
    </div>
  );
}
