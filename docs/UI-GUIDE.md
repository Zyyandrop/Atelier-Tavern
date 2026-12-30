# How the interface is built (4.00.0)

One app for phones (Android, iOS) and wide screens (Windows, web). Three modes (`simple`, `full`, `dev`), four looks
(`standard`, `premium_default`, `1999`, `2077`), two lights, two languages. Every page works in all of them.

## Where things are

| Folder | What it holds | Rule |
|---|---|---|
| `src/engine`, `src/db`, `src/types` | Logic without interface | Pages call it only through `src/state`, except for pure helpers (formatting, parsing) |
| `src/state` | The store and every action | `useStore(selector)` to read, functions to act. Pages never write to `db` themselves unless a thing belongs to one page alone |
| `src/modes/features.ts` | Which mode shows what | `useFeature("chat.branch")`. Never compare `uiMode` in a page. A new feature is a line in that table |
| `src/modes/looks.ts` | Which looks exist and which are experimental | `selectSettings(…).uiStyle` is the look really used: an unfinished one counts only in the experimental mode. Put one on with `chooseLook`. A new look is a line in that table, and one in `src/looks/index.ts` for its name and scene |
| `src/ui` | Buttons, fields, sheets, menus, lists … | `import { Button, Sheet } from "../../ui"`. Look here before writing a control |
| `src/styles` | `tokens.css` (all colours, sizes, times), `base.css`, `ui.css` | The only place with colour values, besides `src/looks` |
| `src/looks/<look>` | What a look changes, and the scene at the head of the list | Styles only by class name; no page knows which look is on |
| `src/features/<feature>` | One folder for one part of the app, with its own css | A feature imports `state`, `modes`, `ui`, `engine`, `hooks` and the public `index.tsx` of another feature. Nothing else |

## Shell

```
.shell   .nav | .side (list of the section, .stage = scene of the look above it) | .main (its page) | .bench (workbench)
```

Every section is a list and a page: chats → room, cards → editor, setting groups → settings, filters → results. Wide
screens show both. A phone shows the list first (`discover` its page first) and the page over it, with a way back.
`useMedia(WIDE)` tells which it is. `openDetail(section)` / `closeDetail()` move between them; `openSection`,
`openSettings(tab)`, `openStudio(cardId)`, `openWorkbench(tab)`, `openDialog("models" | "group" | "migrate")` go
elsewhere. These animate by themselves, so do not animate page changes in a feature.

- What scrolls directly under the scene has the class `stage-scroll` and nothing above it. That is the list in `.side`,
  and `discover`'s page on a phone. Its first child is a `PageHead`.
- A page on a phone starts with `<header class="page-bar">`: `IconButton` with an arrow that calls `closeDetail()`
  (only when `!wide`), then the title.
- `.side`, `.main` and `.bench` are containers: `@container main (width < 620px)`. Use these and not the window width,
  because the same workbench is a column on a wide screen and a page on a phone.
- The back key, Escape and a tap outside work by themselves for `Sheet`, `Menu`, `Popover`. Anything else that opens over
  a page calls `useBackLayer(open, close)`.

## Movement

Nothing comes, goes or changes places in one step. Most of it needs no work in a feature:

- `src/ui/flow.ts` watches the page. What React adds opens or fades in, what it takes away closes, what replaces
  something else fades over it, and tiles and rows slide to their new places. `data-flow="off"` on a container keeps it
  out, `"fade"` lets things fade without changing the height (for bars whose height others depend on), `"open"` opens them.
- `Sheet`, `Popover`, `Menu` and toasts come and go by themselves. Pages move with `move()`.
- `useGlide(ref, key)` lets an element glide to its new height when `key` changes; `TextArea` does so when it gets
  several lines at once.
- All of it stands still for whoever asked the system for less motion (`calm()`).
- `src/ui/sight.ts` keeps the field one types in above the keyboard of a phone.
- To find what still jumps: `ATELIER_POPS=pops.jsonl node scripts/ui/test-chat.mjs`, then `node scripts/ui/pops.mjs pops.jsonl`.

## Writing a page

