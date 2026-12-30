import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "../design-system";
import { controlBase } from "../ui";
import {
  AccessSection,
  DetailsSection,
  NextcloudSection,
  OutlineSection,
} from "./sections";
import type { SectionProps } from "./types";

const TABS = [
  { id: "details", name: "Table", Section: DetailsSection },
  { id: "access", name: "Accès", Section: AccessSection },
  { id: "outline", name: "Wiki Outline", Section: OutlineSection },
  { id: "nextcloud", name: "Nextcloud", Section: NextcloudSection },
] as const;

export type SettingsTab = typeof TABS[number]["id"];

/** Les réglages d'une table, les mêmes pour son MJ et pour l'administrateur. */
export const TableSettings = ({
  initialTab = "details",
  extraTab,
  ...props
}: React.ComponentProps<typeof AccessSection> & {
  initialTab?: SettingsTab;
  /** Ce qu'un seul des deux voit. */
  extraTab?: { name: string; content: React.ReactNode };
}): React.ReactElement => {
  const [tab, setTab] = React.useState<SettingsTab | "extra">(initialTab);
  const tabsRef = React.useRef<HTMLDivElement>(null);
  const tabs: Array<{ id: SettingsTab | "extra"; name: string }> = [
    ...TABS,
    ...(extraTab ? [{ id: "extra" as const, name: extraTab.name }] : []),
  ];
  const Section = TABS.find(({ id }) => id === tab)
    ?.Section as React.FC<SectionProps>;

  return (
    <>
      <Tabs
        ref={tabsRef}
        role="tablist"
        aria-label="Réglages de la table"
        onKeyDown={(ev) => {
          const step =
            ev.key === "ArrowRight" ? 1 : ev.key === "ArrowLeft" ? -1 : 0;
          if (step === 0) return;
          const index =
            (tabs.findIndex(({ id }) => id === tab) + step + tabs.length) %
            tabs.length;
          setTab(tabs[index].id);
          tabsRef.current?.querySelectorAll("button")[index].focus();
        }}
      >
        {tabs.map(({ id, name }) => (
          <Tab
            key={id}
            type="button"
            role="tab"
            id={`settings-tab-${id}`}
            aria-selected={tab === id}
            aria-controls="settings-panel"
            tabIndex={tab === id ? 0 : -1}
            onClick={() => setTab(id)}
          >
            {name}
          </Tab>
        ))}
      </Tabs>
      <Panel
        id="settings-panel"
        role="tabpanel"
        aria-labelledby={`settings-tab-${tab}`}
      >
        {tab === "extra" ? (
          extraTab?.content
        ) : (
          <Section key={props.data.id} {...props} />
        )}
      </Panel>
    </>
  );
};

const Tabs = styled.div`
  display: flex;
  flex-shrink: 0;
  gap: 4px;
  padding: 10px 16px;
  overflow-x: auto;
  border-bottom: 1px solid ${ds.colors.border};
  scrollbar-width: none;
  touch-action: pan-x;

  &::-webkit-scrollbar {
    display: none;
  }
`;

const Tab = styled.button`
  ${controlBase}
  flex-shrink: 0;

  &[aria-selected="true"] {
    background: ${ds.colors.selected};
    color: ${ds.colors.textPrimary};
  }

  &:focus-visible {
    outline: 2px solid ${ds.colors.accent};
    outline-offset: -2px;
  }
`;

const Panel = styled.div`
  flex: 1;
  min-height: 0;
  padding: 24px 20px 28px;
  overflow-y: auto;
  touch-action: pan-y;
`;
