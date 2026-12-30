import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useFragment } from "relay-hooks";
import styled from "@emotion/styled/macro";
import { ds } from "./design-system";
import { startWithGameMaster } from "./game-master";
import { usePersistedState } from "./hooks/use-persisted-state";
import { controlBase, floatingSurface } from "./ui";
import { getFactionMeta } from "./dm-area/combat/combat-faction";
import { HitPointsBar } from "./hit-points";
import { getStanding, getTurnName, groupTurns } from "./combat-groups";
import {
  ConditionIcon,
  TokenCondition,
  resolveConditions,
} from "./token-conditions";
import * as Icon from "./feather-icons";
import { combatStrip_MapFragment$key } from "./__generated__/combatStrip_MapFragment.graphql";

const CombatStripMapFragment = graphql`
  fragment combatStrip_MapFragment on Map {
    id
    tokens {
      id
      conditions
      imageUrl
      tokenImage {
        id
        url
      }
    }
    combat {
      isActive
      round
      currentParticipantId
      isWaitingInitiative
      participants {
        id
        name
        faction
        initiative
        color
        imageUrl
        tokenId
        isVisibleForPlayers
        isDown
        conditions
        groupId
        isInitiativePending
        hp
        hpMax
      }
    }
  }
`;

type Size = "compact" | "large";

const sum = (values: ReadonlyArray<number>) =>
  values.reduce((total, value) => total + value, 0);

/** En bande au-dessus de la carte, ou en liste sur le côté. */
export type CombatLayout = "strip" | "list";

/** Chaque écran garde son choix : le MJ, le plateau et les joueurs. */
export const useCombatLayout = (screen: "dm" | "board" | "player") =>
  usePersistedState<CombatLayout>(`navis.combatLayout.${screen}`, {
    encode: (value) => value,
    decode: (value) => (value === "list" ? "list" : "strip"),
  });

const Strip = styled.div<{ size: Size; isList: boolean }>`
  ${floatingSurface}
  display: flex;
  flex-direction: ${(p) => (p.isList ? "column" : "row")};
  width: ${(p) =>
    !p.isList ? "auto" : p.size === "large" ? "320px" : "240px"};
  max-height: 100%;
  align-items: stretch;
  max-width: 100%;
  padding: ${(p) => (p.size === "large" ? "8px" : "5px")};
  gap: ${(p) => (p.size === "large" ? "8px" : "5px")};
  pointer-events: all;
`;

const Round = styled.div<{ size: Size }>`
  display: flex;
  flex-direction: column;
  justify-content: center;
  flex-shrink: 0;
  padding: 0 ${(p) => (p.size === "large" ? "14px" : "8px")};
  font-size: ${(p) => (p.size === "large" ? "14px" : "11px")};
  line-height: 1.25;
  color: ${ds.colors.textSecondary};

  strong {
    font-size: ${(p) => (p.size === "large" ? "26px" : "16px")};
    font-weight: 700;
    color: ${ds.colors.textPrimary};
    font-variant-numeric: tabular-nums;
  }
`;

const ListHeader = styled.div<{ size: Size }>`
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: 4px;

  > button {
    ${controlBase}
    height: ${(p) => (p.size === "large" ? "44px" : "32px")};
    padding: 0 8px;
    font-size: ${(p) => (p.size === "large" ? "19px" : "13px")};
  }

  > button:first-of-type {
    flex: 1;
    color: ${ds.colors.textPrimary};
    font-weight: 600;

    > span {
      margin-left: auto;
      font-weight: 500;
      color: ${ds.colors.textSecondary};
      font-variant-numeric: tabular-nums;
    }
  }
`;

const LayoutButton = styled.button`
  ${controlBase}
  flex-shrink: 0;
  justify-content: center;
  width: 32px;
  height: auto;
  min-height: 40px;
  padding: 0;
`;

const List = styled.ol<{ isList: boolean }>`
  display: flex;
  flex-direction: ${(p) => (p.isList ? "column" : "row")};
  gap: 4px;
  min-width: 0;
  min-height: 0;
  margin: 0;
  padding: 0;
  list-style: none;
  overflow: ${(p) => (p.isList ? "hidden auto" : "auto hidden")};
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }
`;

