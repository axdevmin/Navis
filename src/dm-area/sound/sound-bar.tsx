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
import { OutputDevice } from "../../sound/output-device";
import { VolumeSlider } from "../../sound/volume-slider";
import { ToggleRow } from "../../token-inspector";
import { isMoodPlaying } from "../../../server/sound-moods";
import { SoundMoods } from "./sound-moods";
import { MusicLibrary, MutedVideo, OwnSounds } from "./sound-library";
import { HeardVideo, MusicNow, RunningAmbiences } from "./sound-now";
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
      kind
      usage
      title
      isFavorite
      isCombat
      mapIds
      tracks {
        videoId
        title
        duration
      }
    }
    soundState {
      output
      isTitleShown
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

const OUTPUTS = [
  {
    id: "dm",
    label: "Ce PC",
    hint: "Le son sort de cet ordinateur.",
  },
  {
    id: "board",
    label: "Plateau",
    hint: "Seul l'écran du plateau joue. Il faut y cliquer une fois.",
  },
  {
    id: "players",
    label: "Tous les écrans",
    hint: "Le plateau et chaque joueur connecté jouent ; chacun règle son volume.",
  },
] as const;

const CHANNEL_LABELS: Record<string, string> = {
  music: "Musique",
  weather: "Météo",
  ambience: "Ambiances",
  effects: "Effets",
};

const EFFECT_GROUPS = [
  { id: "scene", label: "Dans la scène" },
  { id: "danger", label: "Danger" },
  { id: "people", label: "Gens" },
] as const;

const SECTIONS = [
  { id: "ambience", label: "Ambiances", icon: Icon.Wind },
  { id: "music", label: "Musique", icon: Icon.Music },
  { id: "effect", label: "Effets", icon: Icon.Burst },
] as const;
export type SoundSection = typeof SECTIONS[number]["id"];

/**
 * Le son de la table, toujours sous la main en bas de l'écran : tout ce qui
 * le concerne s'ouvre d'ici, rien n'est rangé ailleurs.
 */
export const SoundBar = (props: {
  mapId: string;
  /** La partie ouverte au-dessus de la barre ; `null` : aucune. */
  section: SoundSection | null;
  setSection: (section: SoundSection | null) => void;
}): React.ReactElement | null => {
  const { data } = useLiveQuery<soundBar_Query>(Query);
  const change = useSoundChange();
  const playing = useNowPlaying("dm");
  const { mapId, section, setSection } = props;
  const sectionsRef = React.useRef<HTMLDivElement>(null);

  const [room, setRoom] = React.useState<"full" | "snug" | "less" | "least">(
    "full"
  );
  const observerRef = React.useRef<ResizeObserver | null>(null);
  // elle se resserre selon sa place à elle : panneau de droite ouvert ou non
  const measure = React.useCallback((bar: HTMLElement | null) => {
    observerRef.current?.disconnect();
    if (!bar) return;
    observerRef.current = new ResizeObserver(() => {
      const width = bar.clientWidth;
      setRoom(
        width < 660
          ? "least"
          : width < 820
          ? "less"
          : width < 1040
          ? "snug"
          : "full"
      );
    });
    observerRef.current.observe(bar);
  }, []);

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
  const ofUsage = (usage: string) =>
    library.filter((item) => item.usage === usage);
  const getName = (sound: string) =>
    BUILTIN_AMBIENCES.find(({ id }) => id === sound)?.label ??
    library.find(({ id }) => id === sound)?.title ??
    null;
  const heard = { musicId: music?.itemId ?? null, ambiences };
  const mood = (data.soundMoods ?? []).find((it) => isMoodPlaying(it, heard));
  const isPlaylist =
    (library.find(({ id }) => id === music?.itemId)?.tracks.length ?? 0) > 1;
  const isVideoHeard =
    music?.videoId != null && music.status === "error" && state.output === "dm";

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
  const isMuted = mixer.some(
    ({ name, isMuted }) => name === "master" && isMuted
  );
  const problem =
    isMuted && text !== ""
      ? "son coupé"
      : music?.status === "loading" && music.isPlaying
      ? "préparation…"
      : music?.status === "error"
      ? "indisponible"
      : null;

  return (
    <div
      onKeyDown={(ev) => {
        if (ev.key !== "Escape" || !section) return;
        ev.stopPropagation();
        setSection(null);
        sectionsRef.current
          ?.querySelector<HTMLElement>("[aria-expanded=true]")
          ?.focus();
      }}
    >
      {section ? (
        <Sheet
          id="sound-sheet"
          aria-label={SECTIONS.find(({ id }) => id === section)!.label}
        >
          {section === "ambience" ? (
            <>
              <Head>
                {isVideoHeard ? <HeardVideo /> : null}
                <RunningAmbiences running={running} />
              </Head>
              <Scroller key="ambience">
                <SoundMoods
                  moods={data.soundMoods ?? []}
                  heard={heard}
                  getName={getName}
                  change={change}
                />
                <Ambiences
                  mapId={mapId}
                  items={ofUsage("ambience")}
                  ambiences={ambiences}
                  isWeatherOn={state.isWeatherOn}
                  change={change}
                />
              </Scroller>
            </>
          ) : section === "music" ? (
            <>
              <Head>
                {isVideoHeard ? <HeardVideo /> : null}
                {music ? (
                  <MusicNow
                    music={music}
                    isPlaylist={isPlaylist}
                    output={state.output}
                    change={change}
                  />
                ) : null}
              </Head>
              <Scroller key="music">
                <div>
                  <MusicLibrary
                    mapId={mapId}
                    items={ofUsage("music")}
                    music={music}
                    change={change}
                  />
                  {music?.videoId && !isVideoHeard ? (
                    <MutedVideo status={music.status} output={state.output} />
                  ) : null}
                </div>
              </Scroller>
            </>
          ) : (
            <>
              <Head>{isVideoHeard ? <HeardVideo /> : null}</Head>
              <Scroller key="effect">
                {EFFECT_GROUPS.map(({ id: group, label: title }) => (
                  <section key={group} aria-label={title}>
                    <GroupTitle>{title}</GroupTitle>
                    <Pads>
                      {BUILTIN_EFFECTS.filter((it) => it.group === group).map(
                        ({ id, label }) => (
                          <Pad
                            key={id}
                            type="button"
                            title={label}
                            onClick={() => change({ effect: id })}
                          >
                            <span>{label}</span>
                          </Pad>
                        )
                      )}
                    </Pads>
                  </section>
                ))}
                <div>
                  <OwnSounds
                    usage="effect"
                    mapId={mapId}
                    items={ofUsage("effect")}
                    onPress={(id) => change({ effect: id })}
                  />
                </div>
              </Scroller>
            </>
          )}
        </Sheet>
      ) : null}
      <Bar
        ref={measure}
        data-room={room}
        aria-label="Son de la table"
        role="region"
      >
        <Sections ref={sectionsRef}>
          {SECTIONS.map(({ id, label, icon: SectionIcon }) => (
            <SectionButton
              key={id}
              type="button"
              aria-expanded={section === id}
              aria-controls="sound-sheet"
              title={label}
              onClick={() => setSection(section === id ? null : id)}
            >
              <SectionIcon boxSize="16px" />
              <span>{label}</span>
            </SectionButton>
          ))}
        </Sections>
        <Now>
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
          {isPlaylist ? (
            <SquareButton
              type="button"
              title="Titre suivant"
              aria-label="Passer au titre suivant"
              onClick={() => change({ skip: 1 })}
            >
              <Icon.SkipForward boxSize="16px" />
            </SquareButton>
          ) : null}
          <NowText title={text} data-testid="sound-now">
            {mood ? <strong>{mood.name}</strong> : null}
            <span>{text || "Rien ne joue"}</span>
            {problem ? (
              <small data-error={isMuted || music?.status === "error"}>
                {problem}
              </small>
            ) : null}
          </NowText>
        </Now>
        <Output state={state} change={change} />
        {mixer.length > 0 ? (
          <Volumes mixer={mixer} isDucking={state.isDucking} change={change} />
        ) : null}
      </Bar>
    </div>
  );
};

type State = soundBar_Query["response"]["soundState"];
type Item = soundBar_Query["response"]["soundLibrary"][number];
type Change = ReturnType<typeof useSoundChange>;

/** Un bouton de la barre et ce qui s'ouvre au-dessus de lui. */
const BarMenu = (props: {
  id: string;
  /** Ce que dit un lecteur d'écran, et le titre de ce qui s'ouvre. */
  label: string;
  title: string;
  /** Où poser le bouton, quand il fait partie d'un autre réglage. */
  wrap?: (button: React.ReactElement) => React.ReactNode;
  button?: React.ReactNode;
  children: React.ReactNode;
}) => {
  const [isOpen, setIsOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const buttonRef = React.useRef<HTMLButtonElement>(null);
  useOnClickOutside(containerRef, () => setIsOpen(false));
  const button = (
    <MenuButton
      ref={buttonRef}
      type="button"
      aria-expanded={isOpen}
      aria-controls={props.id}
      aria-label={props.label}
      title={props.title}
      onClick={() => setIsOpen(!isOpen)}
    >
      {props.button}
      {isOpen ? (
        <Icon.ChevronDown boxSize="14px" />
      ) : (
        <Icon.ChevronUp boxSize="14px" />
      )}
    </MenuButton>
  );
  return (
    <MenuContainer
      ref={containerRef}
      onKeyDown={(ev) => {
        if (ev.key !== "Escape" || !isOpen) return;
        // referme ce menu, pas la partie ouverte derrière
        ev.stopPropagation();
        setIsOpen(false);
        buttonRef.current?.focus();
      }}
    >
      {props.wrap ? props.wrap(button) : button}
      {isOpen ? (
        <MenuPopup id={props.id} role="group" aria-label={props.label}>
          {props.children}
        </MenuPopup>
      ) : null}
    </MenuContainer>
  );
};

/** Où sort le son : cet ordinateur, le plateau, ou partout. */
const Output = (props: { state: State; change: Change }) => {
  const { state, change } = props;
  const current = OUTPUTS.find(({ id }) => id === state.output) ?? OUTPUTS[0];
  return (
    <BarMenu
      id="sound-output"
      label={`Diffuser le son : ${current.label}`}
      title={`Le son sort ici : ${current.label}`}
      button={
        <>
          <Icon.Radio boxSize="16px" />
          <OutputName>{current.label}</OutputName>
        </>
      }
    >
      <MenuTitle>Diffuser le son</MenuTitle>
      <Segments role="radiogroup" aria-label="Diffuser le son">
        {OUTPUTS.map(({ id, label }) => (
          <Segment
            key={id}
            type="button"
            role="radio"
            aria-checked={current.id === id}
            onClick={() => change({ output: id })}
          >
            {label}
          </Segment>
        ))}
      </Segments>
      <Hint>{current.hint}</Hint>
      {current.id === "dm" ? (
        <OutputDevice />
      ) : (
        <ToggleRow
          label="Montrer les titres aux joueurs"
          checked={state.isTitleShown}
          onChange={(isTitleShown) => change({ isTitleShown })}
        />
      )}
    </BarMenu>
  );
};

/** Le volume général et, d'un clic à côté, celui de chaque sorte de son. */
const Volumes = (props: {
  mixer: State["mixer"];
  isDucking: boolean;
  change: Change;
}) => {
  const { change } = props;
  const renderChannel = (
    name: string,
    label: string,
    menu?: React.ReactElement
  ) => {
    const channel = props.mixer.find((it) => it.name === name);
    if (!channel) return null;
    return (
      <VolumeSlider
        key={name}
        label={label}
        volume={channel.volume}
        isMuted={channel.isMuted}
        isCompact={menu !== undefined}
        menu={menu}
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
    <BarMenu
      id="sound-volumes"
      label="Volumes par type de son"
      title="Musique, météo, ambiances, effets"
      wrap={(button) => (
        <Master>{renderChannel("master", "Volume général", button)}</Master>
      )}
    >
      <NarrowOnly>{renderChannel("master", "Général")}</NarrowOnly>
      {Object.entries(CHANNEL_LABELS).map(([name, label]) =>
        renderChannel(name, label)
      )}
      <ToggleRow
        label="Baisser la musique pendant un effet"
        checked={props.isDucking}
        onChange={(isDucking) => change({ isDucking })}
      />
    </BarMenu>
  );
};

const SHELVES = [
  { id: "place", label: "Lieux" },
  { id: "people", label: "Gens" },
  { id: "stress", label: "Stress" },
  { id: "own", label: "Mes sons" },
] as const;
type Shelf = typeof SHELVES[number]["id"];

/** Les sons qui durent, à superposer un par un. */
const Ambiences = (props: {
  mapId: string;
  items: ReadonlyArray<Item>;
  ambiences: ReadonlyArray<string>;
  isWeatherOn: boolean;
  change: Change;
}) => {
  const { ambiences, change } = props;
  const [shelf, setShelf] = usePersistedState<Shelf>("dmSoundShelf", {
    encode: String,
    decode: (value) => SHELVES.find(({ id }) => id === value)?.id ?? "place",
  });
  const toggle = (sound: string) =>
    change({ ambience: { sound, isOn: !ambiences.includes(sound) } });
  return (
    <section aria-label="Sons à superposer">
      <ShelfTabs role="tablist" aria-label="Sons à superposer">
        {SHELVES.map(({ id, label }) => (
          <Segment
            key={id}
            type="button"
            role="tab"
            aria-selected={shelf === id}
            onClick={() => setShelf(id)}
          >
            {label}
          </Segment>
        ))}
      </ShelfTabs>
      <div role="tabpanel">
        {shelf === "own" ? (
          <OwnSounds
            usage="ambience"
            mapId={props.mapId}
            items={props.items}
            isOn={(id) => ambiences.includes(id)}
            onPress={toggle}
          />
        ) : (
          <Pads>
            {shelf === "place" ? (
              <Pad
                type="button"
                aria-pressed={props.isWeatherOn}
                title="Pluie, vent, orage : ce que montre la carte"
                onClick={() => change({ isWeatherOn: !props.isWeatherOn })}
              >
                <span>Météo</span>
              </Pad>
            ) : null}
            {BUILTIN_AMBIENCES.filter(({ group }) => group === shelf).map(
              ({ id, label }) => (
                <Pad
                  key={id}
                  type="button"
                  aria-pressed={ambiences.includes(id)}
                  title={label}
                  onClick={() => toggle(id)}
                >
                  <span>{label}</span>
                </Pad>
              )
            )}
          </Pads>
        )}
      </div>
    </section>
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

const Sections = styled.div`
  display: flex;
  flex-shrink: 0;
  gap: 2px;
`;

const SectionButton = styled.button`
  ${controlBase}
  height: 36px;
  color: ${ds.colors.textPrimary};

  > svg {
    color: ${ds.colors.textSecondary};
  }

  &[aria-expanded="true"] {
    background: ${ds.colors.accentMuted};
    color: ${ds.colors.accent};

    > svg {
      color: inherit;
    }
  }

  [data-room="least"] & {
    width: 36px;
    justify-content: center;
    padding: 0;

    > span {
      display: none;
    }
  }
`;

const Now = styled.div`
  display: flex;
  flex: 1;
  align-items: center;
  min-width: 0;
  overflow: hidden;
  margin-left: 6px;
  padding-left: 8px;
  border-left: 1px solid ${ds.colors.border};
`;

const SquareButton = styled.button`
  ${controlBase}
  flex-shrink: 0;
  justify-content: center;
  width: 36px;
  height: 36px;
  padding: 0;
`;

const PlayButton = styled(SquareButton)`
  color: ${ds.colors.accent};

  &:hover {
    color: ${ds.colors.accentHover};
  }
`;

const NowText = styled.div`
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  padding: 0 6px;
  color: ${ds.colors.textSecondary};
  white-space: nowrap;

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
  }

  > small {
    font-size: 12px;
  }

  > small[data-error="true"] {
    color: ${ds.colors.danger};
  }
`;

const MenuContainer = styled.div`
  position: relative;
  display: flex;
  flex-shrink: 0;
  align-items: center;
`;

const MenuButton = styled.button`
  ${controlBase}
  height: 36px;
  padding: 0 8px;

  &[aria-expanded="true"] {
    background: ${ds.colors.hover};
    color: ${ds.colors.textPrimary};
  }
`;

const MenuTitle = styled.strong`
  color: ${ds.colors.textSecondary};
  font-size: 12px;
  font-weight: 600;
`;

const OutputName = styled.span`
  color: ${ds.colors.textPrimary};

  [data-room="snug"] &,
  [data-room="less"] &,
  [data-room="least"] & {
    display: none;
  }
`;

const Master = styled.div`
  width: 200px;

  /* la flèche fait corps avec l'icône */
  > div {
    gap: 0;
  }

  [aria-expanded] {
    padding: 0 5px;
  }

  label {
    margin-left: 6px;
  }

  /* faute de place, il reste de quoi couper le son */
  [data-room="less"] &,
  [data-room="least"] & {
    width: auto;

    label {
      display: none;
    }
  }
`;

const MenuPopup = styled.div`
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

  [data-room="less"] &,
  [data-room="least"] & {
    display: block;
  }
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
  --free: calc(100% - 24px - var(--dock-width, 0px));
  /* à côté de « Écran des joueurs » tant qu'il reste assez de largeur */
  width: min(680px, max(var(--free) - 300px, min(560px, var(--free))));
  /* l'ordre du tour reste visible et cliquable au-dessus */
  max-height: calc(100% - var(--sound-bar-height) - 88px);
  padding: 14px;
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 13px;
`;

/** Ce qui joue ; vide, il ne prend pas de place. */
const Head = styled.div`
  display: flex;
  flex-shrink: 0;
  align-items: flex-start;
  gap: 14px;

  &:empty {
    display: none;
  }
`;

const GroupTitle = styled.h3`
  margin: 0 0 6px;
  color: ${ds.colors.textSecondary};
  font-size: 13px;
  font-weight: 600;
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

const ShelfTabs = styled(Segments)`
  width: fit-content;
  max-width: 100%;
  margin-bottom: 8px;
`;

const Pads = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(118px, 1fr));
  gap: 6px;
`;

const Pad = styled.button`
  ${controlBase}
  justify-content: center;
  gap: 8px;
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
