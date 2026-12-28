import { db, makeId } from "../db/database";
import { isOpenRouterPreset } from "../engine/billing";
import { isSealedCard } from "../engine/card-crypto";
import { CONTENT_RATING_OPTIONS, ratingAllowsNsfwDiscover } from "../engine/content-rating";
import { fetchFilterConfig, fetchOpenRouterCredits, saveFilterConfig, syncNativeSystemBars } from "../engine/platform-http";
import type {
  ApiPreset,
  AppSettings,
  CharacterCard,
  ChatSession,
  ContentRating,
  LorebookEntry,
  Persona,
  PromptPreset,
  RegexPreset,
  RegexScript,
  SmallModelHelperConfig,
  UiStyle,
} from "../types/models";
import { isExperimental, PLAIN_LOOK } from "../modes/looks";
import { tr } from "../ui/language";
import { selectApiPreset, selectCardMap, selectPersona, selectSession, selectSettings } from "./selectors";
import { getState, notify, setState, upsert, without } from "./store";

export const loadMessages = (sessionId: string) =>
  db.messages.where("sessionId").equals(sessionId).sortBy("seq");

/** Reads everything again. Keeps the open session unless another one is asked for. */
export async function reloadAll(sessionId?: string): Promise<void> {
  const [settings, cards, sessions, lorebooks, regexScripts, personas, promptPresets, apiPresets] =
    await Promise.all([
      db.settings.get("singleton"),
      db.cards.orderBy("updatedAt").reverse().toArray(),
      db.sessions.orderBy("updatedAt").reverse().toArray(),
      db.lorebooks.toArray(),
      db.regexScripts.toArray(),
      db.personas.toArray(),
      db.promptPresets.toArray(),
      db.apiPresets.toArray(),
    ]);
  const { activeSessionId } = getState();
  const next =
    sessionId ??
    (sessions.some((s) => s.id === activeSessionId) ? activeSessionId : (sessions[0]?.id ?? null));
  const messages = next ? await loadMessages(next) : [];
  setState((now) => ({
    settings: settings ?? now.settings,
    cards, sessions, lorebooks, regexScripts, personas, promptPresets, apiPresets,
    activeSessionId: next,
    messages,
  }));
}

/* Settings */

export async function updateSettings(patch: Partial<AppSettings>): Promise<void> {
  const { settings } = getState();
  if (!settings) return;
  setState((now) => ({ settings: now.settings && { ...now.settings, ...patch } }));
  if (!(await db.settings.update("singleton", patch))) {
    await db.settings.put({ ...settings, ...patch });
  }
}

/** Puts on a look. The player has chosen, so none is remembered any longer. */
export const chooseLook = (uiStyle: UiStyle): Promise<void> =>
  updateSettings({
    uiStyle, experimentalLooks: selectSettings(getState()).experimentalLooks, lastExperimentalLook: undefined,
  });

/** Offers the experimental looks or not. Turning it on puts none of them on, turning it off takes one off. */
export function offerExperimentalLooks(on: boolean): Promise<void> {
  const saved = getState().settings?.uiStyle;
  const { uiStyle } = selectSettings(getState());
  return updateSettings({
    experimentalLooks: on,
    uiStyle: !on && isExperimental(uiStyle) ? PLAIN_LOOK : uiStyle,
    ...(saved && isExperimental(saved) && { lastExperimentalLook: saved }),
  });
}

/** Colours the system bars like the screen edges of the look in use. */
export function syncSystemBars(): void {
  const { theme } = selectSettings(getState());
  // A look may give one page other edges than the next
  const style = getComputedStyle(document.querySelector(".shell") ?? document.documentElement);
  void syncNativeSystemBars(theme, {
    status: style.getPropertyValue("--bar-top").trim(),
    navigation: style.getPropertyValue("--bar-bottom").trim(),
  });
}

export const updateSmallModel = (patch: Partial<SmallModelHelperConfig>) =>
  updateSettings({ smallModelConfig: { ...selectSettings(getState()).smallModelConfig, ...patch } });

