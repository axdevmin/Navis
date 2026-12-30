import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useFragment, useMutation } from "relay-hooks";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import { controlBase, floatingSurface } from "../../ui";
import { ConditionIcon, resolveConditions } from "../../token-conditions";
import * as Icon from "../../feather-icons";
import { MenuItem, MenuSeparator, MoreMenu } from "../more-menu";
import { CombatLayout, CombatStrip } from "../../combat-strip";
import { useSelectedItems, useSelectToken } from "../../shared-token-state";
import { combatBar_MapFragment$key } from "./__generated__/combatBar_MapFragment.graphql";
import { combatBar_FinishInitiativeMutation } from "./__generated__/combatBar_FinishInitiativeMutation.graphql";
import { combatBar_NextTurnMutation } from "./__generated__/combatBar_NextTurnMutation.graphql";
import { combatBar_ShowHitPointsMutation } from "./__generated__/combatBar_ShowHitPointsMutation.graphql";
import { combatBar_PreviousTurnMutation } from "./__generated__/combatBar_PreviousTurnMutation.graphql";

const CombatBarMapFragment = graphql`
  fragment combatBar_MapFragment on Map {
    id
    combat {
      isActive
      isWaitingInitiative
      participants {
        id
        name
        tokenId
        isInitiativePending
        faction
        hpMax
        showHpToPlayers
      }
      expirations {
        participantId
        name
        conditionId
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
        combat {
          currentParticipantId
          participants {
            id
            tokenId
          }
        }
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
        combat {
          currentParticipantId
          participants {
            id
            tokenId
          }
        }
        ...combatBar_MapFragment
      }
    }
  }
`;

const FinishInitiativeMutation = graphql`
  mutation combatBar_FinishInitiativeMutation(
    $input: CombatFinishInitiativeInput!
  ) {
    combatFinishInitiative(input: $input) {
      updatedMap {
        id
        ...combatBar_MapFragment
      }
    }
  }
`;

