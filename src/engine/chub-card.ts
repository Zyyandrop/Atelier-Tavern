/**
 * A card of Chub.ai whose picture is not where it should be. The fields are matched the way SillyTavern does it
 * (downloadChubCharacter in src/endpoints/content-manager.js, https://github.com/SillyTavern/SillyTavern, AGPL-3.0).
 */
export interface ChubCardNode {
  topics?: string[];
  max_res_url?: string;
  definition?: Record<string, unknown> | null;
}

export const chubDetailUrl = (fullPath: string): string =>
  `https://api.chub.ai/api/characters/${encodeURI(fullPath)}?full=true`;

/** The card as a file, or null when Chub does not hand out its text. */
export function chubNodeToCard(node: ChubCardNode | undefined, fullPath: string): Record<string, unknown> | null {
  const definition = node?.definition;
  if (!definition?.name || !(definition.personality || definition.first_message)) return null;
  return {
    data: {
      name: definition.name,
      description: definition.personality,
      personality: definition.tavern_personality,
      scenario: definition.scenario,
      first_mes: definition.first_message,
      mes_example: definition.example_dialogs,
      creator_notes: definition.description,
      system_prompt: definition.system_prompt,
      post_history_instructions: definition.post_history_instructions,
      alternate_greetings: definition.alternate_greetings,
      tags: node?.topics,
      creator: fullPath.split("/")[0],
      character_version: "",
      character_book: definition.embedded_lorebook,
      extensions: definition.extensions,
    },
    spec: "chara_card_v2",
    spec_version: "2.0",
  };
}
