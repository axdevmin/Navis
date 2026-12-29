import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import { controlBase, floatingSurface } from "../../ui";
import * as Icon from "../../feather-icons";
import { useLiveQuery } from "../../hooks/use-live-query";
import { useOnClickOutside } from "../../hooks/use-on-click-outside";
import { usePersistedState } from "../../hooks/use-persisted-state";
import { BUILTIN_AMBIENCES, BUILTIN_EFFECTS } from "../../sound/synth";
import { describeNowPlaying, useNowPlaying } from "../../sound/now-playing";
import { VolumeSlider } from "../../sound/volume-slider";
import { ToggleRow } from "../../token-inspector";
import { isMoodPlaying } from "../../../server/sound-moods";
import { SoundMoods } from "./sound-moods";
import { SoundNow } from "./sound-now";
import { Hint, Segment, Segments } from "./sound-ui";
import { useSoundChange } from "./use-sound-change";
import { soundBar_Query } from "./__generated__/soundBar_Query.graphql";

const Query = graphql`
  query soundBar_Query @live {
    soundMoods {
      id
      name
      musicId
      ambiences
    }
    soundLibrary {
      id
      usage
      title
      isFavorite
      mapIds
      tracks {
        videoId
      }
    }
    soundState {
      output
      ambiences
      isWeatherOn
      isDucking
      music {
        itemId
        videoId
        title
        trackTitle
        duration
        status
        progress
        error
        isPlaying
        position
      }
      mixer {
        name
        volume
        isMuted
      }
    }
  }
`;

const PLACES: Record<string, string> = {
  dm: "chez vous",
  board: "au plateau",
  players: "chez les joueurs",
};

const CHANNEL_LABELS: Record<string, string> = {
  music: "Musique",
  weather: "Météo",
  ambience: "Ambiances",
  effects: "Bruits",
};

const TABS = [
  { id: "place", label: "Lieux" },
  { id: "stress", label: "Stress" },
  { id: "effect", label: "Bruits" },
  { id: "music", label: "Musiques" },
] as const;
type Tab = typeof TABS[number]["id"];

/**
 * Le son de la table, toujours sous la main en bas de la carte. Un clic sur
 * ce qui joue ouvre de quoi en changer.
 */
