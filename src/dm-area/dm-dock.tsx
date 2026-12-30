import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useFragment } from "relay-hooks";
import styled from "@emotion/styled/macro";
import { ds } from "../design-system";
import { controlBase, translucentSurface } from "../ui";
import * as Icon from "../feather-icons";
import { ChatToggleContext } from "../authenticated-app-shell";
import {
  usePropertiesPanel,
  useSelectedFighter,
  useSelectedItems,
} from "../shared-token-state";
import { ExpandableShelf } from "./library/expandable-shelf";
import { ImageShelf } from "./library/image-shelf";
import { CombatTracker } from "./combat/combat-tracker";
import { MapNotesPanel } from "./map-notes";
import { SessionNotes } from "./session/session-notes";
import { useIntegrations } from "../hooks/use-integrations";
import { usePersistedState } from "../hooks/use-persisted-state";
import { PanelBoundary } from "./panel-boundary";
import { TokenPanel } from "./token-panel";
import {
  OPEN_WIKI_SPACE_EVENT,
  useWikiState,
  WikiPanel,
} from "./wiki/wiki-panel";
import { dmDock_MapFragment$key } from "./__generated__/dmDock_MapFragment.graphql";

/** Ce que le MJ a ouvert à droite, en dehors du token choisi. */
export type DockView = "combat" | "notebook" | "chat";

export type DockState = {
  /** `null` : rien d'ouvert, la carte prend toute la place. */
  view: DockView | null;
  /** Un token ou un combattant est choisi : ses réglages passent devant. */
  isTokenShown: boolean;
};

export const DOCK_WIDTH = 360;

const DmDockMapFragment = graphql`
  fragment dmDock_MapFragment on Map {
    id
    combat {
      isActive
    }
    ...tokenPanel_MapFragment
    ...combatTracker_MapFragment
    ...mapNotes_MapFragment
  }
`;

const TITLES: Record<DockView, string> = {
  combat: "Ordre du tour",
  notebook: "Carnet",
  chat: "Chat",
};

export const getShownDockView = (
  state: DockState,
  isCombatActive: boolean
): DockView | "token" | null =>
  state.isTokenShown
    ? "token"
    : state.view === "combat" && !isCombatActive
    ? null
    : state.view;