const Entry = styled.button<{
  size: Size;
  isCurrent: boolean;
  isSelected: boolean;
  isDown: boolean;
  isList: boolean;
}>`
  display: flex;
  align-items: center;
  width: ${(p) => (p.isList ? "100%" : "auto")};
  gap: ${(p) => (p.size === "large" ? "12px" : "8px")};
  height: 100%;
  @media (pointer: coarse) {
    min-height: 44px;
  }
  padding: ${(p) =>
    p.size === "large" ? "6px 14px 6px 8px" : "4px 9px 4px 5px"};
  border-radius: ${ds.radii.md};
  border: 1px solid
    ${(p) =>
      p.isCurrent
        ? ds.colors.accent
        : p.isSelected
        ? ds.colors.borderStrong
        : "transparent"};
  background: ${(p) =>
    p.isCurrent
      ? ds.colors.accentMuted
      : p.isSelected
      ? ds.colors.selected
      : "transparent"};
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: ${(p) => (p.size === "large" ? "19px" : "13px")};
  font-weight: ${(p) => (p.isCurrent ? 650 : 500)};
  text-align: left;
  opacity: ${(p) => (p.isDown ? 0.5 : 1)};
  cursor: pointer;

  &:disabled {
    cursor: default;
  }

  &:hover:not(:disabled) {
    background: ${(p) =>
      p.isCurrent ? ds.colors.accentMuted : ds.colors.hover};
  }
`;

export const Portrait = styled.span<{ color: string; diameter: number }>`
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: ${(p) => p.diameter}px;
  height: ${(p) => p.diameter}px;
  border-radius: 50%;
  background: ${(p) => p.color};
  color: rgba(0, 0, 0, 0.7);
  font-size: ${(p) => Math.round(p.diameter * 0.42)}px;
  font-weight: 700;

  > img {
    width: 100%;
    height: 100%;
    border-radius: 50%;
    object-fit: cover;
  }
`;

const EntryText = styled.span`
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  /* un nom très court laisse quand même lire sa barre de vie */
  min-width: 48px;
`;

const EntryName = styled.span<{ size: Size; isList: boolean }>`
  display: flex;
  align-items: center;
  gap: 6px;

  > span:first-of-type {
    max-width: ${(p) =>
      p.isList ? "none" : p.size === "large" ? "200px" : "100px"};
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  > small {
    margin-left: auto;
    font-size: 0.85em;
    font-weight: 500;
    color: ${ds.colors.textMuted};
    font-variant-numeric: tabular-nums;
  }
`;

/** En bande, la place manque : au-delà, on compte. */
const MAX_BADGES_IN_STRIP = 3;

const Badges = styled.span<{ size: Size; isList: boolean }>`
  display: flex;
  flex-wrap: ${(p) => (p.isList ? "wrap" : "nowrap")};
  align-items: center;
  flex-shrink: 0;
  gap: ${(p) => (p.size === "large" ? "4px" : "3px")};

  > span {
    display: flex;
    align-items: center;
    justify-content: center;
    width: ${(p) => (p.size === "large" ? "22px" : "15px")};
    height: ${(p) => (p.size === "large" ? "22px" : "15px")};
    border-radius: 50%;
  }

  > small {
    font-size: ${(p) => (p.size === "large" ? "15px" : "11px")};
    font-weight: 600;
    color: ${ds.colors.textSecondary};
    font-variant-numeric: tabular-nums;
  }
`;