export const SoundBar = (props: {
  mapId: string;
  isOpen: boolean;
  setIsOpen: (isOpen: boolean) => void;
  /** Ajouter, ranger, choisir l'enceinte : dans le panneau de droite. */
  manage: () => void;
}): React.ReactElement | null => {
  const { data } = useLiveQuery<soundBar_Query>(Query);
  const change = useSoundChange();
  const playing = useNowPlaying("dm");
  const { isOpen, setIsOpen } = props;
  const toggleRef = React.useRef<HTMLButtonElement>(null);

  if (!data) return <Bar aria-busy="true" />;
  const { soundState: state } = data;
  // d'autres requêtes lisent les mêmes données : elles peuvent annoncer un son
  // un instant avant que tous ses champs n'arrivent ici
  const ambiences = state.ambiences ?? [];
  const mixer = state.mixer ?? [];
  const music = state.music ?? null;
  const library = (data.soundLibrary ?? []).map((item) => ({
    ...item,
    tracks: item.tracks ?? [],
    mapIds: item.mapIds ?? [],
  }));
  const getName = (sound: string) =>
    BUILTIN_AMBIENCES.find(({ id }) => id === sound)?.label ??
    library.find(({ id }) => id === sound)?.title ??
    null;
  const heard = { musicId: music?.itemId ?? null, ambiences };
  const mood = (data.soundMoods ?? []).find((it) => isMoodPlaying(it, heard));
  const isSilent = !music && ambiences.length === 0 && !state.isWeatherOn;

  const running = [
    ...(state.isWeatherOn
      ? [
          {
            id: "weather",
            label: "Météo",
            stop: () => change({ isWeatherOn: false }),
          },
        ]
      : []),
    ...ambiences.map((sound) => ({
      id: sound,
      label: getName(sound) ?? "Ambiance",
      stop: () => change({ ambience: { sound, isOn: false } }),
    })),
  ];
  const text = playing
    ? describeNowPlaying(playing)
    : state.isWeatherOn
    ? "Météo de la carte"
    : "";

  return (
    <div
      onKeyDown={(ev) => {
        if (ev.key !== "Escape" || !isOpen) return;
        ev.stopPropagation();
        setIsOpen(false);
        toggleRef.current?.focus();
      }}
    >
      {isOpen ? (
        <Sheet id="sound-sheet" aria-label="Changer le son">
          <SoundNow
            music={music}
            isPlaylist={
              (library.find(({ id }) => id === music?.itemId)?.tracks.length ??
                0) > 1
            }
            output={state.output}
            running={running}
            change={change}
          />
          <Scroller>
            <SoundMoods
              moods={data.soundMoods ?? []}
              heard={heard}
              getName={getName}
              change={change}
            />
            <Sounds
              mapId={props.mapId}
              library={library}
              ambiences={ambiences}
              music={music}
              isWeatherOn={state.isWeatherOn}
              change={change}
              manage={props.manage}
            />
          </Scroller>
        </Sheet>
      ) : null}
      <Bar aria-label="Son de la table" role="region">
        {music ? (
          <PlayButton
            type="button"
            title={music.isPlaying ? "Pause" : "Reprendre"}
            aria-label={
              music.isPlaying ? "Mettre la musique en pause" : "Reprendre"
            }
            onClick={() => change({ isPlaying: !music.isPlaying })}
          >
            {music.isPlaying ? (
              <Icon.Pause boxSize="16px" />
            ) : (
              <Icon.Play boxSize="16px" />
            )}
          </PlayButton>
        ) : null}
        <Toggle
          ref={toggleRef}
          type="button"
          aria-expanded={isOpen}
          aria-controls="sound-sheet"
          title={text ? `${text} (${PLACES[state.output]})` : "Choisir un son"}
          onClick={() => setIsOpen(!isOpen)}
        >
          {music ? null : <Icon.Music boxSize="16px" />}
          {mood || !text ? <strong>{mood?.name ?? "Son"}</strong> : null}
          <span>{text || "Rien ne joue"}</span>
          {text ? (
            <small data-error={music?.status === "error"}>
              {music?.status === "loading" && music.isPlaying
                ? "préparation…"
                : music?.status === "error"
                ? "piste indisponible"
                : PLACES[state.output]}
            </small>
          ) : null}
          {isOpen ? (
            <Icon.ChevronDown boxSize="14px" />
          ) : (
            <Icon.ChevronUp boxSize="14px" />
          )}
        </Toggle>
        {mixer.length > 0 ? (
          <Volumes mixer={mixer} isDucking={state.isDucking} change={change} />
        ) : null}
        <SilenceButton
          type="button"
          disabled={isSilent}
          title="Arrêter la musique, les ambiances et la météo"
          onClick={() => change({ silence: true })}
        >
          Silence
        </SilenceButton>
      </Bar>
    </div>
  );
};

type State = soundBar_Query["response"]["soundState"];