- Plain CSS in `<feature>.css`, imported by the feature's `index.tsx`. Class names start with the feature: `.regex-row`.
  Every part with a meaning gets a class, since the looks can only reach what has one. No Tailwind, no colour values,
  no `style` except for numbers passed as variables.
- Colours, radii, fonts, times come from the variables in `tokens.css`. `--primary` only on the one thing to do next,
  at most one per view. Red only for deleting.
- Space and hairlines group things. No boxes in boxes, no coloured tiles, no badge on everything, no emoji as icons.
  Icons are from `lucide-react`.
- Text is at least 12px, tap targets on touch at least 40px high (`--control`), text contrast at least 4.5:1.
- Words are short and say what happens. Chinese first, English beside it: `t("保存", "Save")` from `useUiLanguage()`
  in components, `tr(…)` elsewhere. No jargon in `simple`. A longer English word must not break the layout.
- Dates and numbers: `toLocaleString(getLanguage())`.
- `simple` is a design of its own, not `full` with holes. Ask what a person needs who only wants to play.
- Ask before deleting (`confirmDelete`). What can fail says why and what to do. Empty places say what goes there (`Empty`).
- Everything works by keyboard and has a name for screen readers. Nothing appears on hover only.
- `select` in `useStore` must return the same object while nothing changed. Combine with `derive`, outside of components.
- Fields that write to the database use `useSavedText`, or save on a button. Never write on every key.
- Picking files: `FileButton` (it keeps the open filter that phones need). Never a bare `<input type="file">`.
- Shown HTML from cards, scripts or replies goes through `HtmlFragment`, never `dangerouslySetInnerHTML`.
- Old phone web views: no `findLast`, `structuredClone`, `Array.prototype.toSorted`, `Object.groupBy`. In CSS, nesting,
  `:has()` and `color-mix()` only where their absence does no harm.

## Class names that the looks rely on

Chat: `.room`, `.room-head`, `.room-title`, `.thread` (scrolls), `.thread-inner`, `.turn` with `.turn-reply` or
`.turn-player`, `.turn-name`, `.turn-tools`, `.prose`, `.offers` with `.offer` (actions to choose from), `.autopilot`,
`.composer`, `.composer-box`, `.composer-send`, `.thinking`. Library: `.chat-row`, `.card-tile`, `.card-cover`.
Workbench: `.bench-head`, `.bench-body`. All others follow from the feature prefix.

Movement between pages: `src/ui/transition.ts` sets `data-move` (`section open close bench look`) and `data-way`
(`on back`) on the root element; `shell.css` draws the standard one. `nav` has `data-way` and `--at`.
`SceneProps` tells a scene the section, the light and the tab under a finger.

## The fine edition (`premium_default`)

The original look as a book bound in cloth. The text at the top of `src/looks/premium/look.css` says where cloth, foil
and ribbon are and why; `test-look-premium.mjs` holds most of what follows.

- One board of cloth on a screen: the bar at the foot of the lists on a phone, the head of a chat there, the rail on a
  wide window. Besides it only the one main button is stamped from cloth.
- Foil is a hairline or a small mark, at most three on a screen, and never text or a surface. `Backdrop.tsx` writes
  `--light` to exactly those elements; a new one joins the list `FOIL` there.
- `.avatar` and `.discover-cover` are plates: mat, hairline, one uneven shadow. A sheet has `--edge` and one of
  `--fall-1` to `--fall-3`, and no border. Light comes from the upper left.
- `--air` is the paper of a chat, moved at most 4 of 255 to the colour of the picture (`air.ts`). Read contrast with it.
- `--bar-top` and `--bar-bottom` are the mean colour of what stands at the edge, cloth and lamp included. They change
  between the pages of a phone, so they stand on `.shell`. After a change of cloth or weave measure them again.
- The tiles come from `scripts/look-premium/materials.mjs`: light and shade only, one tile for day and night.

What pages offer for it: `data-begins` on a paragraph that opens with speech (hung in the margin), `is-opening` and
`is-latin` on the first turn when it begins with enough plain prose for a large letter, `.go-on-name`.

## The 1999 look

