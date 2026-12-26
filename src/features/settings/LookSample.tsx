import type { ThemeMode, UiStyle } from "../../types/models";
import { useUiLanguage } from "../../ui";

/** What stands above the page in each look, on a field of 120 × 34. */
function Scene({ look }: { look: UiStyle }) {
  if (look === "1999") {
    return (
      <>
        <rect className="s-scene" width="120" height="34" />
        <path className="s-glow" d="M60 6 L98 34 H22 Z" />
        <path className="s-line" d="M60 0 V5" />
        <path className="s-lamp" d="M54 9 Q60 1 66 9 Z" />
        <path className="s-paper" d="M44 21 h32 v13 h-32 Z" />
        <path className="s-line" d="M44 21 l16 8 16 -8" />
        <path className="s-line" d="M0 33.5 H120" />
      </>
    );
  }
  if (look === "2077") {
    return (
      <>
        <rect className="s-scene" width="120" height="34" />
        <path
          className="s-city"
          d="M0 34 V20 H9 V13 H18 V24 H26 V9 H37 V18 H45 V26 H56 V5 H63 V15 H74 V22 H82 V11 H92 V19 H101 V8 H111 V23 H120 V34 Z"
        />
        <path className="s-lit" d="M29 13 h2 M33 13 h2 M29 17 h2 M58 9 h3 M58 13 h3 M85 15 h2 M89 15 h2 M104 12 h2 M104 16 h4 M12 17 h3" />
        <path className="s-line" d="M0 33.5 H120" />
      </>
    );
  }
  return null;
}

/** A page of the app in small, in the colours of a look. */
export function LookSample({ look, theme }: { look: UiStyle; theme: ThemeMode }) {
  const { t } = useUiLanguage();
  const top = look === "standard" ? 0 : 34;
  const cut = look === "2077";
  if (look === "premium_default") {
    return (
      <svg className="look-sample" data-sample={look} data-light={theme} viewBox="0 0 120 150" aria-hidden>
        <rect className="s-page" width="120" height="150" />
        <text className="s-title" x="11" y="24">{t("渡口", "The quay")}</text>
        <path className="s-cast" d="M12 35 H112 V93 H12 Z" />
        <path className="s-sheet" d="M10 33 H110 V91 H10 Z" />
        <path className="s-mat" d="M15 38 H49 V83 H15 Z" />
        <path className="s-plate" d="M17 40 H47 V81 H17 Z" />
        <path className="s-text" d="M56 45 h24" />
        <path className="s-quiet" d="M56 55 h30 M56 62 h26 M56 69 h29" />
        <path className="s-ribbon" d="M96 33 H104 V97 L100 93.5 L96 97 Z" />
        <path className="s-text" d="M12 106 h64 M12 114 h48" />
        <path className="s-button" d="M0 128 H120 V150 H0 Z" />
        <path className="s-word" d="M12 140 h8 M42 140 h8 M71 140 h8 M100 140 h8" />
        <path className="s-foil" d="M13.5 128 h5 v6.5 l-2.5 -2 -2.5 2 Z M14.5 37.5 H49.5 V83.5 H14.5 Z" />
      </svg>
    );
  }
  if (look === "1999") {
    return (
      <svg className="look-sample" data-sample={look} data-light={theme} viewBox="0 0 120 150" aria-hidden>
        <rect className="s-page" width="120" height="150" />
        <path className="s-sun" d="M62 38 L80 34 L58 106 L40 111 Z M86 33 L104 29 L82 100 L64 104 Z" />
        <Scene look={look} />
        <text className="s-title" x="10" y="60">{t("渡口", "The quay")}</text>
        <path className="s-quiet" d="M11 69 h30" />
        <g transform="rotate(-1.2 60 98)">
          <path className="s-ticket" d="M10 80 H84 a3 3 0 0 0 6 0 H110 V118 H90 a3 3 0 0 0 -6 0 H10 Z" />
          <path className="s-button" d="M90 80 H110 V118 H90 a3 3 0 0 0 -3 -3 V83 a3 3 0 0 0 3 -3 Z" />
          <path className="s-word" d="M17 91 h50 M17 99 h56 M17 107 h32" />
        </g>
        <path className="s-dots" d="M27 135 l4 4 -4 4 -4 -4 Z M49 135 l4 4 -4 4 -4 -4 Z M71 135 l4 4 -4 4 -4 -4 Z M93 135 l4 4 -4 4 -4 -4 Z" />
        <path className="s-dot-on" d="M27 134 l5 5 -5 5 -5 -5 Z" />
      </svg>
    );
  }
  return (
    <svg className="look-sample" data-sample={look} data-light={theme} viewBox="0 0 120 150" aria-hidden>
      <rect className="s-page" width="120" height="150" />
      <Scene look={look} />
      <text className="s-title" x="12" y={top + 22}>{t("渡口", "The quay")}</text>
      <path className="s-text" d={`M12 ${top + 34} h92 M12 ${top + 42} h84 M12 ${top + 50} h58`} />
      <path className="s-quiet" d={`M52 ${top + 63} h56 M66 ${top + 71} h42`} />
      {look === "standard" && <path className="s-text" d="M12 86 h90 M12 94 h72" />}
      {cut ? (
        <path className="s-button" d="M12 111 H108 V121 L102 127 H12 Z" />
      ) : (
        <rect className="s-button" x="12" y="111" width="96" height="16" rx="5" />
      )}
      <path className="s-word" d="M46 119 h28" />
      <path className="s-dots" d="M24 141 h6 M48 141 h6 M71 141 h6 M94 141 h6" />
      <path className="s-dot-on" d="M24 141 h6" />
    </svg>
  );
}