/** The workshop has a switch of its own for adult cards. Left open, it would show them at 12+ too. */
async function closeWorkshopTo(contentRating: ContentRating): Promise<void> {
  const blockNsfw = !ratingAllowsNsfwDiscover(contentRating);
  const rules = await fetchFilterConfig();
  if (rules && rules.blockNsfw !== blockNsfw) await saveFilterConfig({ ...rules, blockNsfw });
}

export async function changeContentRating(contentRating: ContentRating): Promise<void> {
  await updateSettings({ contentRating });
  void closeWorkshopTo(contentRating).catch((err: unknown) => console.warn("Workshop filter not updated", err));
  const label = CONTENT_RATING_OPTIONS.find((o) => o.id === contentRating)?.label ?? contentRating;
  const english = contentRating === "18+_intense" ? "18+ unfiltered" : contentRating;
  notify(tr(`分级已切换为「${label}」，对话、润色和工坊同时生效。`, `Rating set to ${english} for chat, polishing and the workshop.`));
}

/* Cards */

/** Saves a card. Of a protected card only the reply language can be changed. */
export async function saveCard(card: CharacterCard): Promise<void> {
  const existing = selectCardMap(getState()).get(card.id);
  let next = card;
  if (existing && isSealedCard(existing)) {
    if (existing.protection?.allowPlayerStyleTweak === false) {
      notify(tr("作者已锁定这张保护卡，不能修改。", "The author locked this protected card."));
      return;
    }
    next = { ...existing, englishLosslessCn: card.englishLosslessCn, updatedAt: Date.now() };
  }
  await db.cards.put(next);
  setState((now) => ({ cards: upsert(now.cards, next, true) }));
}

export async function setCardSeries(cardId: string, input: string): Promise<void> {
  const name = input.trim().replace(/\s+/g, " ").slice(0, 60);
  const same = getState().cards.find((c) => c.seriesName?.toLowerCase() === name.toLowerCase());
  const seriesName = same?.seriesName ?? (name || undefined);
  if (!(await db.cards.update(cardId, { seriesName }))) {
    throw new Error(tr("角色卡不存在", "Character card not found."));
  }
  setState((now) => ({ cards: now.cards.map((c) => (c.id === cardId ? { ...c, seriesName } : c)) }));
}

/** Puts the cards of a series in this order. Protected cards too: it is not part of what they protect. */
export async function orderSeries(ids: readonly string[]): Promise<void> {
  await db.transaction("rw", db.cards, () =>
    Promise.all(ids.map((id, seriesOrder) => db.cards.update(id, { seriesOrder })))
  );
  setState((now) => ({
    cards: now.cards.map((c) => (ids.includes(c.id) ? { ...c, seriesOrder: ids.indexOf(c.id) } : c)),
  }));
}

export async function deleteCard(id: string): Promise<void> {
  await db.transaction("rw", [db.cards, db.assets, db.lorebooks, db.regexScripts], async () => {
    await db.cards.delete(id);
    await db.assets.where("cardId").equals(id).delete();
    await db.lorebooks.where("cardId").equals(id).delete();
    await db.regexScripts.where("cardId").equals(id).delete();
  });
  await reloadAll();
  notify(tr("已删除角色卡和它的资源。", "Deleted the card and its assets."));
}

/** An empty card. What belongs into its fields is shown there, and never saved as if the player wrote it. */
export async function createCard(kind: "character" | "world", name = ""): Promise<CharacterCard> {
  const now = Date.now();
  const world = kind === "world";
  const card: CharacterCard = {
    id: makeId("card"),
    name: name.trim() || (world ? tr("未命名世界", "Unnamed world") : tr("未命名角色", "Unnamed character")),
    cardKind: kind,
    gender: "any",
    tagline: "",
    description: "",
    personality: "",
    scenario: "",
    firstMes: "",
    alternateGreetings: [],
    mesExample: "",
    systemPrompt: "本世界为纯 Furry 兽人世界观，严禁出现普通人类。",
    postHistoryInstructions: "",
    responseFormat: "",
    freeModeRules: "",
    storylines: [],
    creatorNotes: "",
    tags: ["Furry", selectSettings(getState()).workshopTag],
    creator: "Local",
    characterVersion: "1.0",
    spec: "chara_card_v3",
    assets: [],
    englishLosslessCn: false,
    createdAt: now,
    updatedAt: now,
  };
  await db.cards.put(card);
  setState((s) => ({ cards: [card, ...s.cards] }));
  return card;
}

