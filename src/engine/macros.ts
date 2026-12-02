export interface MacroContext {
  userName: string;
  charName: string;
  variables: Record<string, string>;
  /**
   * When true (used for the cached static prompt prefix), avoids non-deterministic
   * Math.random() rolls and per-turn mutable variable expansions so prompt cache
   * prefixes stay 100% byte-identical across turns.
   */
  staticPrefixMode?: boolean;
}

export interface MacroEvalResult {
  text: string;
  variables: Record<string, string>;
}

/**
 * Evaluates standard Tavern / CCv3 macros:
 * - {{user}}, {{char}}
 * - {{random::a::b::c}}
 * - {{setvar::key::value}}
 * - {{getvar::key}}
 * Silently strips unsupported advanced macros (e.g., {{// ...}}, {{trim}}, {{roll:...}}, {{idle_duration}})
 * so raw template syntax never pollutes narrative prompts.
 */
export function evaluateMacros(input: string, ctx: MacroContext): MacroEvalResult {
  const vars: Record<string, string> = { ...ctx.variables };
  if (!input || !input.includes("{{")) {
    return { text: input, variables: vars };
  }

  let output = input;

  if (!ctx.staticPrefixMode) {
    // 1. {{setvar::key::val}}
    output = output.replace(
      /\{\{\s*setvar::([^:}]+)::([^}]*)\}\}/gi,
      (_m, rawKey: string, rawVal: string) => {
        const key = rawKey.trim();
        const val = rawVal.trim();
        if (key) vars[key] = val;
        return "";
      }
    );

    // 2. {{getvar::key}}
    output = output.replace(/\{\{\s*getvar::([^}]+)\}\}/gi, (_m, rawKey: string) => {
      const key = rawKey.trim();
      return vars[key] ?? "";
    });
  } else {
    // Strip volatile per-turn variable macros in static prefix to preserve cache hits
    output = output.replace(/\{\{\s*(?:setvar|getvar)::[^}]*\}\}/gi, "");
  }

  // 3. {{random::a::b::c}} (deterministic first choice in staticPrefixMode)
  output = output.replace(/\{\{\s*random::([^}]+)\}\}/gi, (_m, body: string) => {
    const choices = body.split("::").map((s) => s.trim()).filter(Boolean);
    if (!choices.length) return "";
    if (ctx.staticPrefixMode) return choices[0];
    return choices[Math.floor(Math.random() * choices.length)];
  });

  // 4. {{user}} & {{char}}
  output = output.replace(/\{\{\s*user\s*\}\}/gi, ctx.userName || "旅人");
  output = output.replace(/\{\{\s*char\s*\}\}/gi, ctx.charName || "角色");

  // 5. Silent cleanup for unsupported advanced macros (comments, trim, unknown double-brace directives)
  output = output.replace(/\{\{\s*\/\/[\s\S]*?\}\}/g, "");
  output = output.replace(/\{\{\s*(?:trim|newline|original|lastMessage|lastUserMessage|lastCharMessage|idle_duration|time|date|weekday|roll:[^}]*|pick::[^}]*|setglobalvar::[^}]*|getglobalvar::[^}]*|addvar::[^}]*|incvar::[^}]*|decvar::[^}]*)\s*\}\}/gi, "");

  return { text: output, variables: vars };
}
