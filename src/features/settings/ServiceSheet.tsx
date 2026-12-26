import { List, Row, Section, Sheet, useUiLanguage } from "../../ui";
import { listServices, type Service } from "./services";

/** Every service, by where it can be reached. */
export function ServiceSheet({ open, current, onChoose, onClose, title }: {
  open: boolean;
  current?: string;
  onChoose: (service: Service) => void;
  onClose: () => void;
  title: string;
}) {
  const { t } = useUiLanguage();
  const services = listServices();
  const own = (s: Service) => s.region === "local" || s.id === "custom_openai_relay";
  const groups = [
    { title: t("国内直连", "Reachable from mainland China"), items: services.filter((s) => s.region === "cn") },
    { title: t("国际", "International"), items: services.filter((s) => s.region === "global" && !own(s)) },
    { title: t("自己的", "Your own"), items: services.filter(own) },
  ];
  return (
    <Sheet open={open} onClose={onClose} title={title} className="service-sheet">
      {groups.map((group) => (
        <Section key={group.title} title={group.title}>
          <List>
            {group.items.map((service) => (
              <Row
                key={service.id}
                className="service-row"
                title={service.title}
                text={service.about}
                current={service.id === current}
                onClick={() => {
                  onClose();
                  onChoose(service);
                }}
              />
            ))}
          </List>
        </Section>
      ))}
    </Sheet>
  );
}
