import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import { Modal } from "../../modal";
import { ShelfMessage, WindowHeader } from "./library-ui";

export type ShelfSize = {
  isWide: boolean;
  /** Ouvrir le rayon en grand ; absent quand il l'est déjà. */
  expand?: () => void;
};

/** Un rayon posé à côté de la carte, que l'on peut aussi ouvrir en grand. */
export const ExpandableShelf = (props: {
  title: string;
  children: (size: ShelfSize) => React.ReactElement;
}): React.ReactElement => {
  const [isExpanded, setIsExpanded] = React.useState(false);
  const close = () => setIsExpanded(false);

  if (!isExpanded) {
    return props.children({ isWide: false, expand: () => setIsExpanded(true) });
  }
  // un seul exemplaire à la fois : refermer recharge ce qui a changé
  return (
    <>
      <ShelfMessage>{props.title} : ouvert en grand.</ShelfMessage>
      <Modal onClickOutside={close} onPressEscape={close}>
        <Window onClick={(ev) => ev.stopPropagation()}>
          <WindowHeader title={props.title} onClose={close} />
          <WindowBody>{props.children({ isWide: true })}</WindowBody>
        </Window>
      </Modal>
    </>
  );
};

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
