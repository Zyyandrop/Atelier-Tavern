import type { ApiPreset } from "../types/models";

const KEY = "atelier-connections-answered";

const read = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}") as Record<string, string>;
  } catch {
    return {};
  }
};

/** Everything an answer depends on, as a short number: the key itself is not written down here. */
function mark({ apiKey, baseUrl, protocol, model }: ApiPreset): string {
  let hash = 5381;
  for (const char of [apiKey, baseUrl, protocol, model].join("\n")) hash = (hash * 33 + char.codePointAt(0)!) >>> 0;
  return hash.toString(36);
}

/** Whether this connection has answered as it is set now. Another key or model has not been tried yet. */
export const hasAnswered = (preset: ApiPreset): boolean => read()[preset.id] === mark(preset);

export function noteAnswer(preset: ApiPreset, answered: boolean): void {
  if (hasAnswered(preset) === answered) return;
  const { [preset.id]: _, ...rest } = read();
  localStorage.setItem(KEY, JSON.stringify(answered ? { ...rest, [preset.id]: mark(preset) } : rest));
}