The desk of an inn after the last train: a smooth dark desk under one lamp, with a few things of ivory paper on it.
`src/looks/1999/look.css` lists its files; each has a line at the top that says which things are in it.

- The desk is one picture behind the whole shell (`room.css`), so `.side`, `.main` and the pages in them have no ground
  of their own. A new page must not paint one.
- Paper is for what is in force, open or asked for now; what there are many of lies on dark card (`--sheet-of-stock`).
  A new thing of paper takes `--sheet-of-paper` and joins the list at the top of `paper.css`, which gives it ink colours.
- Whatever asks for input is a printed form (`forms.css`): a sheet of card on the desk, one for each section. What has
  been spent, sent or stored is a slip of the till on ivory: large total, typed figures, dotted leaders, a torn foot.
- By day there is one dark weight on every page: the green counter below or beside it, the green blotter one writes on.
  `--pad` and the tokens on `.composer-box` belong to that blotter; do not use them elsewhere.
- One lamp, at the upper left. Edges are `--edge` (paper) or `--edge-stock` (card), shadows only `--fall-1` to
  `--fall-3`. All of them fall to the lower right.
- Rust is for the picked key and the one thing to do next, never for a state: what is picked is ivory or gold, a switch
  that is on is brass on green. Gold is a hairline, a figure or a star, never a surface.
- Large headings use `--font-poster` in weight 600 with `text-shadow: var(--stem)`: stems of 11.6 % of the size, bars of
  2.9 %. An enlarged first letter is for page heads, the poster, the title card and the start of a reply only.
- `tablet.css` is for one page of 640 to 1023 px: a poster with its words beside it, tickets in pairs, forms that stay as
  wide as a form.
- List to chat and back: the photograph is `view-transition-name: print`, the words printed over it are `print-words`
  (`turning.css`). Nothing else may take these names.
- Holes and notches are cut with the mask of the thing (`--punch`, `--notch`), never painted.
- A sheet with content is a file: ivory head with name and print, one calm page below. Questions and menus are ivory.
- The pictures of the desk come from `scripts/look-1999/desk.mjs`: smooth on purpose, because words stand on it. Fibres, the engine-turned lines on the
  stubs, leather corners, worn ink, the postmark and the mark of the wax come from `scripts/look-1999/engraving.mjs`. Change the
  script and run it, not the files.
- `ticket.ts` plays the choice that becomes a turn: the stub falls, the other tickets fold, the ticket becomes the slip.
  Both need the same `--stub`, `--by-hand` and text padding, or the words jump.
- The paper tile, torn edge, clip and star follow the kit of re1999-design-skill (MIT, © 2026 Wendystar). Its licence is
  `src/looks/1999/LICENSE-re1999-design-skill.txt`. Nothing of a game is in it: no name, sign, picture or text.

## Real light and real wear

A switch with two sliders in Settings › Look (`AppSettings.realism`), off at first: light for the Fine edition, 1999 and
2077, wear for 1999. Reflections have a switch and a strength of their own (`mirrorOn`, `mirror`), for 1999 and 2077.
`looks/reality.ts` turns them into `light`, `wear` and `mirror`, 0 to 1, which every `Scene` gets. Off, all is as without it.

- `looks/Cinema.tsx` lays the light of one lamp over the whole window, words too: a canvas drawn once for each size, look
  and theme. `looks/cinema.css` prints words stronger as the corners get darker. `test-realism` holds them to 4.5 to 1.

- For flat things `light` is `--real-light` on the root. The styles multiply their shade and gleam by it: `--shade`,
  `--shade-paper` (1999), `--n-shade`, `--n-shade-sign`, `--n-shade-glass` (2077). Use these, and no fixed darkness.
- 1999: every still picture of a thing exists four times (new, `-lit`, `-worn`, `-real`) and every film twice;
  `room.ts` mixes them: light by share, wear place by place (`erosion.ts`). `node scripts/look-1999/render.mjs real` makes
  them, about 20 minutes on a graphics card. Haze, dust and the image in the tray are drawn over them (`air.ts`).
  Tooth of the paper and traces of use on desk and paper are made on the graphics card from noise (`patina.ts`), laid on
  by `looks/wear.ts`. Where there is no WebGL 2, the pictures of `scripts/look-1999/wear.mjs` stand in.