/** Panneau de droite du MJ : une seule chose à la fois, ou rien. */
export const DmDock = (props: {
  map: dmDock_MapFragment$key;
  state: DockState;
  setState: React.Dispatch<React.SetStateAction<DockState>>;
  getDropPoint: () => [number, number];
  notebook: ReturnType<typeof useNotebook>;
  isAddingParticipant: boolean;
  setIsAddingParticipant: (isAdding: boolean) => void;
  /** Échap sert déjà à autre chose sur la carte. */
  isEscapeTaken: boolean;
}): React.ReactElement | null => {
  const { state, setState, notebook } = props;
  const map = useFragment(DmDockMapFragment, props.map);
  const chat = React.useContext(ChatToggleContext);
  const [selectedItems, clearSelectedItems] = useSelectedItems();
  const selectedFighter = useSelectedFighter();
  const [arePropertiesHidden] = usePropertiesPanel();

  const view = getShownDockView(state, map.combat.isActive);
  const close = () => setState({ view: null, isTokenShown: false });
  /** Ce qu'on lisait avant de choisir un token. */
  const behind = getShownDockView(
    { ...state, isTokenShown: false },
    map.combat.isActive
  );

  const isTokenShown =
    (selectedItems.size > 0 || selectedFighter !== null) &&
    !arePropertiesHidden;
  React.useEffect(() => {
    setState((state) => ({ ...state, isTokenShown }));
    // chaque nouvelle sélection ramène ses réglages devant
  }, [selectedItems, selectedFighter, isTokenShown, setState]);

  // le chat ne compte plus ses messages comme non lus quand il est affiché
  const isChatShown = view === "chat";
  React.useEffect(() => {
    if (chat.isOpen !== isChatShown) chat.toggle();
  }, [chat, isChatShown]);
  const chatRef = React.useRef(chat);
  React.useEffect(() => {
    chatRef.current = chat;
  });
  React.useEffect(
    // l'écran de préparation cache le panneau : le chat n'est plus lu, et le
    // token choisi ne doit pas repasser devant au retour
    () => () => {
      if (chatRef.current.isOpen) chatRef.current.toggle();
      clearSelectedItems();
    },
    [clearSelectedItems]
  );

  const escapeRef = React.useRef<(() => void) | null>(null);
  React.useEffect(() => {
    escapeRef.current =
      view === null || props.isEscapeTaken
        ? null
        : view === "token"
        ? clearSelectedItems
        : close;
  });
  React.useEffect(() => {
    const listener = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape" || ev.defaultPrevented) return;
      // un champ ou une fenêtre ouverte passent d'abord
      if (isField(ev.target) || hasOpenWindow()) return;
      escapeRef.current?.();
    };
    // avant les fenêtres : elles se ferment, et ne seraient plus là
    window.addEventListener("keydown", listener, true);
    return () => window.removeEventListener("keydown", listener, true);
  }, []);

  if (view === null) return null;

  const closeButton = (
    <HeaderIcon
      type="button"
      title="Fermer le panneau (Échap)"
      aria-label="Fermer le panneau"
      onClick={close}
    >
      <Icon.X boxSize="16px" />
    </HeaderIcon>
  );

  if (view === "token") {
    return (
      <Panel
        aria-label={
          selectedFighter === null ? "Token choisi" : "Combattant choisi"
        }
      >
        {behind !== null && behind !== "token" ? (
          <Back
            type="button"
            onClick={() =>
              setState((state) => ({ ...state, isTokenShown: false }))
            }
          >
            <Icon.ChevronLeft boxSize="14px" />
            {TITLES[behind]}
          </Back>
        ) : null}
        <Body>
          <PanelBoundary close={close}>
            <TokenPanel map={map} actions={closeButton} />
          </PanelBoundary>
        </Body>
      </Panel>
    );
  }

  return (
    <Panel aria-label={TITLES[view]}>
      <Header>
        <h2>{TITLES[view]}</h2>
        {view === "combat" ? (
          <HeaderButton
            type="button"
            aria-expanded={props.isAddingParticipant}
            onClick={() =>
              props.setIsAddingParticipant(!props.isAddingParticipant)
            }
          >
            <Icon.Plus boxSize="14px" />
            Ajouter
          </HeaderButton>
        ) : null}
        {closeButton}
      </Header>
      <Body>
        <PanelBoundary key={view} close={close}>
          {view === "combat" ? (
            <CombatTracker
              map={map}
              isAdding={props.isAddingParticipant}
              stopAdding={() => props.setIsAddingParticipant(false)}
            />
          ) : view === "notebook" ? (
            <Notebook
              map={map}
              mapId={map.id}
              notebook={notebook}
              getDropPoint={props.getDropPoint}
              close={close}
            />
          ) : (
            chat.renderChat()
          )}
        </PanelBoundary>
      </Body>
    </Panel>
  );
};

const isField = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

/** Un menu ou une fenêtre est ouvert : Échap est pour lui. */
const hasOpenWindow = () =>
  Array.from(
    document.querySelectorAll(
      '[role="dialog"], [role="alertdialog"], [role="menu"], [role^="menuitem"], [data-toolbar-popup="menu"], #sound-sheet, #modal > *'
    )
  ).some(
    (element) =>
      element.getClientRects().length > 0 &&
      getComputedStyle(element).visibility !== "hidden"
  );

type Shelf = "map" | "session" | "wiki" | "images";

const SHELVES: ReadonlyArray<{ id: Shelf; label: string }> = [
  { id: "map", label: "Cette carte" },
  { id: "session", label: "Séance" },
  { id: "wiki", label: "Wiki" },
  { id: "images", label: "Images" },
];

/** Ce que le carnet montre : on garde le dernier choix. */
export const useNotebook = () => {
  const [shelf, setShelf] = usePersistedState<Shelf>("dmNotesScope", {
    encode: String,
    decode: (value) =>
      SHELVES.find(({ id }) => id === value)?.id ?? SHELVES[0].id,
  });
  const wiki = useWikiState();
  const { showSpace, setHistory } = wiki;
  React.useEffect(() => {
    const listener = () => {
      showSpace();
      setShelf("wiki");
    };
    window.addEventListener(OPEN_WIKI_SPACE_EVENT, listener);
    return () => window.removeEventListener(OPEN_WIKI_SPACE_EVENT, listener);
  }, [showSpace, setShelf]);
  const openPage = (pageId: string) => {
    setHistory([pageId]);
    setShelf("wiki");
  };
  return { shelf, setShelf, wiki, openPage };
};

