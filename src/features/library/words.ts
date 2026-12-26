import { useEffect, useState } from "react";
import { getLanguage, tr } from "../../ui";

const MINUTE = 60_000;

/** "Just now", "yesterday", a weekday, a date: as one would say it. */
export function timeWords(time: number, now: number): string {
  const minutes = Math.floor((now - time) / MINUTE);
  if (minutes < 1) return tr("刚刚", "Just now");
  if (minutes < 60) return tr(`${minutes} 分钟前`, `${minutes} min ago`);
  const then = new Date(time);
  const today = new Date(now);
  const midnight = (daysAgo: number) =>
    new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysAgo).getTime();
  const language = getLanguage();
  if (time >= midnight(0)) return then.toLocaleTimeString(language, { hour: "numeric", minute: "2-digit" });
  if (time >= midnight(1)) return tr("昨天", "Yesterday");
  if (time >= midnight(6)) return then.toLocaleDateString(language, { weekday: tr("long", "short") as "long" | "short" });
  return dateWords(time, now);
}

export const dateWords = (time: number, now: number): string =>
  new Date(time).toLocaleDateString(getLanguage(), {
    year: new Date(time).getFullYear() === new Date(now).getFullYear() ? undefined : "numeric",
    month: "short",
    day: "numeric",
  });

/** The time, a minute at a time, so that "3 minutes ago" stays true. */
export function useNow(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), MINUTE);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** "A, B, C" in the language of the interface. */
export const joinNames = (names: readonly string[]): string => names.join(tr("、", ", "));
