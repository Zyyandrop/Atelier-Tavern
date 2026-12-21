export interface MacroContext {
  userName: string;
  charName: string;
  variables: Record<string, string>;
  /**
   * Optional recent message snapshots for ST/DEM V5 compatibility macros.
   */
  lastMessage?: string;
  lastUserMessage?: string;
  lastCharMessage?: string;
  /**
   * When true (used for the cached static prompt prefix), avoids non-deterministic
   * Math.random() rolls, clock timestamps, and per-turn mutable variable expansions
   * so prompt cache prefixes stay 100% byte-identical across turns.
   */
  staticPrefixMode?: boolean;
}

export interface MacroEvalResult {
  text: string;
  variables: Record<string, string>;
}

function evalDiceExpression(expr: string): string {
  const m = expr.trim().match(/^(\d{0,2})d(\d{1,4})([+-]\d{1,4})?$/i);
  if (!m) return "";
  const count = Math.min(20, Math.max(1, m[1] ? Number(m[1]) : 1));
  const sides = Math.min(1000, Math.max(2, Number(m[2])));
  const mod = m[3] ? Number(m[3]) : 0;
  let total = mod;
  for (let i = 0; i < count; i++) {
    total += 1 + Math.floor(Math.random() * sides);
  }
  return String(total);
}

/**
 * Evaluates standard Tavern / CCv3 / SillyTavern 1.18+ (incl. DEM V5) macros:
 * - {{user}}, {{char}}
 * - {{random::a::b::c}}, {{pick::a::b::c}}
 * - {{setvar::key::value}}, {{getvar::key}}, {{addvar::key::delta}}, {{incvar::key}}, {{decvar::key}}
 * - {{setglobalvar::key::value}}, {{getglobalvar::key}} (session-scoped __g_ namespace)
 * - {{roll::XdY}}, {{roll:XdY}}
 * - {{date}}, {{time}}, {{weekday}}, {{newline}}, {{trim}}
 * - {{lastMessage}}, {{lastUserMessage}}, {{lastCharMessage}}
 * Silently strips comments {{// ...}} and unknown directives so raw template syntax
 * never pollutes narrative prompts.
 */
export function evaluateMacros(input: string, ctx: MacroContext): MacroEvalResult {
  const vars: Record<string, string> = { ...ctx.variables };
  if (!input || !input.includes("{{")) {
    return { text: input, variables: vars };
  }

  let output = input;

  // 0. Strip comments first so commented-out macros are never evaluated
  output = output.replace(/\{\{\s*\/\/[\s\S]*?\}\}/g, "");

  if (!ctx.staticPrefixMode) {
    // 1. {{setvar::key::val}} / {{setglobalvar::key::val}}
    output = output.replace(
      /\{\{\s*(setvar|setglobalvar)::([^:}]+)::([^}]*)\}\}/gi,
      (_m, fn: string, rawKey: string, rawVal: string) => {
        const key = rawKey.trim();
        const val = rawVal.trim();
        if (key) {
          vars[fn.toLowerCase() === "setglobalvar" ? `__g_${key}` : key] = val;
        }
        return "";
      }
    );

    // 2. {{addvar::key::delta}} / {{incvar::key}} / {{decvar::key}}
    output = output.replace(
      /\{\{\s*addvar::([^:}]+)::([^}]*)\}\}/gi,
      (_m, rawKey: string, rawDelta: string) => {
        const key = rawKey.trim();
        if (!key) return "";
        const cur = Number(vars[key] ?? 0);
        const delta = Number(rawDelta.trim());
        if (Number.isFinite(cur) && Number.isFinite(delta)) {
          vars[key] = String(cur + delta);
        } else {
          vars[key] = `${vars[key] ?? ""}${rawDelta.trim()}`;
        }
        return "";
      }
    );
    output = output.replace(/\{\{\s*(incvar|decvar)::([^}]+)\}\}/gi, (_m, fn: string, rawKey: string) => {
      const key = rawKey.trim();
      if (!key) return "";
      const cur = Number(vars[key] ?? 0);
      const next = (Number.isFinite(cur) ? cur : 0) + (fn.toLowerCase() === "incvar" ? 1 : -1);
      vars[key] = String(next);
      return "";
    });

    // 3. {{getvar::key}} / {{getglobalvar::key}}
    output = output.replace(
      /\{\{\s*(getvar|getglobalvar)::([^}]+)\}\}/gi,
      (_m, fn: string, rawKey: string) => {
        const key = rawKey.trim();
        return vars[fn.toLowerCase() === "getglobalvar" ? `__g_${key}` : key] ?? "";
      }
    );

    // 4. {{roll:XdY}} / {{roll::XdY}}
    output = output.replace(/\{\{\s*roll:{1,2}([^}]+)\}\}/gi, (_m, expr: string) =>
      evalDiceExpression(expr)
    );

    // 5. Clock / calendar macros
    if (/\{\{\s*(?:date|time|weekday)\s*\}\}/i.test(output)) {
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, "0");
      const dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
      const timeStr = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
      const weekdays = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
      output = output.replace(/\{\{\s*date\s*\}\}/gi, dateStr);
      output = output.replace(/\{\{\s*time\s*\}\}/gi, timeStr);
      output = output.replace(/\{\{\s*weekday\s*\}\}/gi, weekdays[now.getDay()]);
    }

    // 6. Recent message snapshot macros
    output = output.replace(/\{\{\s*lastMessage\s*\}\}/gi, ctx.lastMessage ?? "");
    output = output.replace(/\{\{\s*lastUserMessage\s*\}\}/gi, ctx.lastUserMessage ?? "");
    output = output.replace(/\{\{\s*lastCharMessage\s*\}\}/gi, ctx.lastCharMessage ?? "");
  } else {
    // Strip volatile per-turn variable/time/roll macros in static prefix to preserve cache hits
    output = output.replace(
      /\{\{\s*(?:setvar|getvar|setglobalvar|getglobalvar|addvar|incvar|decvar|roll)::?[^}]*\}\}/gi,
      ""
    );
    output = output.replace(
      /\{\{\s*(?:date|time|weekday|lastMessage|lastUserMessage|lastCharMessage)\s*\}\}/gi,
      ""
    );
  }

  // 7. {{random::a::b::c}} / {{pick::a::b::c}} (deterministic first choice in staticPrefixMode)
  output = output.replace(/\{\{\s*(?:random|pick)::([^}]+)\}\}/gi, (_m, body: string) => {
    const choices = body.split("::").map((s) => s.trim()).filter(Boolean);
    if (!choices.length) return "";
    if (ctx.staticPrefixMode) return choices[0];
    return choices[Math.floor(Math.random() * choices.length)];
  });

  // 8. {{user}} & {{char}}
  output = output.replace(/\{\{\s*user\s*\}\}/gi, ctx.userName || "旅人");
  output = output.replace(/\{\{\s*char\s*\}\}/gi, ctx.charName || "角色");

  // 9. Formatting & cleanup macros
  output = output.replace(/\{\{\s*newline\s*\}\}/gi, "\n");
  output = output.replace(/[ \t\r\n]*\{\{\s*trim\s*\}\}[ \t\r\n]*/gi, "");
  output = output.replace(/\{\{\s*(?:original|idle_duration)\s*\}\}/gi, "");

  return { text: output, variables: vars };
}
