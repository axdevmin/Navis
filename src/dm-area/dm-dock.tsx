import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useFragment } from "relay-hooks";
import styled from "@emotion/styled/macro";
import { ds } from "../design-system";
import { controlBase, floatingSurface } from "../ui";
import * as Icon from "../feather-icons";
import { ChatToggleContext } from "../authenticated-app-shell";
import { usePropertiesPanel, useSelectedItems } from "../shared-token-state";
import { CombatTracker } from "./combat/combat-tracker";
import { MapNotesPanel } from "./map-notes";
import { SessionNotes } from "./session/session-notes";
import { usePersistedState } from "../hooks/use-persisted-state";
import { LibraryPanel, LibraryShelf } from "./library/library-panel";
import { SoundPanel } from "./sound/sound-panel";
import { TokenPanel } from "./token-panel";
import {
  OPEN_WIKI_SPACE_EVENT,
  useWikiState,
  WikiPanel,
} from "./wiki/wiki-panel";
import { dmDock_MapFragment$key } from "./__generated__/dmDock_MapFragment.graphql";

export type DockTab =
  | "token"
  | "combat"
  | "library"
  | "notes"
  | "sound"
  | "wiki"
  | "chat";

export type DockState = {
  /** Onglet choisi par le MJ ; `null` : panneau fermé. */
  tab: DockTab | null;
  /** Un token est sélectionné : ses réglages passent devant cet onglet. */
  isTokenForced: boolean;
};

export const DOCK_WIDTH = 360;

const DmDockMapFragment = graphql`
  fragment dmDock_MapFragment on Map {
    id
    description
    combat {
      isActive
    }
    ...tokenPanel_MapFragment
    ...combatTracker_MapFragment
    ...mapNotes_MapFragment
  }
`;

const TABS: ReadonlyArray<{
  id: DockTab;
  label: string;
  /** Nom entier, quand le libellé est abrégé faute de place. */
  fullLabel?: string;
  icon: typeof Icon.Book;
}> = [
  { id: "token", label: "Token", icon: Icon.Users },
  { id: "combat", label: "Combat", icon: Icon.Swords },
  {
    id: "library",
    label: "Biblio",
    fullLabel: "Bibliothèque",
    icon: Icon.Image,
  },
  { id: "notes", label: "Notes", icon: Icon.FileText },
  { id: "sound", label: "Son", icon: Icon.Music },
  { id: "wiki", label: "Wiki", icon: Icon.Book },
  { id: "chat", label: "Chat", icon: Icon.MessageCircle },
];

export const getActiveDockTab = (
  state: DockState,
  isCombatActive: boolean
): DockTab | null =>
  state.isTokenForced
    ? "token"
    : state.tab === "combat" && !isCombatActive
    ? null
    : state.tab;

