import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import { controlBase } from "../../ui";
import * as Icon from "../../feather-icons";
import { Input } from "../../input";
import {
  AmbienceGroup,
  BUILTIN_AMBIENCES,
  BUILTIN_EFFECTS,
  EffectGroup,
} from "../../sound/builtin-sounds";
import { matchesSearch } from "../library/matches-search";
import { canStop, EffectProgress, EffectRuns } from "./effect-progress";
import { FoldSection } from "./fold-section";
import { OwnSounds } from "./sound-library";
import { Hint, Scroller } from "./sound-ui";
import { soundBar_Query } from "./__generated__/soundBar_Query.graphql";

type Item = soundBar_Query["response"]["soundLibrary"][number];

/** « Où est-on, qui est là, que ressent-on ? » : ce qui dure. */
const AMBIENCE_GROUPS: ReadonlyArray<{ id: AmbienceGroup; label: string }> = [
  { id: "nature", label: "Nature et météo" },
  { id: "place", label: "Lieux" },
  { id: "people", label: "Voix" },
  { id: "tension", label: "Tension" },
];

/** « Que se passe-t-il ? » : ce qui se joue une fois, le combat d'abord. */
const EFFECT_GROUPS: ReadonlyArray<{ id: EffectGroup; label: string }> = [
  { id: "combat", label: "Combat" },
  { id: "creature", label: "Créatures" },
  { id: "explore", label: "Exploration" },
  { id: "drama", label: "Coups de théâtre" },
  { id: "people", label: "Voix" },
];

type PadSound = {
  id: string;
  label: string;
  group: string;
  words?: string;
};

/**
 * Tous les sons d'une sorte, par parties que l'on replie ; quelques lettres
 * suffisent à en retrouver un, repliés ou non.
 */
export const SoundPads = (props: {
  usage: "ambience" | "effect";
  mapId: string;
  /** Les sons du MJ, de cette sorte. */
  items: ReadonlyArray<Item>;
  /** Les ambiances qui tournent. */
  isOn?: (sound: string) => boolean;
  /** Les bruitages qui n'ont pas fini. */
  runs?: EffectRuns;
  onPress: (sound: string) => void;
  /** Couper un bruitage avant sa fin. */
  onStop?: (sound: string) => void;
  /** Avant les sons, tant qu'on ne cherche rien. */
  children?: React.ReactNode;
}): React.ReactElement => {
  const { usage, items, isOn, runs, onPress } = props;
  const [search, setSearch] = React.useState("");
  const groups = usage === "ambience" ? AMBIENCE_GROUPS : EFFECT_GROUPS;
  const sounds: ReadonlyArray<PadSound> =
    usage === "ambience" ? BUILTIN_AMBIENCES : BUILTIN_EFFECTS;

  const renderPads = (pads: ReadonlyArray<PadSound>, isFound = false) => (
    <Pads data-found={isFound}>
      {pads.map(({ id, label }) => {
        const run = runs?.get(id);
        return (
          <Slot key={id}>
            <Pad
              type="button"
              title={label}
              aria-pressed={isOn?.(id)}
              onClick={() => onPress(id)}
            >
              {run ? <EffectProgress key={run.number} run={run} /> : null}
              <span>{label}</span>
            </Pad>
            {run && canStop(run) ? (
              <StopButton
                type="button"
                title={`Arrêter : ${label}`}
                aria-label={`Arrêter : ${label}`}
                onClick={() => props.onStop?.(id)}
              >
                <Icon.X boxSize="14px" />
              </StopButton>
            ) : null}
          </Slot>
        );
      })}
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
          onChange={(ev) => setSearch(ev.target.value)}
          onKeyDown={(ev) => {
            if (ev.key === "Enter" && found.length > 0) onPress(found[0].id);
          }}
        />
      </SearchField>
      <Scroller>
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
            <Hint>
              {usage === "ambience"
                ? "Une ambiance tourne en fond jusqu'à ce que vous l'arrêtiez ; plusieurs se superposent."
                : "Un bruitage se joue une fois ; son bouton se remplit jusqu'à la fin du son."}
            </Hint>
            <div>
              {props.children}
              {groups.map(({ id: group, label: title }) => {
                const pads = sounds.filter((it) => it.group === group);
                return (
                  <FoldSection
                    key={group}
                    id={`${usage}-${group}`}
                    title={title}
                    // un bruitage se lance dans l'instant : rien à déplier
                    isOpenAtFirst={usage === "effect"}
                    content={pads.map(({ label }) => label)}
                    playing={pads
                      .filter(({ id }) => isOn?.(id) || runs?.has(id))
                      .map(({ label }) => label)}
                  >
                    {renderPads(pads)}
                  </FoldSection>
                );
              })}
              <OwnSounds
                usage={usage}
                mapId={props.mapId}
                items={items}
                isOn={isOn}
                runs={runs}
                onPress={onPress}
                onStop={props.onStop}
              />
            </div>
          </>
        )}
      </Scroller>
    </>
  );
};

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

const STOP_WIDTH = 28;

const Slot = styled.div`
  position: relative;
  min-width: 0;
  border-radius: ${ds.radii.md};
`;

/** Par-dessus le bouton : relancer le son reste possible à côté. */
const StopButton = styled.button`
  ${controlBase}
  position: absolute;
  top: 0;
  right: 0;
  justify-content: center;
  width: ${STOP_WIDTH}px;
  height: 100%;
  padding: 0;
  color: ${ds.colors.textPrimary};
`;

const Pad = styled.button`
  ${controlBase}
  position: relative;
  justify-content: center;
  width: 100%;
  min-width: 0;
  height: 38px;
  overflow: hidden;
  padding: 0 4px;
  background: ${ds.colors.hover};
  color: ${ds.colors.textPrimary};

  > span {
    /* au-dessus de la progression */
    position: relative;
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

  /* le nom reste centré, et laisse la croix à découvert */
  &:not(:last-child) > span {
    max-width: calc(100% - ${2 * STOP_WIDTH - 8}px);
  }

  &[aria-pressed="true"] {
    box-shadow: inset 0 0 0 1px ${ds.colors.accentBorder};
    background: ${ds.colors.accentMuted};
    color: ${ds.colors.accent};
  }
`;