/** Tous les états d'un tour, les mêmes que sur son token. */
const ConditionBadges = (props: {
  conditions: ReadonlyArray<TokenCondition>;
  size: Size;
  isList: boolean;
}): React.ReactElement | null => {
  const { conditions, size, isList } = props;
  if (conditions.length === 0) return null;
  const visible = isList
    ? conditions
    : conditions.slice(0, MAX_BADGES_IN_STRIP);
  const hidden = conditions.slice(visible.length);
  return (
    <Badges size={size} isList={isList}>
      {visible.map((condition) => (
        <span
          key={condition.id}
          role="img"
          title={condition.label}
          aria-label={condition.label}
          style={{ background: condition.color }}
        >
          <ConditionIcon
            condition={condition}
            size={size === "large" ? 16 : 11}
            color="#141416"
          />
        </span>
      ))}
      {hidden.length > 0 ? (
        <small title={hidden.map(({ label }) => label).join(", ")}>
          +{hidden.length}
        </small>
      ) : null}
    </Badges>
  );
};

/** Garde le participant dont c'est le tour au milieu de la bande. */
const useScrollToCurrent = (key: string) => {
  const ref = React.useRef<HTMLOListElement | null>(null);
  React.useEffect(() => {
    const list = ref.current;
    const entry = list?.querySelector<HTMLElement>("[aria-current]");
    if (!list || !entry) return;
    const listRect = list.getBoundingClientRect();
    const entryRect = entry.getBoundingClientRect();
    list.scrollTo({
      left:
        list.scrollLeft +
        (entryRect.left - listRect.left) -
        (listRect.width - entryRect.width) / 2,
      top:
        list.scrollTop +
        (entryRect.top - listRect.top) -
        (listRect.height - entryRect.height) / 2,
      behavior: "smooth",
    });
  }, [key]);
  return ref;
};

