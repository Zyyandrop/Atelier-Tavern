/**
 * Where players can thank the author. 1999 and 2077 are free: whoever puts one on is asked whether they want to
 * buy a coffee, and wears it either way. Nothing in the app depends on whether somebody paid.
 *
 * To open it, put one or more ways to pay in here. Nothing else has to be changed:
 *
 *   { kind: "link", name: "爱发电", url: "https://…" }              opens in the browser
 *   { kind: "code", name: "微信赞赏码", image: "/support/wechat.png" }  shown in the window; the file goes to public/support/
 *
 * As long as the list is empty, the window says that this is still being prepared.
 */
export type WayToPay =
  | { kind: "link"; name: string; url: string }
  | { kind: "code"; name: string; image: string };

export const WAYS_TO_PAY: readonly WayToPay[] = [];
