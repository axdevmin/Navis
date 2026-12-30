import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import { controlBase, floatingSurface, translucentSurface } from "../../ui";
import * as Icon from "../../feather-icons";
import { useLiveQuery } from "../../hooks/use-live-query";
import { useOnClickOutside } from "../../hooks/use-on-click-outside";
import { BUILTIN_AMBIENCES } from "../../sound/builtin-sounds";
import { describeNowPlaying, useNowPlaying } from "../../sound/now-playing";
import { isWeatherQuiet } from "../../sound/local-sound";
import { isVideoOpen, videoButton } from "../../sound/video-window";
import { OutputDevice } from "../../sound/output-device";
import { VolumeSlider } from "../../sound/volume-slider";
import { ToggleRow } from "../../token-inspector";
import { AMBIENCE_VOLUME, isMoodPlaying } from "../../../server/sound-moods";
import { useEffectRuns } from "./effect-progress";
import { KeepMood, SoundMoods, TitleButton } from "./sound-moods";
import { MusicLibrary } from "./sound-library";
import { MusicTimeline, RunningSounds, useMusicProblem } from "./sound-now";
import { SoundPads } from "./sound-pads";
import { Hint, Scroller, Segment, Segments } from "./sound-ui";
import { useSoundChange } from "./use-sound-change";
import { soundBar_Query } from "./__generated__/soundBar_Query.graphql";