/** Panneau de droite du MJ : fermé, il ne reste que ses onglets. */
export const DmDock = (props: {
  map: dmDock_MapFragment$key;
  state: DockState;
  setState: React.Dispatch<React.SetStateAction<DockState>>;
  getDropPoint: () => [number, number];
  libraryShelf: LibraryShelf;
  setLibraryShelf: (shelf: LibraryShelf) => void;
  expandedParticipantId: string | null;
  setExpandedParticipantId: (participantId: string | null) => void;
}): React.ReactElement => {
  const { state, setState } = props;
  const map = useFragment(DmDockMapFragment, props.map);
  const chat = React.useContext(ChatToggleContext);
  const wikiState = useWikiState();
  const [selectedItems] = useSelectedItems();
  const [arePropertiesHidden] = usePropertiesPanel();

  const activeTab = getActiveDockTab(state, map.combat.isActive);
  const open = (tab: DockTab | null) => setState({ tab, isTokenForced: false });

  const isTokenForced = selectedItems.size > 0 && !arePropertiesHidden;
  React.useEffect(() => {
    setState((state) => ({ ...state, isTokenForced }));
    // chaque nouvelle sélection ramène le token devant
  }, [selectedItems, isTokenForced, setState]);

  // le chat ne compte plus ses messages comme non lus quand il est affiché
  const isChatShown = activeTab === "chat";
  React.useEffect(() => {
    if (chat.isOpen !== isChatShown) chat.toggle();
  }, [chat, isChatShown]);
  const chatRef = React.useRef(chat);
  React.useEffect(() => {
    chatRef.current = chat;
  });
  React.useEffect(
    // l'écran de préparation cache le panneau : le chat n'est plus lu
    () => () => {
      if (chatRef.current.isOpen) chatRef.current.toggle();
    },
    []
  );

  const { showSpace } = wikiState;
  React.useEffect(() => {
    const listener = () => {
      showSpace();
      setState({ tab: "wiki", isTokenForced: false });
    };
    window.addEventListener(OPEN_WIKI_SPACE_EVENT, listener);
    return () => window.removeEventListener(OPEN_WIKI_SPACE_EVENT, listener);
  }, [showSpace, setState]);

  const tabs = TABS.filter((tab) =>
    tab.id === "combat"
      ? map.combat.isActive
      : tab.id === "token"
      ? // sans token sélectionné, il n'aurait rien à montrer
        activeTab === "token" || selectedItems.size > 0
      : tab.id === "sound"
      ? // la barre du bas suffit pour jouer : il ne sert qu'à gérer ses sons
        activeTab === "sound"
      : true
  );
  const hasBadge = (tab: DockTab) =>
    (tab === "chat" && chat.hasUnreadMessages) ||
    (tab === "notes" && map.description.trim() !== "");
  const getLabel = (tab: typeof TABS[number]) =>
    tab.id === "chat" && chat.hasUnreadMessages
      ? "Chat, nouveaux messages"
      : tab.fullLabel ?? tab.label;

  if (activeTab === null) {
    return (
      <Closed role="tablist" aria-label="Panneau du MJ">
        {tabs.map((tab) => (
          <ClosedTab
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={false}
            aria-label={getLabel(tab)}
            title={tab.fullLabel}
            hasBadge={hasBadge(tab.id)}
            isUnread={tab.id === "chat"}
            onClick={() => open(tab.id)}
          >
            <tab.icon boxSize="18px" />
            {tab.label}
          </ClosedTab>
        ))}
      </Closed>
    );
  }

  return (
    <Panel>
      <Tabs role="tablist" aria-label="Panneau du MJ">
        {tabs.map((tab) => (
          <Tab
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={tab.id === activeTab}
            aria-label={getLabel(tab)}
            title={tab.fullLabel}
            hasBadge={hasBadge(tab.id) && tab.id !== activeTab}
            isUnread={tab.id === "chat"}
            onClick={() => open(tab.id)}
          >
            {tab.label}
          </Tab>
        ))}
        <Close
          type="button"
          title="Fermer le panneau"
          aria-label="Fermer le panneau"
          onClick={() => open(null)}
        >
          <Icon.X boxSize="16px" />
        </Close>
      </Tabs>
      <Body role="tabpanel">
        {activeTab === "token" ? (
          <TokenPanel map={map} />
        ) : activeTab === "combat" ? (
          <CombatTracker
            map={map}
            expandedId={props.expandedParticipantId}
            setExpandedId={props.setExpandedParticipantId}
          />
        ) : activeTab === "library" ? (
          <LibraryPanel
            mapId={map.id}
            shelf={props.libraryShelf}
            setShelf={props.setLibraryShelf}
            getDropPoint={props.getDropPoint}
          />
        ) : activeTab === "notes" ? (
          <NotesTab map={map} />
        ) : activeTab === "sound" ? (
          <SoundPanel mapId={map.id} />
        ) : activeTab === "wiki" ? (
          <WikiPanel
            mapId={map.id}
            getDropPoint={props.getDropPoint}
            close={() => open(null)}
            state={wikiState}
          />
        ) : (
          chat.renderChat()
        )}
      </Body>
    </Panel>
  );
};

type NotesScope = "session" | "map";