/** Les notes de la carte, celles de la séance, le wiki et les images. */
const Notebook = (props: {
  map: React.ComponentProps<typeof MapNotesPanel>["map"];
  mapId: string;
  notebook: ReturnType<typeof useNotebook>;
  getDropPoint: () => [number, number];
  close: () => void;
}) => {
  const { setShelf, wiki } = props.notebook;
  const { hasWiki } = useIntegrations();
  const shelves = SHELVES.filter(({ id }) => id !== "wiki" || hasWiki);
  // le wiki a pu être retiré pendant qu'on le lisait
  const shelf =
    shelves.find(({ id }) => id === props.notebook.shelf)?.id ?? "map";
  return (
    <NotebookContainer>
      <Shelves role="radiogroup" aria-label="Pages du carnet">
        {shelves.map(({ id, label }) => (
          <ShelfButton
            key={id}
            type="button"
            role="radio"
            aria-checked={shelf === id}
            onClick={() => setShelf(id)}
          >
            {label}
          </ShelfButton>
        ))}
      </Shelves>
      <div>
        <PanelBoundary key={shelf}>
          {shelf === "map" ? (
            <MapNotesPanel map={props.map} autoFocus />
          ) : shelf === "session" ? (
            <SessionNotes autoFocus />
          ) : shelf === "images" ? (
            <Images>
              <ExpandableShelf title="Images">
                {(size) => <ImageShelf {...size} />}
              </ExpandableShelf>
            </Images>
          ) : (
            <WikiPanel
              mapId={props.mapId}
              getDropPoint={props.getDropPoint}
              close={props.close}
              state={wiki}
            />
          )}
        </PanelBoundary>
      </div>
    </NotebookContainer>
  );
};

const NotebookContainer = styled.div`
  display: flex;
  flex-direction: column;
  height: 100%;

  > div:last-of-type {
    flex: 1;
    min-height: 0;
  }
`;

/** Aligné sur les autres pages du carnet. */
const Images = styled.div`
  height: 100%;
  padding: 0 4px;
`;

const Shelves = styled.div`
  display: flex;
  flex-shrink: 0;
  gap: 2px;
  margin: 4px 16px 8px;
  padding: 3px;
  border-radius: ${ds.radii.md};
  background: ${ds.colors.bg};
`;

const ShelfButton = styled.button`
  ${controlBase}
  flex: 1;
  justify-content: center;
  height: 30px;

  &[aria-checked="true"] {
    background: ${ds.colors.selected};
    color: ${ds.colors.textPrimary};
  }
`;

const Panel = styled.aside`
  position: absolute;
  top: 0;
  right: 0;
  bottom: var(--sound-bar-height, 0px);
  z-index: ${ds.zIndex.aside + 2};
  display: flex;
  flex-direction: column;
  width: ${DOCK_WIDTH}px;
  max-width: 100%;
  border-left: 1px solid ${ds.colors.border};
  ${translucentSurface(0.82)}
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
`;

const Header = styled.div`
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 4px;
  height: 52px;
  padding: 0 10px 0 16px;

  > h2 {
    flex: 1;
    margin: 0;
    font-size: 16px;
    font-weight: 600;
  }
`;

const HeaderButton = styled.button`
  ${controlBase}

  &[aria-expanded="true"] {
    background: ${ds.colors.selected};
    color: ${ds.colors.textPrimary};
  }
`;

const HeaderIcon = styled.button`
  ${controlBase}
  flex-shrink: 0;
  justify-content: center;
  width: 32px;
  padding: 0;
`;

/** Revient à ce que le token choisi a recouvert. */
const Back = styled.button`
  ${controlBase}
  flex-shrink: 0;
  align-self: flex-start;
  gap: 4px;
  margin: 8px 0 -6px 8px;
  padding: 0 10px 0 6px;
`;

const Body = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
`;
