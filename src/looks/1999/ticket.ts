/**
 * A choice is a ticket. When it is taken, the stub tears off and falls, the
 * other tickets fold flat, and the ticket itself becomes the slip
 * of the player's turn. Stub and tickets are copies above the page: the page is never
 * held up, and with no motion wanted nothing here happens.
 */
const REST = "cubic-bezier(0.16, 1, 0.3, 1)";
const FALL = "cubic-bezier(0.5, 0, 0.9, 0.55)";
const TRAVEL = 640;
/** How long the copy waits for the turn it becomes */
const PATIENCE = 1600;

const ease = (p: number) => 1 - Math.pow(1 - p, 4);

function copyOf(offer: HTMLElement, layer: HTMLElement): HTMLElement {
  const { offsetWidth: width, offsetHeight: height } = offer;
  const box = offer.getBoundingClientRect();
  // Fixed, but perhaps to a column that is its own container
  const desk = layer.getBoundingClientRect();
  const copy = offer.cloneNode(true) as HTMLElement;
  copy.removeAttribute("id");
  Object.assign(copy.style, {
    position: "absolute",
    width: `${width}px`,
    height: `${height}px`,
    left: `${box.left - desk.left + (box.width - width) / 2}px`,
    top: `${box.top - desk.top + (box.height - height) / 2}px`,
    margin: "0",
    rotate: getComputedStyle(offer).rotate,
  });
  layer.append(copy);
  return copy;
}

export function takeTicket(offer: HTMLElement): void {
  const list = offer.parentElement;
  const room = offer.closest<HTMLElement>(".main");
  if (!list || !room || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const layer = document.createElement("ol");
  layer.className = "offers tickets-taken";
  layer.setAttribute("aria-hidden", "true");
  layer.inert = true;
  layer.style.setProperty("--prose-size", getComputedStyle(offer).getPropertyValue("--prose-size"));
  document.querySelector(".tickets-taken")?.remove();
  room.append(layer);

  const before = new Set(room.querySelectorAll(".turn-player"));
  const at = [...list.children].indexOf(offer);
  [...list.children].forEach((other, i) => {
    if (other === offer) return;
    copyOf(other as HTMLElement, layer).animate(
      [
        { transform: "perspective(700px) rotateX(0)", opacity: 1 },
        { opacity: 1, offset: 0.55 },
        { transform: "perspective(700px) translateY(26px) rotateX(-84deg)", opacity: 0 },
      ],
      { duration: 260, delay: Math.abs(i - at) * 45, easing: FALL, fill: "both" },
    );
  });

  const stub = copyOf(offer, layer);
  stub.classList.add("is-stub");
  stub.animate(
    [
      { transform: "none" },
      { transform: "rotate(-9deg)", offset: 0.2, easing: FALL },
      { transform: "translate(-16px, 46vh) rotate(-64deg)", opacity: 1, offset: 0.92 },
      { transform: "translate(-17px, 50vh) rotate(-68deg)", opacity: 0 },
    ],
    { duration: 760, easing: REST, fill: "both" },
  );

  const ticket = copyOf(offer, layer);
  ticket.classList.add("is-ticket");
  const words = ticket.querySelector<HTMLElement>(".offer-text")!;
  const inset = getComputedStyle(words);
  const from = {
    x: words.getBoundingClientRect().left + parseFloat(inset.paddingLeft),
    y: words.getBoundingClientRect().top + parseFloat(inset.paddingTop),
    height: ticket.offsetHeight,
  };
  list.style.visibility = "hidden";

  let slip: HTMLElement | undefined;
  let left = 0;
  let shift = { x: 0, y: 0 };
  const asked = performance.now();

  const end = () => {
    watch.disconnect();
    layer.remove();
    list.style.visibility = "";
    if (slip) slip.style.transform = "";
    slip?.closest<HTMLElement>(".turn")?.style.removeProperty("z-index");
  };

  /**
   * From here on there is only the slip itself: it takes the place of the ticket, with the same words at the same
   * spot, before anything is painted. Then only its lower edge grows and tears, and the wax is pressed on.
   */
  const begin = () => {
    slip = [...room.querySelectorAll<HTMLElement>(".turn-player")].filter((turn) => !before.has(turn)).pop()?.querySelector<HTMLElement>(".turn-body") ?? undefined;
    if (!slip) return;
    watch.disconnect();
    ticket.remove();
    left = performance.now();
    slip.closest<HTMLElement>(".turn")!.style.zIndex = "5";
    const more = Math.max(0, slip.offsetHeight - from.height);
    const grows = { duration: TRAVEL, easing: "linear", pseudoElement: "::before" };
    slip.animate(
      [
        { bottom: `${more - 12}px`, clipPath: "inset(-4px -4px 12px -4px)", rotate: "0deg" },
        { bottom: `${more - 12}px`, clipPath: "inset(-4px -4px 12px -4px)", rotate: "0deg", offset: 0.42, easing: REST },
        { bottom: "0px", clipPath: "inset(-4px -4px 0px -4px)" },
      ],
      grows,
    );
    slip.animate(
      [{ bottom: `${more + 6}px` }, { bottom: `${more + 6}px`, offset: 0.42, easing: REST }, { bottom: "16px" }],
      { ...grows, pseudoElement: "::after" },
    );
    slip.querySelector(".prose")?.animate(
      [{ opacity: 0, transform: "scale(1.9)" }, { opacity: 0, transform: "scale(1.9)", offset: 0.78, easing: FALL }, { opacity: 1, transform: "none", offset: 0.94 }, { opacity: 1, transform: "none" }],
      { duration: TRAVEL + 120, pseudoElement: "::after" },
    );
    place(left);
  };

  const place = (now: number) => {
    const p = Math.min(1, Math.max(0, (now - left) / TRAVEL));
    const rest = 1 - ease(p);
    // The page may still be scrolling to the new turn: its place is asked for in every frame.
    const lies = (slip!.querySelector(".prose") ?? slip!).getBoundingClientRect();
    shift = { x: (from.x - (lies.left - shift.x)) * rest, y: (from.y - (lies.top - shift.y)) * rest };
    slip!.style.transform = p < 1 ? `translate(${shift.x}px, ${shift.y}px)` : "";
    return p < 1;
  };

  const step = (now: number) => {
    if (!layer.isConnected || (slip && !slip.isConnected)) return end();
    if (!slip) begin();
    if (slip ? place(now) : now - asked < PATIENCE) requestAnimationFrame(step);
    else end();
  };
  // Told at once when the turn is there, before the next frame is painted
  const watch = new MutationObserver(() => slip || begin());
  watch.observe(room, { childList: true, subtree: true });
  requestAnimationFrame(step);
}
