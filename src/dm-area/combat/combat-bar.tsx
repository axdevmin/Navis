import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useFragment, useMutation } from "relay-hooks";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import { controlBase } from "../../ui";
import * as Icon from "../../feather-icons";
import { CombatLayout, CombatStrip } from "../../combat-strip";
import { useSelectedItems, useSelectToken } from "../../shared-token-state";
import { combatBar_MapFragment$key } from "./__generated__/combatBar_MapFragment.graphql";
import { combatBar_NextTurnMutation } from "./__generated__/combatBar_NextTurnMutation.graphql";
import { combatBar_PreviousTurnMutation } from "./__generated__/combatBar_PreviousTurnMutation.graphql";

const CombatBarMapFragment = graphql`
  fragment combatBar_MapFragment on Map {
    id
    combat {
      isActive
      participants {
        id
        tokenId
      }
    }
    ...combatStrip_MapFragment
  }
`;

const NextTurnMutation = graphql`
  mutation combatBar_NextTurnMutation($input: CombatNextTurnInput!) {
    combatNextTurn(input: $input) {
      updatedMap {
        id
        ...combatBar_MapFragment
      }
    }
  }
`;

const PreviousTurnMutation = graphql`
  mutation combatBar_PreviousTurnMutation($input: CombatPreviousTurnInput!) {
    combatPreviousTurn(input: $input) {
      updatedMap {
        id
        ...combatBar_MapFragment
      }
    }
  }
`;

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) &&
      (target as HTMLInputElement).type !== "checkbox"));

/** Contrôles qui se servent eux-mêmes des flèches (curseurs, onglets…). */
const usesArrowKeys = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  target.closest(
    "[role=slider], [role=tablist], [role=radiogroup], [role=dialog]"
  ) !== null;

/** Ordre du tour au-dessus de la carte du MJ, avec le passage du tour. */
export const CombatBar = (props: {
  map: combatBar_MapFragment$key;
  /** Participant sans token sur la carte : ses réglages sont dans la liste. */
  onSelectParticipant: (participantId: string) => void;
  layout: CombatLayout;
  onChangeLayout: (layout: CombatLayout) => void;
}): React.ReactElement | null => {
  const map = useFragment(CombatBarMapFragment, props.map);
  const { isActive } = map.combat;
  const mapId = map.id;
  const [nextTurn] = useMutation<combatBar_NextTurnMutation>(NextTurnMutation);
  const [previousTurn] =
    useMutation<combatBar_PreviousTurnMutation>(PreviousTurnMutation);
  const selectToken = useSelectToken();
  const [selectedItems] = useSelectedItems();

  React.useEffect(() => {
    if (!isActive) return;
    const listener = (ev: KeyboardEvent) => {
      if (ev.defaultPrevented || ev.repeat) return;
      if (isTyping(ev.target) || usesArrowKeys(ev.target)) return;
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (ev.key === "ArrowRight") {
        ev.preventDefault();
        nextTurn({ variables: { input: { mapId } } });
      } else if (ev.key === "ArrowLeft") {
        ev.preventDefault();
        previousTurn({ variables: { input: { mapId } } });
      }
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [isActive, mapId, nextTurn, previousTurn]);

  const selected = map.combat.participants.find(
    (participant) =>
      participant.tokenId != null && selectedItems.has(participant.tokenId)
  );

  return (
    <CombatStrip
      map={map}
      showInitiative
      layout={props.layout}
      onChangeLayout={props.onChangeLayout}
      selectedId={selected?.id ?? null}
      onSelect={({ id, tokenId }) => {
        if (tokenId === null || !selectToken(tokenId)) {
          props.onSelectParticipant(id);
        }
      }}
    >
      <TurnButtons>
        <PreviousButton
          type="button"
          title="Tour précédent (←)"
          aria-label="Tour précédent"
          onClick={() => previousTurn({ variables: { input: { mapId } } })}
        >
          <Icon.ChevronLeft boxSize="16px" />
        </PreviousButton>
        <NextButton
          type="button"
          title="Tour suivant (→)"
          onClick={() => nextTurn({ variables: { input: { mapId } } })}
        >
          Tour suivant
          <Icon.ChevronRight boxSize="16px" />
        </NextButton>
      </TurnButtons>
    </CombatStrip>
  );
};

const TurnButtons = styled.div`
  display: flex;
  flex-shrink: 0;
  gap: 5px;
`;

const PreviousButton = styled.button`
  ${controlBase}
  flex-shrink: 0;
  justify-content: center;
  width: 32px;
  height: auto;
  min-height: 40px;
  padding: 0;
`;

const NextButton = styled.button`
  ${controlBase}
  flex: 1 0 auto;
  justify-content: center;
  height: auto;
  min-height: 40px;
  padding: 0 10px 0 16px;
  background: ${ds.colors.accent};
  color: ${ds.colors.onAccent};
  font-size: 14px;
  font-weight: 600;

  &:hover {
    background: ${ds.colors.accentHover};
    color: ${ds.colors.onAccent};
  }
`;
