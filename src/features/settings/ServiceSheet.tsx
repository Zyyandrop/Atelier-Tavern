import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Button, List, Row, Section, Sheet, useUiLanguage } from "../../ui";
import { existingConnectionFor, listServices, type Service } from "./services";

/** Every service, by where it can be reached. Choosing only selects; switching requires explicit confirmation. */
export function ServiceSheet({ open, current, onChoose, onClose, title, confirmLabel }: {
  open: boolean;
  current?: string;
  onChoose: (service: Service) => void;
  onClose: () => void;
  title: string;
  confirmLabel?: string;
}) {
  const { t } = useUiLanguage();
  const services = listServices();
  const [selectedId, setSelectedId] = useState<string>(current ?? "");
  useEffect(() => {
    if (open) setSelectedId(current ?? "");
  }, [open, current]);
  const selected = services.find((s) => s.id === selectedId);
  const existing = selected ? existingConnectionFor(selected) : undefined;
  const isSame = Boolean(current && selectedId === current);

  const own = (s: Service) => s.region === "local" || s.id === "custom_openai_relay";
  const groups = [
    { title: t("国内直连", "Reachable from mainland China"), items: services.filter((s) => s.region === "cn") },
    { title: t("国际", "International"), items: services.filter((s) => s.region === "global" && !own(s)) },
    { title: t("自己的", "Your own"), items: services.filter(own) },
  ];
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      className="service-sheet"
      footer={
        <>
          <Button onClick={onClose}>{t("取消", "Cancel")}</Button>
          <Button
            kind="primary"
            disabled={!selected || isSame}
            onClick={() => {
              if (!selected || isSame) return;
              onClose();
              onChoose(selected);
            }}
          >
            {confirmLabel ?? (existing?.apiKey.trim()
              ? t(`切换到 ${selected?.title ?? ""}`, `Switch to ${selected?.title ?? ""}`)
              : t("确定连接", "Confirm connection"))}
          </Button>
        </>
      }
    >
      <p className="field-help" style={{ marginBottom: 12 }}>
        {t("先点选查看，点击下方「确定连接」才会切换；原来的连接和密钥都会保留。",
          "Tap to select first. Nothing changes until you press Confirm, and your existing connections and keys are kept.")}
      </p>
      {groups.map((group) => (
        <Section key={group.title} title={group.title}>
          <List>
            {group.items.map((service) => {
              const linkUrl = service.planPage && service.codingPlanUrl ? service.planPage : service.keyPage;
              const linkLabel = service.region === "local"
                ? t("下载", "Download")
                : service.planPage && service.codingPlanUrl
                  ? t("套餐 / API", "Plan / API")
                  : t("拿 API", "API");
              const saved = existingConnectionFor(service);
              const badge = saved?.apiKey.trim()
                ? t("已保存密钥", "Key saved")
                : service.id === current
                  ? t("当前", "Current")
                  : "";
              return (
                <Row
                  key={service.id}
                  className="service-row"
                  title={badge ? `${service.title} · ${badge}` : service.title}
                  text={service.about}
                  current={service.id === selectedId}
                  onClick={() => setSelectedId(service.id)}
                  end={linkUrl && (
                    <a
                      className="ext-link"
                      href={linkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {linkLabel}
                      <ArrowUpRight aria-hidden />
                    </a>
                  )}
                />
              );
            })}
          </List>
        </Section>
      ))}
    </Sheet>
  );
}