const Query = graphql`
  query soundBar_Query @live {
    activeMap {
      id
      title
    }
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
      mapAmbiences
      ambienceVolumes {
        sound
        volume
      }
      isWeatherOn
      isDucking
      effects {
        number
        sound
        isStopped
      }
      music {
        itemId
        videoId
        title
        trackTitle
        duration
        status
        progress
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
  effects: "Bruitages",
};

const SECTIONS = [
  { id: "ambience", label: "Ambiances", icon: Icon.Wind },
  { id: "music", label: "Musique", icon: Icon.Music },
  { id: "effect", label: "Bruitages", icon: Icon.Burst },
] as const;
export type SoundSection = typeof SECTIONS[number]["id"];

const SHEET_ID = "sound-sheet";

/**
 * À appeler avant de fermer le volet pour un clic ailleurs : valide le nom que
 * l'on modifiait, et répond `false` si une saisie à moitié faite serait perdue
 * (un lien à ajouter, une ambiance à nommer).
 */
export const canLeaveSoundSheet = (): boolean => {
  const sheet = document.getElementById(SHEET_ID);
  const { activeElement } = document;
  if (activeElement instanceof HTMLElement && sheet?.contains(activeElement)) {
    activeElement.blur();
  }
  const fields = sheet?.querySelectorAll<HTMLInputElement>("form input") ?? [];
  return Array.from(fields).every(({ value }) => value.trim() === "");
};

/** En dessous, « En cours » ne tient plus à côté des sons. */
const MIN_SIDE_BY_SIDE = 760;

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
  const isQuiet = isWeatherQuiet.use();
  const musicProblem = useMusicProblem(
    data?.soundState.music ?? null,
    data?.soundState.output ?? "dm"
  );
  // suivis même volet fermé : rouvert, il montre ceux qui jouent encore
  const effectRuns = useEffectRuns(data?.soundState.effects);
  const { mapId, section, setSection } = props;
  const sectionsRef = React.useRef<HTMLDivElement>(null);

  const [room, setRoom] = React.useState<"full" | "snug" | "less" | "least">(
    "full"
  );
  const observerRef = React.useRef<ResizeObserver | null>(null);
  // elle se resserre selon la largeur de la fenêtre
  const measure = React.useCallback((bar: HTMLElement | null) => {
    observerRef.current?.disconnect();
    if (!bar) return;
    observerRef.current = new ResizeObserver(() => {
      const width = bar.clientWidth;
      setRoom(
        width < 860
          ? "least"
          : width < 960
          ? "less"
          : width < 1100
          ? "snug"
          : "full"
      );
    });
    observerRef.current.observe(bar);
  }, []);
  const [sheetWidth, setSheetWidth] = React.useState(Infinity);
  const sheetObserverRef = React.useRef<ResizeObserver | null>(null);
  const measureSheet = React.useCallback((sheet: HTMLElement | null) => {
    sheetObserverRef.current?.disconnect();
    if (!sheet) return;
    sheetObserverRef.current = new ResizeObserver(() =>
      setSheetWidth(sheet.offsetWidth)
    );
    sheetObserverRef.current.observe(sheet);
  }, []);

  if (!data) return <Bar aria-busy="true" />;
  const { soundState: state } = data;
  // d'autres requêtes lisent les mêmes données : elles peuvent annoncer un son
  // un instant avant que tous ses champs n'arrivent ici
  const ambiences = state.ambiences ?? [];
  const mixer = state.mixer ?? [];
  const mapAmbiences = state.mapAmbiences ?? [];
  const liveTitle = data.activeMap?.title ?? null;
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

  const ofChannel = (name: "music" | "weather") => ({
    volume: mixer.find((channel) => channel.name === name)?.volume ?? 1,
    onVolume: (volume: number) => change({ channel: { name, volume } }),
  });
  const running = [
    ...(music
      ? [
          {
            id: "music",
            label: music.trackTitle ?? music.title ?? "Musique",
            ...ofChannel("music"),
            stop: () => change({ stop: true }),
          },
        ]
      : []),
    ...(state.isWeatherOn
      ? [
          {
            id: "weather",
            label: "Météo",
            ...ofChannel("weather"),
            note: isQuiet ? "Temps calme" : undefined,
            stop: () => change({ isWeatherOn: false }),
          },
        ]
      : []),
    ...ambiences.map((sound) => ({
      id: sound,
      label: getName(sound) ?? "Ambiance",
      volume:
        state.ambienceVolumes?.find((it) => it.sound === sound)?.volume ??
        AMBIENCE_VOLUME,
      onVolume: (volume: number) =>
        change({ ambienceVolume: { sound, volume } }),
      stop: () => change({ ambience: { sound, isOn: false } }),
    })),
  ];
  const isOn = (sound: string) => ambiences.includes(sound);
  const text = playing
    ? describeNowPlaying(playing)
    : state.isWeatherOn
    ? isQuiet
      ? "Météo : temps calme"
      : "Météo de la carte"
    : "";
  /** Là où se règle ce que dit la barre. */
  const nowSection =
    music && ambiences.length === 0 && !state.isWeatherOn
      ? "music"
      : "ambience";
  const isMuted = mixer.some(
    ({ name, isMuted }) => name === "master" && isMuted
  );
  const problem =
    isMuted && text !== ""
      ? { label: "son coupé", isError: true }
      : musicProblem;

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
          id={SHEET_ID}
          aria-label={SECTIONS.find(({ id }) => id === section)!.label}
          ref={measureSheet}
          data-is-tall={section !== "music"}
          data-is-playing={running.length > 0}
          data-is-stacked={sheetWidth < MIN_SIDE_BY_SIDE}
        >
          <Library>
            {section === "ambience" ? (
              <>
                <SoundPads
                  key="ambience"
                  usage="ambience"
                  mapId={mapId}
                  items={ofUsage("ambience")}
                  isOn={isOn}
                  onPress={(sound) =>
                    change({ ambience: { sound, isOn: !isOn(sound) } })
                  }
                  hint={
                    liveTitle === null
                      ? "Une ambiance tourne en fond jusqu'à ce que vous l'arrêtiez ; plusieurs se superposent."
                      : `Les ambiances suivent la carte projetée. « ${liveTitle} » garde celles que vous lancez ici, et les retrouve quand vous y revenez.`
                  }
                >
                  <SoundMoods
                    moods={data.soundMoods ?? []}
                    heard={heard}
                    ofMap={
                      ambiences.length === 0 && mapAmbiences.length > 0
                        ? { title: liveTitle, ambiences: mapAmbiences }
                        : null
                    }
                    getName={getName}
                    change={change}
                  />
                </SoundPads>
              </>
            ) : section === "music" ? (
              <>
                {musicProblem ? (
                  <Problem
                    role={musicProblem.isError ? "alert" : "status"}
                    data-is-error={musicProblem.isError}
                  >
                    {musicProblem.text}
                  </Problem>
                ) : null}
                <Scroller key="music">
                  <div>
                    <MusicLibrary
                      mapId={mapId}
                      items={ofUsage("music")}
                      music={music}
                      change={change}
                    />
                  </div>
                </Scroller>
              </>
            ) : (
              <SoundPads
                key="effect"
                usage="effect"
                hint="Un bruitage se joue une fois ; son bouton se remplit jusqu'à la fin du son."
                mapId={mapId}
                items={ofUsage("effect")}
                runs={effectRuns}
                onPress={(effect) => change({ effect })}
                onStop={(stopEffect) => change({ stopEffect })}
              />
            )}
          </Library>
          <RunningSounds running={running}>
            <KeepMood isEmpty={!heard.musicId && ambiences.length === 0}>
              <TitleButton
                type="button"
                onClick={() => change({ silence: true })}
              >
                <Icon.X boxSize="14px" />
                Tout arrêter
              </TitleButton>
            </KeepMood>
          </RunningSounds>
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
              aria-controls={SHEET_ID}
              title={label}
              onClick={() => setSection(section === id ? null : id)}
            >
              <SectionIcon boxSize="16px" />
              <span>{label}</span>
            </SectionButton>
          ))}
        </Sections>
        <Now>
          {isPlaylist ? (
            <SquareButton
              type="button"
              title="Titre précédent"
              aria-label="Revenir au titre précédent"
              onClick={() => change({ skip: -1 })}
            >
              <Icon.SkipBack boxSize="16px" />
            </SquareButton>
          ) : null}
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
          <NowText
            type="button"
            title={text || "Choisir une ambiance"}
            data-is-beside-timeline={music !== null && music.duration > 0}
            data-testid="sound-now"
            onClick={() =>
              setSection(section === nowSection ? null : nowSection)
            }
          >
            {mood ? <strong>{mood.name}</strong> : null}
            <span>{text || "Rien ne joue"}</span>
            {problem ? (
              <small data-error={problem.isError}>{problem.label}</small>
            ) : null}
          </NowText>
          {music ? (
            <MusicTimeline
              key={`${music.itemId} ${music.videoId}`}
              music={music}
              change={change}
            />
          ) : null}
          {music?.videoId ? <VideoButton /> : null}
        </Now>
        <Output state={state} change={change} />
        {mixer.length > 0 ? (
          <Volumes mixer={mixer} isDucking={state.isDucking} change={change} />
        ) : null}
      </Bar>
    </div>
  );
};

/** Déplie la vidéo YouTube au-dessus de lui ; repliée, la musique continue. */
const VideoButton = () => {
  const isOpen = isVideoOpen.use();
  const label = isOpen ? "Replier la vidéo" : "Voir la vidéo";
  return (
    <VideoToggle
      ref={videoButton.set}
      type="button"
      title={label}
      aria-label={label}
      aria-expanded={isOpen}
      aria-controls="sound-video"
      onClick={() => isVideoOpen.set(!isOpen)}
    >
      <Icon.Video boxSize="16px" />
    </VideoToggle>
  );
};

type State = soundBar_Query["response"]["soundState"];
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
      title="Musique, météo, ambiances, bruitages"
      wrap={(button) => (
        <Master>{renderChannel("master", "Volume général", button)}</Master>
      )}
    >
      <NarrowOnly>{renderChannel("master", "Général")}</NarrowOnly>
      {Object.entries(CHANNEL_LABELS).map(([name, label]) =>
        renderChannel(name, label)
      )}
      <ToggleRow
        label="Baisser la musique pendant un bruitage"
        checked={props.isDucking}
        onChange={(isDucking) => change({ isDucking })}
      />
    </BarMenu>
  );
};

const Bar = styled.div`
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  /* au-dessus du volet : les volumes s'ouvrent devant lui */
  z-index: ${ds.zIndex.aside + 2};
  display: flex;
  align-items: center;
  gap: 6px;
  height: var(--sound-bar-height);
  padding: 0 8px;
  border-top: 1px solid ${ds.colors.border};
  ${translucentSurface()}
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

