import * as React from "react";
import styled from "@emotion/styled/macro";
import * as Icon from "../../feather-icons";
import { ds } from "../../design-system";
import { controlBase } from "../../ui";
import { Modal } from "../../modal";
import { CharacterShelf } from "./character-shelf";
import { ImageShelf } from "./image-shelf";
import { IconButton, Shelf, ShelfMessage, WindowHeader } from "./library-ui";

/** Les deux rayons de la bibliothèque ; les cartes ont leur propre fenêtre. */
export type LibraryShelf = "characters" | "images";

const SHELVES: ReadonlyArray<{
  id: LibraryShelf;
  label: string;
  icon: typeof Icon.Map;
}> = [
  { id: "characters", label: "Personnages", icon: Icon.Users },
  { id: "images", label: "Images", icon: Icon.Image },
];

type Props = {
  mapId: string;
  shelf: LibraryShelf;
  setShelf: (shelf: LibraryShelf) => void;
  /** Où poser un token ajouté d'un clic (coordonnées image). */
  getDropPoint: () => [number, number];
  /** Vrai tant que fermer ferait perdre une création ou un envoi. */
  isBusyRef: React.MutableRefObject<boolean>;
};

/** La bibliothèque dans « Ajouter », à côté de la carte. */
export const LibraryPanel = (props: Props): React.ReactElement => {
  const [isExpanded, setIsExpanded] = React.useState(false);
  const close = () => setIsExpanded(false);

  if (isExpanded) {
    // un seul exemplaire à la fois : refermer recharge ce qui a changé
    return (
      <>
        <ShelfMessage>La bibliothèque est ouverte en grand.</ShelfMessage>
        <Modal onClickOutside={close} onPressEscape={close}>
          <Window onClick={(ev) => ev.stopPropagation()}>
            <WindowHeader title="Bibliothèque" onClose={close}>
              <ShelfTabs shelf={props.shelf} setShelf={props.setShelf} />
            </WindowHeader>
            <WindowBody>
              <CurrentShelf {...props} isWide />
            </WindowBody>
          </Window>
        </Modal>
      </>
    );
  }

  return (
    <Shelf>
      <PanelHeader>
        <ShelfTabs shelf={props.shelf} setShelf={props.setShelf} />
        <IconButton
          type="button"
          title="Ouvrir en grand"
          aria-label="Ouvrir la bibliothèque en grand"
          onClick={() => setIsExpanded(true)}
        >
          <Icon.Maximize boxSize="16px" />
        </IconButton>
      </PanelHeader>
      <PanelBody>
        <CurrentShelf {...props} isWide={false} />
      </PanelBody>
    </Shelf>
  );
};

const CurrentShelf = (props: Props & { isWide: boolean }) =>
  props.shelf === "characters" ? (
    <CharacterShelf
      mapId={props.mapId}
      getDropPoint={props.getDropPoint}
      isWide={props.isWide}
      isBusyRef={props.isBusyRef}
    />
  ) : (
    <ImageShelf isWide={props.isWide} isBusyRef={props.isBusyRef} />
  );

const ShelfTabs = (props: Pick<Props, "shelf" | "setShelf">) => (
  <Tabs role="tablist" aria-label="Rayons de la bibliothèque">
    {SHELVES.map((shelf) => (
      <Tab
        key={shelf.id}
        type="button"
        role="tab"
        aria-selected={shelf.id === props.shelf}
        onClick={() => props.setShelf(shelf.id)}
      >
        <shelf.icon boxSize="14px" />
        {shelf.label}
      </Tab>
    ))}
  </Tabs>
);

const PanelHeader = styled.div`
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px;
`;

const PanelBody = styled.div`
  flex: 1;
  min-height: 0;
`;

const Tabs = styled.div`
  display: flex;
  gap: 2px;
  padding: 2px;
  border-radius: ${ds.radii.md};
  background: rgba(255, 255, 255, 0.05);
`;

const Tab = styled.button`
  ${controlBase}
  height: 28px;
  gap: 6px;
  border-radius: ${ds.radii.sm};

  &[aria-selected="true"] {
    background: ${ds.colors.selected};
    color: ${ds.colors.textPrimary};
  }
`;

const Window = styled.div`
  display: flex;
  flex-direction: column;
  width: calc(100vw - 16px);
  max-width: 1024px;
  height: calc(80vh + 53px);
  overflow: hidden;
  border: 1px solid ${ds.colors.borderStrong};
  border-radius: 14px;
  background: ${ds.colors.surface};
  box-shadow: ${ds.shadows.lg};
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
`;

const WindowBody = styled.div`
  flex: 1;
  min-height: 0;
  padding-top: 12px;
`;
