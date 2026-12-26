import { flushSync } from "react-dom";

/**
 * How the page changes: to another section, into a thing from a list and out of
 * it, the workbench in and out, another look or light.
 */
export type Move = "section" | "open" | "close" | "bench" | "look";

type ViewTransition = { ready: Promise<void>; finished: Promise<void>; updateCallbackDone: Promise<void> };
type Starter = { startViewTransition?: (update: () => void) => ViewTransition };

let running: ViewTransition | undefined;

/**
 * Makes a change on screen as a movement. The looks draw it in CSS, from
 * data-move and data-way on the root element, and data-came once the new page
 * is there. Where the browser can't, or the
 * player wants no motion, the change is immediate. Otherwise it comes a frame
 * later: wait for the promise before relying on it.
 */
export async function move(kind: Move, change: () => void, forward = true): Promise<void> {
  const root = document.documentElement;
  const start = (document as Starter).startViewTransition?.bind(document);
  if (!start || document.hidden || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return change();
  }
  root.dataset.move = kind;
  root.dataset.way = forward ? "on" : "back";
  delete root.dataset.came;
  const mine = start(() => {
    flushSync(change);
    root.dataset.came = "";
  });
  running = mine;
  const done = () => {
    if (running !== mine) return;
    running = undefined;
    delete root.dataset.move;
    delete root.dataset.way;
    delete root.dataset.came;
  };
  mine.finished.then(done, done);
  // Rejected when the next change comes before this one could be drawn. The change itself is made all the same.
  mine.ready.catch(() => {});
  return mine.updateCallbackDone;
}
