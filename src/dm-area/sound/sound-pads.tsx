import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import { controlBase } from "../../ui";
import * as Icon from "../../feather-icons";
import { Input } from "../../input";
import { BUILTIN_AMBIENCES, BUILTIN_EFFECTS } from "../../sound/builtin-sounds";
import { matchesSearch } from "../library/matches-search";
import { OwnSounds } from "./sound-library";
import { Hint, Scroller } from "./sound-ui";
import { soundBar_Query } from "./__generated__/soundBar_Query.graphql";

type Item = soundBar_Query["response"]["soundLibrary"][number];

const AMBIENCE_GROUPS = [
  { id: "place", label: "Lieux" },
  { id: "people", label: "Voix et foule" },
  { id: "stress", label: "Stress" },
] as const;

const EFFECT_GROUPS = [
  { id: "scene", label: "Dans la scène" },
  { id: "danger", label: "Danger" },
  { id: "people", label: "Voix et foule" },
] as const;

type PadSound = {
  id: string;
  label: string;
  group: string;
  words?: string;
  hint?: string;
};

/** La météo de la carte s'entend comme une ambiance de plus. */
export const WEATHER_PAD: PadSound = {
  id: "weather",
  label: "Météo",
  group: "place",
  words: "pluie vent orage neige temps carte",
  hint: "Pluie, vent, orage : ce que montre la carte",
};

/**
 * Un son de plus « En cours » repousse la liste : elle défile d'autant, et le
 * bouton suivant reste sous le pointeur.
 */
const useSteadyScroll = (ref: React.RefObject<HTMLElement>) => {
  const topRef = React.useRef<number | null>(null);
  React.useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const { top } = element.getBoundingClientRect();
    if (topRef.current !== null) element.scrollTop += top - topRef.current;
    topRef.current = top;
  });
};

/**
 * Tous les sons d'une sorte, d'un seul tenant : rien n'est caché derrière un
 * onglet, et quelques lettres suffisent à en retrouver un.
 */
export const SoundPads = (props: {
  usage: "ambience" | "effect";
  mapId: string;
  /** Les sons du MJ, de cette sorte. */
  items: ReadonlyArray<Item>;
  /** Ce qui joue ; un effet, lui, ne dure pas. */
  isOn?: (sound: string) => boolean;
  onPress: (sound: string) => void;
  /** Avant les sons, tant qu'on ne cherche rien. */
  children?: React.ReactNode;
}): React.ReactElement => {
  const { usage, items, isOn, onPress } = props;
  const [search, setSearch] = React.useState("");
  const listRef = React.useRef<HTMLDivElement>(null);
  useSteadyScroll(listRef);
  /** Celle d'avant la recherche : le champ ne descend pas pendant la frappe. */
  const [height, setHeight] = React.useState(0);
  const groups = usage === "ambience" ? AMBIENCE_GROUPS : EFFECT_GROUPS;
  const sounds: ReadonlyArray<PadSound> =
    usage === "ambience"
      ? [WEATHER_PAD, ...BUILTIN_AMBIENCES]
      : BUILTIN_EFFECTS;

  const renderPads = (pads: ReadonlyArray<PadSound>, isFound = false) => (
    <Pads data-found={isFound}>
      {pads.map(({ id, label, hint }) => (
        <Pad
          key={id}
          type="button"
          title={hint ?? label}
          aria-pressed={isOn?.(id)}
          onClick={() => onPress(id)}
        >
          <span>{label}</span>
        </Pad>
      ))}
    </Pads>
  );

  const isSearching = search.trim() !== "";
  const own = items.map(
    ({ id, title }): PadSound => ({
      id,
      label: title,
      group: "own",
    })
  );
  const found = isSearching
    ? [...sounds, ...own].filter(({ label, group, words }) =>
        matchesSearch(
          [
            label,
            words,
            groups.find(({ id }) => id === group)?.label ?? "Mes sons",
          ].join(" "),
          search
        )
      )
    : [];

  return (
    <>
      <SearchField
        onKeyDown={(ev) => {
          if (ev.key !== "Escape" || search === "") return;
          // vide la recherche ; une seconde fois ferme le volet
          ev.stopPropagation();
          setSearch("");
        }}
      >
        <Icon.Search boxSize="15px" />
        <Input
          type="search"
          value={search}
          placeholder={
            usage === "ambience"
              ? "Chercher une ambiance"
              : "Chercher un bruitage"
          }
          aria-label={
            usage === "ambience"
              ? "Chercher une ambiance"
              : "Chercher un bruitage"
          }
          onChange={(ev) => {
            if (!isSearching) setHeight(listRef.current?.offsetHeight ?? 0);
            setSearch(ev.target.value);
          }}
          onKeyDown={(ev) => {
            if (ev.key === "Enter" && found.length > 0) onPress(found[0].id);
          }}
        />
      </SearchField>
      <Scroller
        ref={listRef}
        style={isSearching ? { flexBasis: height } : undefined}
      >
        {isSearching ? (
          found.length > 0 ? (
            <section aria-label="Sons trouvés">
              {renderPads(found, true)}
            </section>
          ) : (
            <Hint role="status">
              Aucun son ne correspond à « {search.trim()} ».
            </Hint>
          )
        ) : (
          <>
            {props.children}
            {groups.map(({ id: group, label: title }) => (
              <section key={group} aria-label={title}>
                <GroupTitle>{title}</GroupTitle>
                {renderPads(sounds.filter((it) => it.group === group))}
              </section>
            ))}
            <div>
              <OwnSounds
                usage={usage}
                mapId={props.mapId}
                items={items}
                isOn={isOn}
                onPress={onPress}
              />
            </div>
          </>
        )}
      </Scroller>
    </>
  );
};

const GroupTitle = styled.h3`
  margin: 0 0 6px;
  color: ${ds.colors.textSecondary};
  font-size: 13px;
  font-weight: 600;
`;

const SearchField = styled.div`
  position: relative;
  flex-shrink: 0;

  > svg {
    position: absolute;
    top: 50%;
    left: 11px;
    color: ${ds.colors.textSecondary};
    transform: translateY(-50%);
    pointer-events: none;
  }

  > input {
    padding-left: 34px;
  }
`;

const Pads = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(118px, 1fr));
  gap: 6px;

  /* celui que lance la touche Entrée */
  :focus-within ~ * &[data-found="true"] > :first-of-type {
    outline: 2px solid ${ds.colors.accentBorder};
  }
`;

const Pad = styled.button`
  ${controlBase}
  justify-content: center;
  min-width: 0;
  height: 38px;
  padding: 0 4px;
  background: ${ds.colors.hover};
  color: ${ds.colors.textPrimary};

  > span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &:hover {
    background: ${ds.colors.selected};
  }

  &:active {
    background: ${ds.colors.surfaceActive};
  }

  &[aria-pressed="true"] {
    box-shadow: inset 0 0 0 1px ${ds.colors.accentBorder};
    background: ${ds.colors.accentMuted};
    color: ${ds.colors.accent};
  }
`;