/** Ordre du tour, en bande au-dessus de la carte ou en liste sur le côté. */
export const CombatStrip = (props: {
  map: combatStrip_MapFragment$key;
  size?: Size;
  /** Nom du participant que joue cette personne : affiché « Toi ». */
  isMine?: (participant: { name: string; faction: string }) => boolean;
  selectedId?: string | null;
  onSelect?: (participant: { id: string; tokenId: string | null }) => void;
  showInitiative?: boolean;
  layout?: CombatLayout;
  /** Absent : pas de bouton, le choix se fait ailleurs. */
  onChangeLayout?: (layout: CombatLayout) => void;
  children?: React.ReactNode;
}): React.ReactElement | null => {
  const map = useFragment(CombatStripMapFragment, props.map);
  const { combat } = map;
  const size = props.size ?? "compact";
  const isList = props.layout === "list";
  const [isCollapsed, setIsCollapsed] = React.useState(false);
  // les joueurs ne savent pas qui joue, seulement que ce n'est aucun de ceux
  // qu'ils voient
  const isHiddenTurn = !combat.currentParticipantId;
  const listRef = useScrollToCurrent(
    `${combat.currentParticipantId} ${isList} ${isCollapsed}`
  );

  if (!combat.isActive) return null;
  const tokensById = new Map(
    map.tokens.map((token) => [token.id, token] as const)
  );

  return (
    <Strip size={size} isList={isList} aria-label="Ordre du tour" role="group">
      {isList ? (
        <ListHeader size={size}>
          <button
            type="button"
            aria-expanded={!isCollapsed}
            title={isCollapsed ? "Déplier" : "Replier"}
            onClick={() => setIsCollapsed((value) => !value)}
          >
            {isCollapsed ? (
              <Icon.ChevronRight boxSize="16px" />
            ) : (
              <Icon.ChevronDown boxSize="16px" />
            )}
            Combat
            <span>Manche {combat.round}</span>
          </button>
          {props.onChangeLayout ? (
            <button
              type="button"
              title="Afficher en bande"
              aria-label="Afficher en bande"
              onClick={() => props.onChangeLayout?.("strip")}
            >
              <Icon.Columns boxSize="16px" />
            </button>
          ) : null}
        </ListHeader>
      ) : (
        <Round size={size}>
          Manche
          <strong>{combat.round}</strong>
        </Round>
      )}
      <List
        ref={listRef}
        isList={isList}
        style={isList && isCollapsed ? { display: "none" } : undefined}
      >
        {isHiddenTurn ? (
          <li>
            <Entry
              type="button"
              size={size}
              isCurrent
              isSelected={false}
              isDown={false}
              isList={isList}
              disabled
              aria-current="true"
            >
              <Portrait
                color={ds.colors.hover}
                diameter={size === "large" ? 48 : 28}
                style={{ color: ds.colors.textPrimary }}
              >
                {combat.isWaitingInitiative ? (
                  <Icon.Dice boxSize={size === "large" ? "24px" : "15px"} />
                ) : (
                  <Icon.EyeOff boxSize={size === "large" ? "24px" : "15px"} />
                )}
              </Portrait>
              <span style={{ whiteSpace: "nowrap" }}>
                {combat.isWaitingInitiative
                  ? "Initiative…"
                  : `${startWithGameMaster({ withRole: true })} joue`}
              </span>
            </Entry>
          </li>
        ) : null}
        {groupTurns(combat.participants).map((members) => {
          const standing = getStanding(members);
          const [lead] = standing;
          const isCurrent = members.some(
            ({ id }) => id === combat.currentParticipantId
          );
          const token = lead.tokenId ? tokensById.get(lead.tokenId) : undefined;
          const conditions = resolveConditions(
            standing.flatMap(
              (member) =>
                (member.tokenId
                  ? tokensById.get(member.tokenId)?.conditions
                  : null) ?? member.conditions
            )
          );
          const imageUrl =
            token?.tokenImage?.url ?? token?.imageUrl ?? lead.imageUrl;
          // la barre d'un groupe : ce qui reste à tous ses membres
          const withHitPoints = members.filter(
            (member) => member.hp != null && member.hpMax != null
          );
          const isDown = members.every((member) => member.isDown);
          const badges = (
            <ConditionBadges
              conditions={conditions}
              size={size}
              isList={isList}
            />
          );
          return (
            <li key={members[0].id}>
              <Entry
                type="button"
                size={size}
                isCurrent={isCurrent}
                isSelected={members.some(({ id }) => id === props.selectedId)}
                isDown={isDown}
                isList={isList}
                disabled={!props.onSelect}
                aria-current={isCurrent ? "true" : undefined}
                onClick={() =>
                  props.onSelect?.({
                    id: lead.id,
                    tokenId: lead.tokenId ?? null,
                  })
                }
              >
                <Portrait
                  color={lead.color}
                  diameter={size === "large" ? 48 : 28}
                >
                  {imageUrl ? (
                    <img src={imageUrl} alt="" />
                  ) : (
                    lead.name.trim().charAt(0).toUpperCase() ||
                    getFactionMeta(lead.faction).emoji
                  )}
                </Portrait>
                <EntryText>
                  <EntryName size={size} isList={isList}>
                    <span>
                      {props.isMine?.(lead) ? "Toi" : getTurnName(members)}
                    </span>
                    {isDown ? (
                      <Icon.Skull
                        boxSize={size === "large" ? "18px" : "12px"}
                      />
                    ) : null}
                    {props.showInitiative && !lead.isVisibleForPlayers ? (
                      <Icon.EyeOff boxSize="12px" />
                    ) : null}
                    {isList ? null : badges}
                    {lead.isInitiativePending ? (
                      <small title="Initiative attendue">?</small>
                    ) : props.showInitiative ? (
                      <small>{lead.initiative}</small>
                    ) : null}
                  </EntryName>
                  {withHitPoints.length > 0 ? (
                    <HitPointsBar
                      hp={sum(withHitPoints.map((member) => member.hp ?? 0))}
                      hpMax={sum(
                        withHitPoints.map((member) => member.hpMax ?? 0)
                      )}
                      height={size === "large" ? 6 : 3}
                    />
                  ) : null}
                  {isList ? badges : null}
                </EntryText>
              </Entry>
            </li>
          );
        })}
      </List>
      {!isList && props.onChangeLayout ? (
        <LayoutButton
          type="button"
          title="Afficher en liste"
          aria-label="Afficher en liste"
          onClick={() => props.onChangeLayout?.("list")}
        >
          <Icon.List boxSize="16px" />
        </LayoutButton>
      ) : null}
      {props.children}
    </Strip>
  );
};