/** Notes de la séance ou de la carte : on garde le dernier choix. */
const NotesTab = (props: {
  map: React.ComponentProps<typeof MapNotesPanel>["map"];
}) => {
  const [scope, setScope] = usePersistedState<NotesScope>("dmNotesScope", {
    encode: String,
    decode: (value) => (value === "session" ? "session" : "map"),
  });
  return (
    <NotesContainer>
      <Scopes role="radiogroup" aria-label="Notes à afficher">
        {(
          [
            ["map", "Cette carte"],
            ["session", "Toute la séance"],
          ] as const
        ).map(([value, label]) => (
          <Scope
            key={value}
            type="button"
            role="radio"
            aria-checked={scope === value}
            onClick={() => setScope(value)}
          >
            {label}
          </Scope>
        ))}
      </Scopes>
      <div>
        {scope === "map" ? (
          <MapNotesPanel map={props.map} autoFocus />
        ) : (
          <SessionNotes autoFocus />
        )}
      </div>
    </NotesContainer>
  );
};

const NotesContainer = styled.div`
  display: flex;
  flex-direction: column;
  height: 100%;

  > div:last-of-type {
    flex: 1;
    min-height: 0;
  }
`;

const Scopes = styled.div`
  display: flex;
  flex-shrink: 0;
  gap: 2px;
  margin: 12px 16px 4px;
  padding: 3px;
  border-radius: ${ds.radii.md};
  background: ${ds.colors.bg};
`;

const Scope = styled.button`
  ${controlBase}
  flex: 1;
  justify-content: center;
  height: 30px;

  &[aria-checked="true"] {
    background: ${ds.colors.selected};
    color: ${ds.colors.textPrimary};
  }
`;

const badge = (p: { hasBadge: boolean; isUnread: boolean }) =>
  p.hasBadge
    ? `
    &::after {
      content: "";
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: ${p.isUnread ? ds.colors.accent : ds.colors.textMuted};
    }`
    : "";

const Panel = styled.div`
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: ${ds.zIndex.aside + 2};
  display: flex;
  flex-direction: column;
  width: ${DOCK_WIDTH}px;
  max-width: 100%;
  border-left: 1px solid ${ds.colors.border};
  background: ${ds.colors.surface};
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
`;

const Tabs = styled.div`
  display: flex;
  flex-shrink: 0;
  align-items: stretch;
  height: 48px;
  padding: 0 6px 0 8px;
  border-bottom: 1px solid ${ds.colors.border};
`;

const Tab = styled.button<{ hasBadge: boolean; isUnread: boolean }>`
  display: flex;
  /* chacun selon son texte : sept onglets doivent tenir */
  flex: 1 1 auto;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-width: 0;
  padding: 0;
  border: none;
  border-bottom: 2px solid transparent;
  background: none;
  color: ${ds.colors.textSecondary};
  font-family: ${ds.font.sans};
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;

  &:hover {
    color: ${ds.colors.textPrimary};
  }

  &[aria-selected="true"] {
    border-bottom-color: ${ds.colors.accent};
    color: ${ds.colors.textPrimary};
    font-weight: 600;
  }

  ${badge}
`;

const Close = styled.button`
  ${controlBase}
  align-self: center;
  justify-content: center;
  width: 32px;
  padding: 0;
`;

const Body = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
`;

const Closed = styled.div`
  ${floatingSurface}
  position: absolute;
  top: 12px;
  right: 12px;
  z-index: ${ds.zIndex.aside};
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 5px;
`;

const ClosedTab = styled.button<{ hasBadge: boolean; isUnread: boolean }>`
  ${controlBase}
  position: relative;
  flex-direction: column;
  justify-content: center;
  gap: 5px;
  width: 52px;
  height: 50px;
  padding: 0;
  font-size: 11px;

  ${badge}
  &::after {
    position: absolute;
    top: 7px;
    left: calc(50% + 11px);
  }

  /* plus tôt que la barre de gauche : l'écran des joueurs est juste dessous */
  @media (max-width: 720px), (max-height: 780px) {
    width: 38px;
    height: 38px;
    font-size: 0;
    gap: 0;
  }
`;
