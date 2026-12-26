import type { RegexTraceStep } from "../../engine/st-regex";

export interface Piece {
  text: string;
  /** gone: taken out. kept: brought over by {{match}} or a group. new: put in by the script */
  kind: "same" | "gone" | "kept" | "new";
}

/** Tells apart what a replacement brought over from the match and what the script put in. */
function split(result: string, kept: readonly string[]): Piece[] {
  const pieces: Piece[] = [];
  let at = 0;
  for (const text of kept) {
    const found = result.indexOf(text, at);
    if (found < 0) continue;
    if (found > at) pieces.push({ text: result.slice(at, found), kind: "new" });
    pieces.push({ text, kind: "kept" });
    at = found + text.length;
  }
  if (at < result.length) pieces.push({ text: result.slice(at), kind: "new" });
  return pieces;
}

/** A step as one text: what was there, struck out, followed by what came in its place. */
export function piecesOf({ before, replaced }: RegexTraceStep): Piece[] {
  const pieces: Piece[] = [];
  let at = 0;
  for (const { at: from, match, result, kept } of replaced) {
    if (from > at) pieces.push({ text: before.slice(at, from), kind: "same" });
    if (match) pieces.push({ text: match, kind: "gone" });
    pieces.push(...split(result, kept));
    at = from + match.length;
  }
  if (at < before.length) pieces.push({ text: before.slice(at), kind: "same" });
  return pieces;
}

export interface Counts {
  matches: number;
  captured: number;
  added: number;
  removed: number;
}

const length = (pieces: readonly Piece[], kind: Piece["kind"]): number =>
  pieces.reduce((sum, p) => sum + (p.kind === kind ? p.text.length : 0), 0);

/** In characters, as SillyTavern's debugger counts: found, put in, and left out of what was found. */
export const countsOf = ({ replaced }: RegexTraceStep): Counts =>
  replaced.reduce(
    (sum, { match, result, kept }) => {
      const pieces = split(result, kept);
      return {
        matches: sum.matches + 1,
        captured: sum.captured + match.length,
        added: sum.added + length(pieces, "new"),
        removed: sum.removed + Math.max(0, match.length - length(pieces, "kept")),
      };
    },
    { matches: 0, captured: 0, added: 0, removed: 0 }
  );
