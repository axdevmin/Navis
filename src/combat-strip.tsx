import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useFragment } from "relay-hooks";
import styled from "@emotion/styled/macro";
import { ds } from "./design-system";
import { floatingSurface } from "./ui";
import { getFactionMeta } from "./dm-area/combat/combat-faction";
import { HitPointsBar } from "./hit-points";
import { ConditionIcon, resolveConditions } from "./token-conditions";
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
        hp
        hpMax
      }
    }
  }
`;

type Size = "compact" | "large";

const Strip = styled.div<{ size: Size }>`
  ${floatingSurface}
  display: flex;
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

const List = styled.ol`
  display: flex;
  gap: 4px;
  min-width: 0;
  margin: 0;
  padding: 0;
  list-style: none;
  overflow-x: auto;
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
}>`
  display: flex;
  align-items: center;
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
  /* un nom très court laisse quand même lire sa barre de vie */
  min-width: 48px;
`;

const EntryName = styled.span<{ size: Size }>`
  display: flex;
  align-items: center;
  gap: 6px;
  max-width: ${(p) => (p.size === "large" ? "220px" : "120px")};

  > span {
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

const Badge = styled.span`
  position: absolute;
  right: -4px;
  bottom: -3px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  box-shadow: 0 0 0 1.5px ${ds.colors.surface};
`;

/** Garde le participant dont c'est le tour au milieu de la bande. */
const useScrollToCurrent = (currentId: string | null) => {
  const ref = React.useRef<HTMLOListElement | null>(null);
  React.useEffect(() => {
    const list = ref.current;
    const entry = list?.querySelector<HTMLElement>("[aria-current]");
    if (!list || !entry) return;
    const offset =
      entry.getBoundingClientRect().left - list.getBoundingClientRect().left;
    list.scrollTo({
      left:
        list.scrollLeft + offset - (list.clientWidth - entry.clientWidth) / 2,
      behavior: "smooth",
    });
  }, [currentId]);
  return ref;
};

/** Ordre du tour, en bande au-dessus de la carte. */
export const CombatStrip = (props: {
  map: combatStrip_MapFragment$key;
  size?: Size;
  /** Nom du participant que joue cette personne : affiché « Toi ». */
  isMine?: (participant: { name: string; faction: string }) => boolean;
  selectedId?: string | null;
  onSelect?: (participant: { id: string; tokenId: string | null }) => void;
  showInitiative?: boolean;
  children?: React.ReactNode;
}): React.ReactElement | null => {
  const map = useFragment(CombatStripMapFragment, props.map);
  const { combat } = map;
  const size = props.size ?? "compact";
  const listRef = useScrollToCurrent(combat.currentParticipantId);

  if (!combat.isActive) return null;
  const tokensById = new Map(
    map.tokens.map((token) => [token.id, token] as const)
  );

  return (
    <Strip size={size} aria-label="Ordre du tour" role="group">
      <Round size={size}>
        Manche
        <strong>{combat.round}</strong>
      </Round>
      <List ref={listRef}>
        {combat.participants.map((participant) => {
          const isCurrent = participant.id === combat.currentParticipantId;
          const token = participant.tokenId
            ? tokensById.get(participant.tokenId)
            : undefined;
          const [condition] = resolveConditions(
            token?.conditions ?? participant.conditions
          );
          const imageUrl =
            token?.tokenImage?.url ?? token?.imageUrl ?? participant.imageUrl;
          const badgeSize = size === "large" ? 20 : 14;
          return (
            <li key={participant.id}>
              <Entry
                type="button"
                size={size}
                isCurrent={isCurrent}
                isSelected={props.selectedId === participant.id}
                isDown={participant.isDown}
                disabled={!props.onSelect}
                aria-current={isCurrent ? "true" : undefined}
                onClick={() =>
                  props.onSelect?.({
                    id: participant.id,
                    tokenId: participant.tokenId ?? null,
                  })
                }
              >
                <Portrait
                  color={participant.color}
                  diameter={size === "large" ? 48 : 28}
                >
                  {imageUrl ? (
                    <img src={imageUrl} alt="" />
                  ) : (
                    participant.name.trim().charAt(0).toUpperCase() ||
                    getFactionMeta(participant.faction).emoji
                  )}
                  {condition ? (
                    <Badge
                      title={condition.label}
                      style={{
                        width: badgeSize,
                        height: badgeSize,
                        background: condition.color,
                      }}
                    >
                      <ConditionIcon
                        condition={condition}
                        size={badgeSize - 4}
                        color="#141416"
                      />
                    </Badge>
                  ) : null}
                </Portrait>
                <EntryText>
                  <EntryName size={size}>
                    <span>
                      {props.isMine?.(participant) ? "Toi" : participant.name}
                    </span>
                    {participant.isDown ? (
                      <Icon.Skull
                        boxSize={size === "large" ? "18px" : "12px"}
                      />
                    ) : null}
                    {props.showInitiative &&
                    !participant.isVisibleForPlayers ? (
                      <Icon.EyeOff boxSize="12px" />
                    ) : null}
                    {props.showInitiative ? (
                      <small>{participant.initiative}</small>
                    ) : null}
                  </EntryName>
                  {participant.hp != null && participant.hpMax != null ? (
                    <HitPointsBar
                      hp={participant.hp}
                      hpMax={participant.hpMax}
                      height={size === "large" ? 6 : 3}
                    />
                  ) : null}
                </EntryText>
              </Entry>
            </li>
          );
        })}
      </List>
      {props.children}
    </Strip>
  );
};
