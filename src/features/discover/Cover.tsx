import { useState } from "react";
import { EyeOff } from "lucide-react";
import type { DiscoverCardItem } from "../../types/models";
import { coverOf, cx, useUiLanguage } from "../../ui";

/**
 * The cover of a card. Without a picture it is a plain binding with the first
 * letter. A blurred one is shown by a tap, without opening the card.
 */
export function Cover({ item, name, url = item.coverUrl, blurred, onReveal, className }: {
  item: DiscoverCardItem;
  name: string;
  url?: string;
  blurred: boolean;
  onReveal: () => void;
  className?: string;
}) {
  const { t } = useUiLanguage();
  const [seen, setSeen] = useState({ url: "", state: "waiting" as "waiting" | "there" | "broken" });
  const state = !url ? "broken" : seen.url === url ? seen.state : "waiting";
  const covered = blurred && state !== "broken";
  return (
    <span
      className={cx("discover-cover", covered && "is-blurred", item.seriesMembers && "is-stack", className)}
      data-state={state}
    >
      <span className="discover-cover-face" data-letter={[...name][0]} data-tint={coverOf(name)}>
        {state === "broken" ? (
          <span className="discover-cover-plain" data-cover={coverOf(name)} aria-hidden>{[...name][0]}</span>
        ) : (
          <img
            src={url}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            ref={(img) => {
              // From the cache: there at once, with nothing to fade in.
              if (img?.complete && img.naturalWidth && state === "waiting") setSeen({ url, state: "there" });
            }}
            onLoad={() => setSeen({ url, state: "there" })}
            onError={() => setSeen({ url, state: "broken" })}
          />
        )}
      </span>
      {covered && (
        <button type="button" className="discover-reveal" onClick={onReveal}
          aria-label={t(`显示「${name}」的封面`, `Show the cover of ${name}`)}>
          <EyeOff aria-hidden />
          <span>{t("点一下显示", "Tap to show")}</span>
        </button>
      )}
    </span>
  );
}