- 2077 has no wear: everything in it is new. `light` makes it a film: `CINEMA` in `scene/lens.ts` holds the one key light,
  what glass and metal mirror, and the print. The stand is turned metal, the thing is glass that shows its thickness and
  its image in the plate, mist lies between the towers, dust rises in the beam (`scene/motes.ts`).

What the two looks ask of a device stands in `src/modes/needs.ts` and is shown below the experimental switch, for Android, iOS
or a computer, whichever the app runs on. The numbers are estimates from one computer (its comment says how they were
measured); correct them there when somebody has tried a phone.

## The 2077 look

A terminal on the counter of a bar on the 40th floor, before a wet city: by night neon and lit windows, by day a low sun
in the street. `src/looks/2077/look.css` lists its files, `styles/tokens.css` says at its top what the materials are.

- Three materials: metal (`--n-metal`, `--n-key`, the frame `--n-frame`), glass before the city (`--n-glass`) and screens
  (`--n-read`, `.fragment`, the composer). By day the panes turn pale, but frame and screens stay dark.
- Yellow is solid and says what to do now: one weight of it on a page. Cyan is light: what is on, and what was measured.
- One instrument on every inner page: its most important figure large, on a screen. The rest stays quiet.
- Words never lie bare on the city: they stand on metal, glass or a screen.
- `scene/city.ts` paints the city once for a size, a light and a minute, not for every frame. Add terms to its shader with
  care, and no loops. A shader that does not compile leaves the scene empty and only warns in the console. `scene/backdrop.ts` draws the rain on the glass over it, `scene/things.ts` the wire models.
- After a change of the scene run `node scripts/look-2077/stills.mjs`: the energy saver shows those pictures.
- A choice that becomes a turn flies over the closing ones, because `--flown-rest: under` keeps their copies in the turn
  (`features/chat/flight.ts`). Without it they hang on the body, as in the fine edition.

What pages offer to the looks, without asking which one is on:

- `only-1999` on an element shows it in that look alone, `not-1999` hides it there (`styles/base.css`). Such parts say
  nothing new, are `aria-hidden`, and take no focus.
- `PageHead` has `word` (the printed Latin word below a heading) and `turned` (which letter stands the wrong way round),
  `Button` has `word` for the same on the main button.
- The energy saver (`energySaving`, on the root as `data-saving`): a look with a `Scene` draws nothing then. Its CSS gives
  `.backdrop` a still picture and a lower `--stage`. Ask `sceneryOf(settings)` for what to draw, never `lookOf`.
- A card without a picture has `.is-bare` and `data-cover` (0 to 4, from its name): a look can bind it like a book.
- `Look.onChoice` in `looks/index.ts` is called with the element of a choice while the choices still stand.
- `HtmlFragment` marks plain frames of card scripts that bring no colours with `part="box"`, so that a look can draw them
  with `.fragment::part(box)`.
- `TitleCard` shows the name of a chat once per session, in 1999 only. `scripts/ui/kit.mjs` turns it off unless it is
  asked for with `titles=1`.

## Looking at it and testing it

```sh
npm run dev:web        # or your own port: npx vite --host 127.0.0.1 --port 5181 --strictPort, with ATELIER_QUIET=1
npm run dev:api        # the local server that requests go through
node scripts/ui/fake-model.mjs    # a model that costs nothing
node scripts/ui/shot.mjs out.png look=1999 theme=dark mode=simple size=phone do="await tap('设置')"
node scripts/ui/shot.mjs strip.png size=phone strip=0,60,120,200,320,480 do="await tap('工坊')"
npx tsc --noEmit
```

`scripts/ui/kit.mjs` opens the app with sample data (cards `c-fox c-bear c-otter c-wolf w-town`, chats `s-fox s-group
s-bear s-fox2`, lorebooks, scripts, memory) and reads or drives the store. Each feature has a test
`scripts/ui/test-<feature>.mjs` that uses the page as a person would and ends with an exit code.