/** Le volume général et, d'un clic à côté, celui de chaque sorte de son. */
const Volumes = (props: {
  mixer: State["mixer"];
  isDucking: boolean;
  change: ReturnType<typeof useSoundChange>;
}) => {
  const { change } = props;
  const [isOpen, setIsOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const buttonRef = React.useRef<HTMLButtonElement>(null);
  useOnClickOutside(containerRef, () => setIsOpen(false));

  const renderChannel = (name: string, label: string, isCompact = false) => {
    const channel = props.mixer.find((it) => it.name === name);
    if (!channel) return null;
    return (
      <VolumeSlider
        key={name}
        label={label}
        volume={channel.volume}
        isMuted={channel.isMuted}
        isCompact={isCompact}
        onVolume={(volume) =>
          change({ channel: { name: channel.name, volume } })
        }
        onMuted={(isMuted) =>
          change({ channel: { name: channel.name, isMuted } })
        }
      />
    );
  };

  return (
    <VolumesContainer
      ref={containerRef}
      onKeyDown={(ev) => {
        if (ev.key !== "Escape" || !isOpen) return;
        // referme les volumes, pas le volet des sons
        ev.stopPropagation();
        setIsOpen(false);
        buttonRef.current?.focus();
      }}
    >
      <Master>{renderChannel("master", "Volume général", true)}</Master>
      <MoreVolumes
        ref={buttonRef}
        type="button"
        aria-expanded={isOpen}
        aria-controls="sound-volumes"
        aria-label="Volumes par type de son"
        title="Musique, météo, ambiances, bruits"
        onClick={() => setIsOpen(!isOpen)}
      >
        {isOpen ? (
          <Icon.ChevronDown boxSize="14px" />
        ) : (
          <Icon.ChevronUp boxSize="14px" />
        )}
      </MoreVolumes>
      {isOpen ? (
        <VolumesPopup
          id="sound-volumes"
          role="group"
          aria-label="Volumes par type de son"
        >
          <NarrowOnly>{renderChannel("master", "Général")}</NarrowOnly>
          {Object.entries(CHANNEL_LABELS).map(([name, label]) =>
            renderChannel(name, label)
          )}
          <ToggleRow
            label="Baisser la musique pendant un bruit"
            checked={props.isDucking}
            onChange={(isDucking) => change({ isDucking })}
          />
        </VolumesPopup>
      ) : null}
    </VolumesContainer>
  );
};

const Sounds = (props: {
  mapId: string;
  library: ReadonlyArray<soundBar_Query["response"]["soundLibrary"][number]>;
  ambiences: ReadonlyArray<string>;
  music: State["music"];
  isWeatherOn: boolean;
  change: ReturnType<typeof useSoundChange>;
  manage: () => void;
}) => {
  const { mapId, library, ambiences, music, change } = props;
  const [tab, setTab] = usePersistedState<Tab>("dmSoundSheetTab", {
    encode: String,
    decode: (value) => TABS.find(({ id }) => id === value)?.id ?? "place",
  });
  const favoritesFirst = <T extends { isFavorite: boolean }>(
    items: ReadonlyArray<T>
  ) => [...items].sort((a, b) => Number(b.isFavorite) - Number(a.isFavorite));

  const renderAmbience = (sound: string, label: string) => {
    const isOn = ambiences.includes(sound);
    return (
      <Pad
        key={sound}
        type="button"
        aria-pressed={isOn}
        title={label}
        onClick={() => change({ ambience: { sound, isOn: !isOn } })}
      >
        <span>{label}</span>
      </Pad>
    );
  };

  return (
    <section aria-label="Sons">
      <TabsLine>
        <Segments role="tablist" aria-label="Sons">
          {TABS.map(({ id, label }) => (
            <Segment
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
            >
              {label}
            </Segment>
          ))}
        </Segments>
        <ManageButton type="button" onClick={props.manage}>
          <Icon.Settings boxSize="14px" />
          Gérer mes sons
        </ManageButton>
      </TabsLine>
      <div role="tabpanel">
        {tab === "music" ? (
          <Musics
            mapId={mapId}
            items={favoritesFirst(
              library.filter(({ usage }) => usage === "music")
            )}
            music={music}
            change={change}
          />
        ) : (
          <Pads>
            {tab === "place" ? (
              <Pad
                type="button"
                aria-pressed={props.isWeatherOn}
                title="Pluie, vent, orage : ce que montre la carte"
                onClick={() => change({ isWeatherOn: !props.isWeatherOn })}
              >
                <span>Météo</span>
              </Pad>
            ) : null}
            {tab === "effect"
              ? [
                  ...BUILTIN_EFFECTS.map(({ id, label }) => ({ id, label })),
                  ...favoritesFirst(
                    library.filter(({ usage }) => usage === "effect")
                  ).map(({ id, title }) => ({ id, label: title })),
                ].map(({ id, label }) => (
                  <Pad
                    key={id}
                    type="button"
                    title={label}
                    onClick={() => change({ effect: id })}
                  >
                    <span>{label}</span>
                  </Pad>
                ))
              : BUILTIN_AMBIENCES.filter(({ group }) => group === tab).map(
                  ({ id, label }) => renderAmbience(id, label)
                )}
            {tab === "place"
              ? favoritesFirst(
                  library.filter(({ usage }) => usage === "ambience")
                ).map(({ id, title }) => renderAmbience(id, title))
              : null}
          </Pads>
        )}
      </div>
    </section>
  );
};

const Musics = (props: {
  mapId: string;
  items: ReadonlyArray<soundBar_Query["response"]["soundLibrary"][number]>;
  music: State["music"];
  change: ReturnType<typeof useSoundChange>;
}) => {
  const { mapId, music, change } = props;
  if (props.items.length === 0) {
    return (
      <Hint>
        Aucune musique pour l'instant. « Gérer mes sons » permet d'en ajouter
        depuis YouTube ou cet ordinateur.
      </Hint>
    );
  }
  // celles de la carte ouverte d'abord, puis les favoris
  const items = [...props.items].sort(
    (a, b) =>
      Number(b.mapIds.includes(mapId)) - Number(a.mapIds.includes(mapId))
  );
  return (
    <Pads isWide>
      {items.map((item) => {
        const isCurrent = music?.itemId === item.id;
        const isPlaying = isCurrent && music?.isPlaying === true;
        return (
          <Pad
            key={item.id}
            type="button"
            aria-pressed={isCurrent}
            title={item.title}
            onClick={() =>
              change(isCurrent ? { isPlaying: !isPlaying } : { play: item.id })
            }
          >
            {isPlaying ? (
              <Icon.Pause boxSize="14px" />
            ) : (
              <Icon.Play boxSize="14px" />
            )}
            <span>{item.title}</span>
            {item.mapIds.includes(mapId) ? <small>cette carte</small> : null}
          </Pad>
        );
      })}
    </Pads>
  );
};

const Bar = styled.div`
  position: absolute;
  left: 0;
  right: var(--dock-width, 0px);
  bottom: 0;
  /* au-dessus du volet : les volumes s'ouvrent devant lui */
  z-index: ${ds.zIndex.aside + 2};
  display: flex;
  align-items: center;
  gap: 6px;
  height: var(--sound-bar-height);
  padding: 0 8px;
  border-top: 1px solid ${ds.colors.border};
  background: ${ds.colors.surface};
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 13px;
`;

const PlayButton = styled.button`
  ${controlBase}
  flex-shrink: 0;
  justify-content: center;
  width: 36px;
  padding: 0;
  color: ${ds.colors.accent};
`;

const Toggle = styled.button`
  ${controlBase}
  flex: 1;
  gap: 8px;
  min-width: 0;
  height: 36px;

  > svg,
  > small,
  > strong {
    flex-shrink: 0;
  }

  > strong {
    color: ${ds.colors.textPrimary};
    font-weight: 600;
  }

  > span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  > small {
    color: ${ds.colors.textMuted};
    font-size: 12px;
  }

  > small[data-error="true"] {
    color: ${ds.colors.danger};
  }

  @media (max-width: 720px) {
    > small:not([data-error="true"]) {
      display: none;
    }
  }
`;

const VolumesContainer = styled.div`
  position: relative;
  display: flex;
  flex-shrink: 0;
  align-items: center;
`;

const Master = styled.div`
  width: 170px;

  @media (max-width: 720px) {
    width: 32px;
  }
`;

const MoreVolumes = styled.button`
  ${controlBase}
  flex-shrink: 0;
  justify-content: center;
  width: 32px;
  padding: 0;
`;

const VolumesPopup = styled.div`
  ${floatingSurface}
  position: absolute;
  right: 0;
  bottom: calc(100% + 14px);
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 340px;
  max-width: calc(100vw - 80px);
  padding: 12px;
`;

/** Sur un petit écran, la barre n'a pas la place du curseur général. */
const NarrowOnly = styled.div`
  display: none;

  @media (max-width: 720px) {
    display: block;
  }
`;

const SilenceButton = styled.button`
  ${controlBase}
  flex-shrink: 0;
  height: 34px;
  background: ${ds.colors.hover};
`;

const Sheet = styled.section`
  ${floatingSurface}
  position: absolute;
  left: 12px;
  bottom: calc(var(--sound-bar-height) + 8px);
  z-index: ${ds.zIndex.aside + 1};
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: min(680px, calc(100% - 24px - var(--dock-width, 0px)));
  /* l'ordre du tour reste visible et cliquable au-dessus */
  max-height: calc(100% - var(--sound-bar-height) - 88px);
  padding: 14px;
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 13px;
`;

/** Ce qui joue reste en vue pendant qu'on parcourt les sons. */
const Scroller = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-height: 0;
  margin: 0 -14px -14px;
  padding: 0 14px 14px;
  overflow-y: auto;

  > * {
    flex-shrink: 0;
  }
`;

const TabsLine = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 8px;
`;

const ManageButton = styled.button`
  ${controlBase}
  gap: 6px;
`;

const Pads = styled.div<{ isWide?: boolean }>`
  display: grid;
  grid-template-columns: repeat(
    auto-fill,
    minmax(${(p) => (p.isWide ? "200px" : "112px")}, 1fr)
  );
  gap: 6px;
`;

const Pad = styled.button`
  ${controlBase}
  justify-content: center;
  gap: 8px;
  min-width: 0;
  height: 38px;
  padding: 0 8px;
  background: ${ds.colors.hover};
  color: ${ds.colors.textPrimary};

  > span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  > svg,
  > small {
    flex-shrink: 0;
    color: ${ds.colors.textSecondary};
    font-size: 12px;
  }

  > svg:first-of-type + span {
    flex: 1;
    text-align: left;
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
