/*
 * A tapped offer becomes the player's turn. Where the offers stood is kept for a moment. The turn
 * gets data-flown, --from-x and --from-y (the way of the words) and --from-mark (the number); the other
 * offers stay as copies in .flown-rest until they have closed. A look may draw all this (2077 and the fine edition do).
 * They lie over the page. With --flown-rest: under on the turn they are inside of it, so that it can fly over them.
 */
interface Start { words: DOMRect; mark: string; rest: HTMLElement; at: number }
let from: Start | undefined;

export function takeOff(offer: Element | null): void {
  from = undefined;
  const words = offer?.querySelector(".offer-send > span:last-child")?.getBoundingClientRect();
  const all = [...(offer?.parentElement?.children ?? [])];
  if (!offer || !words) return;
  const rest = Object.assign(document.createElement("div"), { className: "flown-rest", inert: true });
  rest.setAttribute("aria-hidden", "true");
  const sheet = offer.parentElement!.getBoundingClientRect();
  const line = offer.getBoundingClientRect();
  for (const [name, at] of Object.entries({ left: sheet.left, top: sheet.top, width: sheet.width, height: sheet.height })) {
    rest.style.setProperty(`--sheet-${name}`, `${at}px`);
  }
  rest.style.setProperty("--gap-from", `${line.top - sheet.top}px`);
  rest.style.setProperty("--gap-to", `${line.bottom - sheet.top}px`);
  for (const other of all) {
    if (other === offer) continue;
    const { left, top, width, height } = other.getBoundingClientRect();
    const copy = other.cloneNode(true) as HTMLElement;
    copy.style.cssText = `position:fixed;margin:0;left:${left}px;top:${top}px;width:${width}px;height:${height}px;--n-far:${Math.abs(all.indexOf(other) - all.indexOf(offer)) - 1}`;
    rest.append(copy);
  }
  from = { words, mark: offer.querySelector(".offer-mark")?.textContent ?? "", rest, at: performance.now() };
}

export function land(turn: HTMLElement | null): void {
  const start = from;
  from = undefined;
  const plate = turn?.querySelector<HTMLElement>(".prose");
  const words = (plate?.firstElementChild ?? plate)?.getBoundingClientRect();
  if (!turn || !words?.width || !start || performance.now() - start.at > 1500) return;
  turn.style.setProperty("--from-x", `${start.words.left - words.left}px`);
  // The chat goes on to its end while the words are on their way. They set out from where they stood all the same
  const thread = turn.closest(".thread");
  const stood = thread?.scrollTop ?? 0;
  const under = getComputedStyle(turn).getPropertyValue("--flown-rest").trim() === "under";
  const box = turn.getBoundingClientRect();
  const follow = () => {
    const gone = (thread?.scrollTop ?? 0) - stood;
    turn.style.setProperty("--from-y", `${start.words.top - words.top + gone}px`);
    // The copies know their places in the window. The turn holds them, and it scrolls
    if (under) start.rest.style.transform = `translate(${-box.left}px, ${gone - box.top}px)`;
    if (start.rest.isConnected) requestAnimationFrame(follow);
  };
  turn.style.setProperty("--from-mark", JSON.stringify(start.mark));
  turn.dataset.flown = "";
  (under ? turn : document.body).append(start.rest);
  follow();
  setTimeout(() => start.rest.remove(), 400);
}