/** True, with a note to the player, when the owner of a row is a protected card. */
function isLocked(cardId: string | null | undefined): boolean {
  if (!cardId || !isSealedCard(selectCardMap(getState()).get(cardId))) return false;
  notify(tr("这是作者保护卡，世界书和正则不能修改。", "This card is protected: its lorebook and scripts can't be changed."));
  return true;
}

/* Lorebooks */

export async function saveLorebooks(entries: LorebookEntry[]): Promise<void> {
  const open = entries.filter((e) => !e.cardId || !isSealedCard(selectCardMap(getState()).get(e.cardId)));
  if (!open.length) return void (entries.length && isLocked(entries[0].cardId));
  await db.lorebooks.bulkPut(open);
  setState((now) => ({ lorebooks: open.reduce((all, entry) => upsert(all, entry), now.lorebooks) }));
}

export async function deleteLorebook(id: string): Promise<void> {
  await db.lorebooks.delete(id);
  setState((now) => ({ lorebooks: without(now.lorebooks, id) }));
}

export async function clearCardLorebooks(cardId: string): Promise<void> {
  if (isLocked(cardId)) return;
  await db.lorebooks.where("cardId").equals(cardId).delete();
  setState((now) => ({ lorebooks: now.lorebooks.filter((e) => e.cardId !== cardId) }));
  notify(tr("已清空这张卡的世界书。", "Cleared this card's lorebook."));
}

/* Regex scripts */

/**
 * Saves scripts. Whoever writes a script for a card or preset wants it to run;
 * whoever only sorts or switches off has not said so: `allow` false.
 */
export async function saveRegexScripts(scripts: RegexScript[], allow = true): Promise<void> {
  if (scripts.some((s) => isLocked(s.cardId))) return;
  await db.regexScripts.bulkPut(scripts);
  setState((now) => ({ regexScripts: scripts.reduce((all, s) => upsert(all, s), now.regexScripts) }));
  const owners = scripts.flatMap((s) => s.cardId ?? s.presetId ?? []);
  if (allow && owners.length) await allowRegexOwners(owners, true);
}

export async function deleteRegexScripts(ids: readonly string[]): Promise<void> {
  await db.regexScripts.bulkDelete([...ids]);
  setState((now) => ({ regexScripts: now.regexScripts.filter((s) => !ids.includes(s.id)) }));
}

/** Lets the scripts of these cards or presets run, or stops them. */
export async function allowRegexOwners(ids: readonly string[], allow: boolean): Promise<void> {
  const { settings } = getState();
  const allowed = new Set(settings?.allowedRegexOwners);
  const asked = new Set(settings?.askedRegexOwners);
  const before = [allowed.size, asked.size];
  for (const id of ids) {
    asked.add(id);
    if (allow) allowed.add(id);
    else allowed.delete(id);
  }
  if (allowed.size === before[0] && asked.size === before[1]) return;
  await updateSettings({ allowedRegexOwners: [...allowed], askedRegexOwners: [...asked] });
}

export const saveRegexPresets = (regexPresets: RegexPreset[], activeRegexPresetId?: string) =>
  updateSettings({ regexPresets, activeRegexPresetId });

/* Personas */

export async function savePersona(persona: Persona): Promise<void> {
  await db.personas.put(persona);
  setState((now) => ({ personas: upsert(now.personas, persona) }));
}

