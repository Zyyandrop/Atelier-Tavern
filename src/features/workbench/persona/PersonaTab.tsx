import { useState } from "react";
import { MoreHorizontal, Pencil, Plus, Trash2, WandSparkles } from "lucide-react";
import { makeId } from "../../../db/database";
import { deletePersona, savePersona, selectPersonaId } from "../../../state/data";
import { selectPersona } from "../../../state/selectors";
import { useStore } from "../../../state/store";
import type { Persona } from "../../../types/models";
import {
  Avatar,
  Button,
  confirmDelete,
  List,
  MenuButton,
  Note,
  Row,
  Section,
  useUiLanguage,
} from "../../../ui";
import { useBlockOn } from "../parts/blocks";
import { Page, Pages, usePage } from "../parts/Page";
import { SavedField } from "../parts/SavedField";
import { patchPersona } from "../parts/save";
import { useTextSheet } from "../parts/TextSheet";
import { PersonaHelper } from "./PersonaHelper";
import { usePersonaDraft } from "./usePersonaDraft";

/** From here on a description is folded until it is asked for. */
const LONG = 260;

export function PersonaTab() {
  const { t } = useUiLanguage();
  const personas = useStore((s) => s.personas);
  const current = useStore(selectPersona);
  const isSent = useBlockOn("persona");
  const { page, open, close } = usePage<string>();
  const [helping, setHelping] = useState(false);
  const draft = usePersonaDraft();
  const edited = personas.find((p) => p.id === page);
  const others = personas.filter((p) => p.id !== current?.id);

  const create = async () => {
    const persona: Persona = {
      id: makeId("persona"), name: t("新身份", "New persona"), species: "", description: "", updatedAt: Date.now(),
    };
    await savePersona(persona);
    await selectPersonaId(persona.id);
    open(persona.id);
  };
  const remove = async (persona: Persona) => {
    const sure = await confirmDelete(
      t(`删除身份「${persona.name}」？`, `Delete the persona “${persona.name}”?`),
      t("用过它的对话还在，会改用当前的身份。", "Chats that used it stay and take the current persona.")
    );
    if (!sure) return;
    close();
    await deletePersona(persona.id);
  };

  return (
    <Pages
      page={edited && (
        <PersonaPage
          persona={edited}
          onBack={close}
          onDelete={personas.length > 1 ? () => void remove(edited) : undefined}
        />
      )}
    >
      {!isSent && (
        <Note tone="warn">
          {t("现在的提示词预设没有发送「身份」这一块，角色看不到下面写的内容。", "The prompt preset in use does not send the persona: the character can't see what is written here.")}
        </Note>
      )}
      {current && (
        <Section>
          <div className="me">
            <Avatar name={current.name} size={56} />
            <div className="me-text">
              <h3 className="me-name">{current.name}</h3>
              <p className="field-help">{current.species || t("故事里的你", "You, in the story")}</p>
            </div>
          </div>
          <Description key={current.id} text={current.description} name={current.name} />
          <div className="bench-row-actions">
            <Button icon={<Pencil />} onClick={() => open(current.id)}>{t("编辑", "Edit")}</Button>
            <Button icon={<WandSparkles />} onClick={() => setHelping(true)}>{t("让 AI 帮我写", "Write it with AI")}</Button>
          </div>
        </Section>
      )}
      <Section
        title={t("别的身份", "Other personas")}
        about={others.length
          ? t("点一下就换。这段对话和之后的新对话都用它。", "Tap to switch, for this chat and for new ones.")
          : t("可以准备几个身份，在不同的故事里用。", "Keep several, for different stories.")}
        action={<Button size="small" icon={<Plus />} onClick={() => void create()}>{t("新建", "New")}</Button>}
      >
        {others.length > 0 && (
          <List>
            {others.map((persona) => (
              <Row
                key={persona.id}
                lead={<Avatar name={persona.name} size={36} />}
                title={persona.name}
                text={persona.species || persona.description.replace(/[*#\n-]+/g, " ").trim() || t("还没有写", "Nothing written yet")}
                onClick={() => void selectPersonaId(persona.id)}
                end={
                  <MenuButton
                    label={t(`「${persona.name}」的操作`, `Actions for ${persona.name}`)}
                    icon={<MoreHorizontal />}
                    items={[
                      { label: t("编辑", "Edit"), icon: <Pencil />, onSelect: () => open(persona.id) },
                      { label: t("删除", "Delete"), icon: <Trash2 />, danger: true, onSelect: () => void remove(persona) },
                    ]}
                  />
                }
              />
            ))}
          </List>
        )}
      </Section>
      <PersonaHelper open={helping} onClose={() => setHelping(false)} draft={draft} />
    </Pages>
  );
}

function Description({ text, name }: { text: string; name: string }) {
  const { t } = useUiLanguage();
  const [all, setAll] = useState(false);
  if (!text.trim()) {
    return (
      <p className="me-description is-empty">
        {t(`还没有写。角色只知道你叫「${name}」。`, `Nothing written yet. The character only knows that you are called ${name}.`)}
      </p>
    );
  }
  const isLong = text.length > LONG;
  return (
    <>
      <p className="me-description">{isLong && !all ? `${text.slice(0, LONG).trimEnd()}…` : text}</p>
      {isLong && (
        <Button size="small" kind="plain" className="bench-more" onClick={() => setAll(!all)}>
          {all ? t("收起", "Show less") : t("看全文", "Read all")}
        </Button>
      )}
    </>
  );
}

function PersonaPage({ persona, onBack, onDelete }: { persona: Persona; onBack: () => void; onDelete?: () => void }) {
  const { t } = useUiLanguage();
  const { edit, sheet } = useTextSheet();
  const save = (patch: Partial<Persona>) => patchPersona(persona.id, patch);
  return (
    <Page title={persona.name || t("没有名字", "No name")} onBack={onBack} backLabel={t("回到身份", "Back to the personas")}>
      <div className="bench-form">
        <SavedField label={t("名字", "Name")} value={persona.name} save={(name) => save({ name })}
          help={t("角色会这样称呼你。", "What the characters call you.")} />
        <SavedField label={t("种族和样子", "Species and looks")} value={persona.species ?? ""} save={(species) => save({ species })}
          placeholder={t("一句话，比如：银灰色的狼兽人", "In a few words, such as: a silver-grey wolf")} />
        <SavedField
          label={t("关于你", "About you")}
          rows={6}
          maxRows={18}
          value={persona.description}
          placeholder={t("外貌、性格、说话的习惯、来历……", "Looks, character, way of speaking, past …")}
          save={(description) => save({ description })}
          onEnlarge={() => edit({
            title: persona.name,
            texts: [{
              id: persona.id,
              label: t("关于你", "About you"),
              about: `玩家身份 · ${persona.name}`,
              text: persona.description,
              save: (description) => save({ description }),
            }],
          })}
        />
        {onDelete && (
          <Button size="small" kind="plain" className="bench-delete" onClick={onDelete}>
            {t("删除这个身份", "Delete this persona")}
          </Button>
        )}
      </div>
      {sheet}
    </Page>
  );
}
