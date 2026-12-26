import { useEffect, useRef, useState } from "react";
import { Globe2, User } from "lucide-react";
import { useAssetUrl } from "../../hooks/useAssetUrl";
import type { CharacterCard } from "../../types/models";
import { coverOf, cx } from "../../ui";

const seen = new Set<string>();
const waiting = new WeakMap<Element, () => void>();
let watcher: IntersectionObserver | undefined;

/** True once the element has been near the screen. A library of hundreds reads its pictures as they come up. */
function useNear(assetId?: string) {
  const ref = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(() => !assetId || seen.has(assetId));
  useEffect(() => {
    const node = ref.current;
    if (!assetId || !node || seen.has(assetId)) return setNear(true);
    watcher ??= new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && waiting.get(e.target)?.()),
      // Not every web view knows scrollMargin. There, pictures are read when they come into view.
      { rootMargin: "300px 0px", scrollMargin: "300px 0px" } as IntersectionObserverInit
    );
    const observer = watcher;
    waiting.set(node, () => {
      seen.add(assetId);
      observer.unobserve(node);
      setNear(true);
    });
    observer.observe(node);
    return () => observer.unobserve(node);
  }, [assetId]);
  return { ref, near };
}

/** The picture of a card. As long as there is none: its first letter, or a globe for a world. */
export function Picture({ card, name, className }: { card?: CharacterCard; name?: string; className?: string }) {
  const assetId = card?.avatarAssetId;
  const { ref, near } = useNear(assetId);
  const url = useAssetUrl(near ? assetId : undefined);
  const title = card?.name ?? name ?? "";
  return (
    <span ref={ref} className={cx("avatar", "picture", assetId ? "is-expected" : "is-bare", className)} data-cover={coverOf(title)} aria-hidden>
      {url ? <img src={url} alt="" decoding="async" />
        : card?.cardKind === "world" ? <Globe2 />
        : title ? <span className="picture-letter">{[...title][0]}</span>
        : <User />}
    </span>
  );
}

/** Everyone in a group chat, up to four, in one picture. */
export function GroupPicture({ cards, name, className }: { cards: readonly CharacterCard[]; name: string; className?: string }) {
  if (cards.length < 2) return <Picture card={cards[0]} name={name} className={className} />;
  const shown = cards.slice(0, 4);
  return (
    <span className={cx("avatar", "picture-group", className)} data-count={shown.length} aria-hidden>
      {shown.map((card) => <Picture key={card.id} card={card} />)}
    </span>
  );
}