const VideoToggle = styled(SquareButton)`
  /* au bout : sa place, et celle de la vidéo, ne dépendent pas du titre */
  margin-left: auto;

  &[aria-expanded="true"] {
    background: ${ds.colors.selected};
    color: ${ds.colors.textPrimary};
  }
`;

const PlayButton = styled(SquareButton)`
  color: ${ds.colors.accent};

  &:hover {
    color: ${ds.colors.accentHover};
  }
`;

const Problem = styled.p`
  margin: 0;
  color: ${ds.colors.textSecondary};
  font-size: 12px;
  line-height: 1.5;

  &[data-is-error="true"] {
    color: ${ds.colors.danger};
  }
`;

const NowText = styled.button`
  ${controlBase}
  flex: 0 1 auto;

  /* il se coupe avant le curseur, qui doit rester facile à viser */
  &[data-is-beside-timeline="true"] {
    max-width: max(230px, 35%);
  }

  gap: 8px;
  min-width: 0;
  height: 36px;
  padding: 0 8px;
  font-weight: 400;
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
  width: 170px;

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
  --free: calc(100% - 24px - var(--dock-width, 0px));
  /* à côté de l'aperçu épinglé tant qu'il reste assez de largeur */
  --library: min(680px, max(var(--free) - 564px, min(560px, var(--free))));
  width: var(--library);
  /* l'ordre du tour reste visible et cliquable au-dessus */
  max-height: calc(100% - var(--sound-bar-height) - 88px);
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 13px;

  /* hauteur fixe : replier une partie ne déplace pas les autres */
  &[data-is-tall="true"] {
    height: 620px;
  }

  /* « En cours » s'ajoute à droite : les sons, eux, ne bougent pas */
  &[data-is-playing="true"] {
    width: min(var(--free), var(--library) + 264px);
  }

  /* faute de largeur, il passe dessous : la liste perd de sa hauteur, mais
     ses sons restent sous la souris */
  &[data-is-stacked="true"] {
    flex-direction: column;
  }
`;

const Library = styled.div`
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  min-height: 0;
  padding: 14px;
`;