export async function selectPersonaId(id: string): Promise<void> {
  const session = selectSession(getState());
  if (session) await patchSession(session.id, { personaId: id });
  await updateSettings({ activePersonaId: id });
}

export async function deletePersona(id: string): Promise<void> {
  const now = getState();
  if (now.personas.length <= 1) {
    notify(tr("至少保留一个身份。", "Keep at least one persona."));
    return;
  }
  const wasActive = selectPersona(now)?.id === id;
  await db.personas.delete(id);
  setState((s) => ({ personas: without(s.personas, id) }));
  if (wasActive) await selectPersonaId(getState().personas[0].id);
}

/* Prompt presets */

export async function savePromptPreset(preset: PromptPreset): Promise<void> {
  await db.promptPresets.put(preset);
  setState((now) => ({ promptPresets: upsert(now.promptPresets, preset) }));
}

export const selectPromptPresetId = (id: string) => updateSettings({ activePromptPresetId: id });

export async function deletePromptPreset(id: string): Promise<void> {
  const { promptPresets, settings } = getState();
  if (promptPresets.length <= 1) {
    notify(tr("至少保留一个提示词预设。", "Keep at least one prompt preset."));
    return;
  }
  await db.transaction("rw", [db.promptPresets, db.regexScripts], async () => {
    await db.promptPresets.delete(id);
    await db.regexScripts.where("presetId").equals(id).delete();
  });
  setState((now) => ({
    promptPresets: without(now.promptPresets, id),
    regexScripts: now.regexScripts.filter((s) => s.presetId !== id),
  }));
  if (settings?.activePromptPresetId === id) await selectPromptPresetId(getState().promptPresets[0].id);
}

/* API presets */

export async function saveApiPreset(preset: ApiPreset): Promise<void> {
  // The state first: two fields that save in one moment must see each other's change.
  setState((now) => ({ apiPresets: upsert(now.apiPresets, preset) }));
  await db.apiPresets.put(preset);
}

export const selectApiPresetId = (id: string) => updateSettings({ activePresetId: id });

export async function deleteApiPreset(id: string): Promise<void> {
  const { apiPresets, settings } = getState();
  if (apiPresets.length <= 1) {
    notify(tr("至少保留一个连接。", "Keep at least one connection."));
    return;
  }
  await db.apiPresets.delete(id);
  setState((now) => ({ apiPresets: without(now.apiPresets, id) }));
  if (settings?.activePresetId === id) await selectApiPresetId(getState().apiPresets[0].id);
}

export async function patchApiPresetById(id: string, patch: Partial<ApiPreset>): Promise<void> {
  const preset = getState().apiPresets.find((p) => p.id === id);
  if (preset) await saveApiPreset({ ...preset, ...patch, updatedAt: Date.now() });
}

export async function patchApiPreset(patch: Partial<ApiPreset>): Promise<void> {
  const preset = selectApiPreset(getState());
  if (preset) await saveApiPreset({ ...preset, ...patch, updatedAt: Date.now() });
}

/** Whose balance `credits` is. The balance of one key must not stand beside another. */
let creditsKey = "";

export async function refreshCredits(preset = selectApiPreset(getState())): Promise<void> {
  const key = preset && isOpenRouterPreset(preset) ? preset.apiKey.trim() : "";
  if (key !== creditsKey) setState({ credits: null });
  creditsKey = key;
  if (!key) return setState({ creditsLoading: false });
  setState({ creditsLoading: true });
  try {
    const credits = await fetchOpenRouterCredits(key);
    if (credits && key === creditsKey) setState({ credits });
  } finally {
    if (key === creditsKey) setState({ creditsLoading: false });
  }
}

/* Sessions: the plain write. What a session does is in sessions.ts. */

export async function patchSession(
  id: string,
  patch: Partial<ChatSession>
): Promise<boolean> {
  const found = await db.sessions.update(id, patch);
  setState((now) => ({ sessions: now.sessions.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));
  return found > 0;
}