const ShowHitPointsMutation = graphql`
  mutation combatBar_ShowHitPointsMutation(
    $input: CombatUpdateParticipantInput!
  ) {
    combatUpdateParticipant(input: $input) {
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
    "[role=slider], [role=tablist], [role=radiogroup], [role=dialog], [role=menu]"
  ) !== null;

type Turn = { readonly id: string; readonly tokenId: string | null };
type TurnState = {
  readonly currentParticipantId: string | null;
  readonly participants: ReadonlyArray<Turn>;
};

/** Ordre du tour au-dessus de la carte du MJ, avec le passage du tour. */
export const CombatBar = (props: {
  map: combatBar_MapFragment$key;
  /** Participant sans token sur la carte : ses réglages sont dans la liste. */
  onSelectParticipant: (participantId: string) => void;
  /** Les réglages d'un token sont ouverts. */
  isTokenShown: boolean;
  /** Ou ceux d'une ligne, dans l'ordre du tour. */
  expandedParticipantId: string | null;
  expandParticipant: (participantId: string) => void;
  layout: CombatLayout;
  onChangeLayout: (layout: CombatLayout) => void;
  /** Ouvre l'ordre du tour, avec le formulaire d'ajout ou non. */
  openOrder: (options: { isAdding: boolean }) => void;
  end: () => void;
}): React.ReactElement | null => {
  const map = useFragment(CombatBarMapFragment, props.map);
  const { isActive } = map.combat;
  const mapId = map.id;
  const [nextTurn] = useMutation<combatBar_NextTurnMutation>(NextTurnMutation);
  const [previousTurn] =
    useMutation<combatBar_PreviousTurnMutation>(PreviousTurnMutation);
  const [finishInitiative] = useMutation<combatBar_FinishInitiativeMutation>(
    FinishInitiativeMutation
  );
  const [showHitPoints] = useMutation<combatBar_ShowHitPointsMutation>(
    ShowHitPointsMutation
  );
  const selectToken = useSelectToken();
  const [selectedItems] = useSelectedItems();

  /** Ouvre ses réglages ; `false` : il n'a pas de token, c'est sa ligne. */
  const select = ({ id, tokenId }: Turn): boolean => {
    if (tokenId !== null && selectToken(tokenId)) return true;
    props.onSelectParticipant(id);
    return false;
  };
  /** Sans token, il a fallu passer par sa ligne : on en revient ensuite. */
  const detourRef = React.useRef<string | null>(null);
  /** Des réglages ouverts passent à celui dont c'est le tour. */
  const follow = ({ currentParticipantId, participants }: TurnState) => {
    const current = participants.find(({ id }) => id === currentParticipantId);
    if (!current) return;
    const { expandedParticipantId, isTokenShown } = props;
    if (
      (isTokenShown && selectedItems.size === 1) ||
      (expandedParticipantId !== null &&
        expandedParticipantId === detourRef.current)
    ) {
      detourRef.current = select(current) ? null : current.id;
    } else if (expandedParticipantId !== null) {
      props.expandParticipant(current.id);
    }
  };
  const goNext = () =>
    nextTurn({ variables: { input: { mapId } } }).then(({ combatNextTurn }) =>
      latestRef.current.follow(combatNextTurn.updatedMap.combat)
    );
  const goBack = () =>
    previousTurn({ variables: { input: { mapId } } }).then(
      ({ combatPreviousTurn }) =>
        latestRef.current.follow(combatPreviousTurn.updatedMap.combat)
    );
  // la réponse arrive après coup : le volet a pu être fermé entre-temps
  const latestRef = React.useRef({ follow, goNext, goBack });
  React.useEffect(() => {
    latestRef.current = { follow, goNext, goBack };
  });

  React.useEffect(() => {
    if (!isActive) return;
    const listener = (ev: KeyboardEvent) => {
      if (ev.defaultPrevented || ev.repeat) return;
      if (isTyping(ev.target) || usesArrowKeys(ev.target)) return;
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (ev.key === "ArrowRight") {
        ev.preventDefault();
        latestRef.current.goNext();
      } else if (ev.key === "ArrowLeft") {
        ev.preventDefault();
        latestRef.current.goBack();
      }
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [isActive]);

  const selected = map.combat.participants.find(
    (participant) =>
      participant.tokenId != null && selectedItems.has(participant.tokenId)
  );

  if (!isActive) return null;
  const pending = map.combat.participants
    .filter((participant) => participant.isInitiativePending)
    .map((participant) => participant.name);
  // les PV des héros sont toujours visibles, ceux des autres au choix du MJ
  const enemies = map.combat.participants.filter(
    (participant) => participant.faction !== "hero" && participant.hpMax != null
  );
  const areEnemyHitPointsShown = enemies.every(
    (participant) => participant.showHpToPlayers
  );

  const menu = (
    <MoreMenu label="Régler le combat">
      {(close) => (
        <div role="menu" aria-label="Régler le combat">
          <MenuItem
            icon={<Icon.Plus />}
            onClick={() => {
              close();
              props.openOrder({ isAdding: true });
            }}
          >
            Ajouter un participant
          </MenuItem>
          <MenuItem
            icon={<Icon.Swords />}
            onClick={() => {
              close();
              props.openOrder({ isAdding: false });
            }}
          >
            Changer l'ordre du tour
          </MenuItem>
          <MenuItem
            icon={props.layout === "list" ? <Icon.Columns /> : <Icon.List />}
            onClick={() => {
              close();
              props.onChangeLayout(props.layout === "list" ? "strip" : "list");
            }}
          >
            {props.layout === "list"
              ? "Afficher en bande"
              : "Afficher en liste"}
          </MenuItem>
          {enemies.length > 0 ? (
            <MenuItem
              icon={<Icon.Eye />}
              isChecked={areEnemyHitPointsShown}
              onClick={() => {
                const showHpToPlayers = !areEnemyHitPointsShown;
                for (const enemy of enemies) {
                  if (enemy.showHpToPlayers === showHpToPlayers) continue;
                  showHitPoints({
                    variables: {
                      input: {
                        mapId,
                        participantId: enemy.id,
                        showHpToPlayers,
                      },
                    },
                  });
                }
              }}
            >
              Montrer les PV des ennemis
            </MenuItem>
          ) : null}
          <MenuSeparator />
          <MenuItem
            icon={<Icon.X />}
            isDanger
            onClick={() => {
              close();
              props.end();
            }}
          >
            Terminer le combat
          </MenuItem>
        </div>
      )}
    </MoreMenu>
  );

  return (
    <Container>
      <CombatStrip
        map={map}
        showInitiative
        layout={props.layout}
        selectedId={selected?.id ?? null}
        onSelect={select}
      >
        {map.combat.isWaitingInitiative ? (
          <TurnButtons>
            {menu}
            <NextButton
              type="button"
              title={`On attend ${pending.join(
                ", "
              )}. Leur résultat se note aussi dans l'ordre du tour.`}
              onClick={() =>
                finishInitiative({ variables: { input: { mapId } } })
              }
            >
              <Icon.Dice boxSize="16px" />
              Lancer pour les autres
            </NextButton>
          </TurnButtons>
        ) : (
          <TurnButtons>
            {menu}
            <PreviousButton
              type="button"
              title="Précédent (←)"
              aria-label="Précédent"
              onClick={goBack}
            >
              <Icon.ChevronLeft boxSize="16px" />
            </PreviousButton>
            <NextButton
              type="button"
              title="Suivant (→)"
              aria-label="Suivant"
              onClick={goNext}
            >
              <NextLabel>Suivant</NextLabel>
              <Icon.ChevronRight boxSize="16px" />
            </NextButton>
          </TurnButtons>
        )}
      </CombatStrip>
      {map.combat.expirations.length > 0 ? (
        <Expirations role="status">
          {map.combat.expirations.map(
            ({ participantId, name, conditionId }) => {
              const [condition] = resolveConditions([conditionId]);
              if (!condition) return null;
              return (
                <li key={`${participantId} ${conditionId}`}>
                  <span style={{ background: condition.color }}>
                    <ConditionIcon
                      condition={condition}
                      size={13}
                      color="#141416"
                    />
                  </span>
                  <strong>{name}</strong> n'a plus l'état « {condition.label} »
                </li>
              );
            }
          )}
        </Expirations>
      ) : null}
    </Container>
  );
};

const Container = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  max-width: 100%;
  max-height: 100%;
  min-width: 0;

  > * {
    min-height: 0;
  }

  /* son menu passe par-dessus les états terminés */
  > :first-child {
    position: relative;
    z-index: 1;
  }

  [data-layout="list"] > & {
    align-items: flex-start;
  }
`;

const Expirations = styled.ul`
  ${floatingSurface}
  flex-shrink: 0;
  max-width: 100%;
  margin: 0;
  padding: 6px 14px 6px 8px;
  font-size: 13px;
  list-style: none;

  > li {
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 3px 0;
  }

  > li > span {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    margin-right: 4px;
    border-radius: 50%;
  }

  strong {
    font-weight: 600;
  }
`;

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
  padding: 0 14px;
  background: ${ds.colors.accent};
  color: ${ds.colors.onAccent};
  font-size: 14px;
  font-weight: 600;

  &:hover {
    background: ${ds.colors.accentHover};
    color: ${ds.colors.onAccent};
  }
`;

/** Sur téléphone, la place va à ceux qui jouent. */
const NextLabel = styled.span`
  @media (max-width: 480px) {
    [data-layout="strip"] & {
      display: none;
    }
  }
`;
