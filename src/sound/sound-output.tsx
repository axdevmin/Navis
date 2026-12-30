import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import styled from "@emotion/styled/macro";
import { keyframes } from "@emotion/react";
import { useMutation } from "relay-hooks";
import { ds } from "../design-system";
import { controlBase, floatingSurface } from "../ui";
import * as Icon from "../feather-icons";
import { buildApiUrl } from "../public-url";
import { useFragment } from "relay-hooks";
import { useLiveQuery } from "../hooks/use-live-query";
import type { TimeOfDay, WeatherType } from "../weather-types";
import { AMBIENCE_VOLUME } from "../../server/sound-moods";
import { Levels, SoundEngine } from "./sound-engine";
import { YouTubePlayer } from "./youtube-player";
import { isWeatherQuiet, localSound, videoError } from "./local-sound";
import { useVideoPlace, VIDEO_HEIGHT, VIDEO_WIDTH } from "./video-window";
import { getWeatherLayers, HeardWeather } from "./weather-sound";
import { soundOutput_DurationMutation } from "./__generated__/soundOutput_DurationMutation.graphql";
import { soundOutput_Query } from "./__generated__/soundOutput_Query.graphql";
import { soundOutput_MapFragment$key } from "./__generated__/soundOutput_MapFragment.graphql";

const SoundQuery = graphql`
  query soundOutput_Query @live {
    soundState {
      output
      musicRevision
      ambiences
      ambienceVolumes {
        sound
        volume
      }
      isWeatherOn
      isDucking
      music {
        itemId
        kind
        videoId
        title
        trackTitle
        status
        duration
        isLooping
        isPlaying
        position
      }
      effects {
        number
        sound
        isStopped
      }
      mixer {
        name
        volume
        isMuted
      }
    }
  }
`;

/**
 * Reçue de l'écran, jamais demandée ici : une seconde requête sur la carte en
 * jeu laisserait un instant la première avec une carte incomplète.
 */
const MapFragment = graphql`
  fragment soundOutput_MapFragment on Map {
    id
    weatherSettings {
      type
      intensity
      timeOfDay
    }
  }
`;

const DurationMutation = graphql`
  mutation soundOutput_DurationMutation($input: SoundTrackDurationSetInput!) {
    soundTrackDurationSet(input: $input)
  }
`;

export type SoundScreen = "dm" | "board" | "player";

/** Cet écran est-il de ceux que le MJ a choisis ? */
export const isHeardOn = (
  /** « dm », « board » ou « players » (plateau compris). */
  output: string,
  screen: SoundScreen
) => (output === "players" ? screen !== "dm" : output === screen);

const getFileUrl = (id: string) => buildApiUrl(`/sounds/${id}`);

/**
 * Fait sortir le son de cet écran, s'il en est chargé. Rien ne s'affiche, sauf
 * la demande d'un clic quand le navigateur retient le son. Une musique de
 * YouTube arrive du serveur Navis, comme un fichier, s'il l'a déjà ; sinon la
 * vidéo la joue ici, sans se montrer. Seul le MJ peut la regarder.
 */
export const SoundOutput = (props: {
  screen: SoundScreen;
  map: soundOutput_MapFragment$key | null;
}): React.ReactElement | null => {
  const map = useFragment(MapFragment, props.map);
  const { data } = useLiveQuery<soundOutput_Query>(SoundQuery);
  const local = localSound.use();
  const engineRef = React.useRef<SoundEngine | null>(null);
  const [youTube, setYouTube] = React.useState<YouTubePlayer | null>(null);
  const [isEngineBlocked, setIsEngineBlocked] = React.useState(false);
  const [isVideoBlocked, setIsVideoBlocked] = React.useState(false);
  /** La musique que la vidéo a commencé à faire entendre ici. */
  const [startedKey, setStartedKey] = React.useState<string | null>(null);

  const state = data?.soundState ?? null;
  const isActive = state !== null && isHeardOn(state.output, props.screen);

  // le moteur vit tant que cet écran est chargé du son
  React.useEffect(() => {
    if (!isActive || typeof AudioContext === "undefined") return;
    const engine = new SoundEngine(getFileUrl);
    engineRef.current = engine;
    engine.onStateChange = () => setIsEngineBlocked(engine.isBlocked);
    setIsEngineBlocked(engine.isBlocked);
    return () => {
      engineRef.current = null;
      engine.close();
    };
  }, [isActive]);

  // après la création du moteur : la vidéo, elle, peut exister avant lui
  React.useEffect(() => {
    const engine = engineRef.current;
    if (engine) engine.onDuck = (factor) => youTube?.setDuck(factor);
  }, [isActive, youTube]);

  // n'importe quel geste débloque le son
  React.useEffect(() => {
    if (!isActive) return;
    const unlock = () => {
      engineRef.current?.resume();
      youTube?.retry();
    };
    const events = ["pointerup", "keydown"];
    events.forEach((event) => window.addEventListener(event, unlock, true));
    return () =>
      events.forEach((event) =>
        window.removeEventListener(event, unlock, true)
      );
  }, [isActive, youTube]);

  const levels = React.useMemo((): Levels => {
    const result: Levels = {
      master: 0,
      music: 0,
      weather: 0,
      ambience: 0,
      effects: 0,
    };
    for (const channel of state?.mixer ?? []) {
      result[channel.name as keyof Levels] = channel.isMuted
        ? 0
        : channel.volume;
    }
    result.master *= local.isMuted ? 0 : local.volume;
    return result;
  }, [state?.mixer, local.isMuted, local.volume]);
  React.useEffect(() => {
    engineRef.current?.setLevels(levels);
  }, [levels, isActive]);

  React.useEffect(() => {
    if (!isActive) return;
    const apply = () => {
      engineRef.current?.setOutputDevice(local.deviceId).catch(console.error);
    };
    apply();
    // une enceinte rebranchée retrouve le son toute seule
    if (!local.deviceId || !navigator.mediaDevices) return;
    navigator.mediaDevices.addEventListener("devicechange", apply);
    return () =>
      navigator.mediaDevices.removeEventListener("devicechange", apply);
  }, [local.deviceId, isActive]);

  const weather = map?.weatherSettings;
  const isWeatherOn = state?.isWeatherOn === true;
  const [type, intensity, timeOfDay] = [
    weather?.type,
    weather?.intensity,
    weather?.timeOfDay,
  ];
  React.useEffect(() => {
    const heard: HeardWeather | null =
      type && intensity !== undefined && timeOfDay
        ? {
            type: type as WeatherType,
            intensity,
            timeOfDay: timeOfDay as TimeOfDay,
          }
        : null;
    engineRef.current?.setWeather(isWeatherOn ? heard : null);
    // l'écran du MJ connaît la carte en jeu, même si le son sort ailleurs
    if (props.screen === "dm") {
      isWeatherQuiet.set(!heard || getWeatherLayers(heard).length === 0);
    }
  }, [isWeatherOn, type, intensity, timeOfDay, isActive, props.screen]);

  const ambiences = state?.ambiences;
  const volumes = state?.ambienceVolumes;
  React.useEffect(() => {
    engineRef.current?.setAmbiences(
      (ambiences ?? []).map((sound) => ({
        sound,
        volume:
          // une autre requête peut annoncer un son avant son volume
          volumes?.find((it) => it.sound === sound)?.volume ?? AMBIENCE_VOLUME,
      }))
    );
  }, [ambiences, volumes, isActive]);

  const lastEffectRef = React.useRef<number | null>(null);
  const effects = state?.effects;
  const isDucking = state?.isDucking === true;
  React.useEffect(() => {
    if (!effects) return;
    // un écran qui prend le relais ne rejoue pas les effets d'avant
    if (!isActive) {
      lastEffectRef.current = null;
      return;
    }
    const last = lastEffectRef.current;
    // à l'ouverture de la page, on ne rejoue pas ceux d'avant
    if (last !== null) {
      effects
        .filter(({ number, isStopped }) => number > last && !isStopped)
        .forEach(({ sound, number }) =>
          engineRef.current?.playEffect(sound, number, isDucking)
        );
    }
    effects
      .filter(({ isStopped }) => isStopped)
      .forEach(({ number }) => engineRef.current?.stopEffect(number));
    // sans garder l'ancien maximum : une sauvegarde restaurée repart plus bas
    lastEffectRef.current = Math.max(0, ...effects.map((it) => it.number));
  }, [effects, isDucking, isActive]);

  // une autre requête peut annoncer la musique avant que tout n'arrive ici
  const isMusicKnown =
    state?.music?.videoId !== undefined && state.music.status !== undefined;
  const music = isMusicKnown ? state?.music ?? null : null;
  const musicKey = music
    ? `${music.itemId}:${music.videoId}:${state?.musicRevision}`
    : "";
  const status = music?.status;
  // la vidéo ne sort que par défaut : à l'enceinte choisie, on laisse au
  // serveur le temps d'avoir la piste
  const isTrackAwaited = status === "loading" && local.deviceId !== "";
  /** Le serveur n'a pas la piste, ou pas encore : la vidéo donne le son. */
  const isVideoHeard =
    isActive &&
    music?.videoId != null &&
    !isTrackAwaited &&
    // arrivée en cours de route, la piste attend le prochain titre : la vidéo
    // va jusqu'au bout, sans coupure
    (status !== "ready" || startedKey === musicKey);
  // la position ne compte qu'au départ. Elle date de la dernière réponse : un
  // écran dont on remet le son bien plus tard doit rattraper ce temps
  const receivedAt = React.useMemo(() => Date.now(), [state?.music]);
  const musicRef = React.useRef({ music, receivedAt });
  musicRef.current = { music, receivedAt };
  const isPlaying = music?.isPlaying === true;
  React.useEffect(() => {
    const { music: current, receivedAt } = musicRef.current;
    const position =
      (current?.position ?? 0) +
      (isPlaying ? (Date.now() - receivedAt) / 1000 : 0);
    engineRef.current?.setMusic(
      current && status === "ready" && !isVideoHeard
        ? {
            key: musicKey,
            id: current.videoId
              ? `${current.itemId}/${current.videoId}`
              : current.itemId,
            isPlaying,
            position,
            isLooping: current.isLooping,
          }
        : null
    );
    if (current?.videoId) {
      youTube?.setMusic({
        key: musicKey,
        videoId: current.videoId,
        isPlaying,
        position,
        isLooping: current.isLooping,
      });
    }
  }, [musicKey, isPlaying, status, isVideoHeard, youTube, isActive]);

  const videoVolume = isVideoHeard ? levels.master * levels.music : null;
  React.useEffect(() => {
    youTube?.setVolume(videoVolume);
  }, [youTube, videoVolume]);

  const isVideoHeardRef = React.useRef(isVideoHeard);
  isVideoHeardRef.current = isVideoHeard;
  const onVideoPlaying = React.useCallback((key: string) => {
    if (isVideoHeardRef.current) setStartedKey(key);
  }, []);
  const setPlayer = React.useCallback((player: YouTubePlayer | null) => {
    if (!player) {
      setIsVideoBlocked(false);
      setStartedKey(null);
    }
    setYouTube(player);
  }, []);

  const place = useVideoPlace();
  const isVideoSeen = props.screen === "dm" && place !== null;
  const isDurationUnknown = props.screen === "dm" && music?.duration === 0;
  const isVideoNeeded =
    music?.videoId != null &&
    (isVideoHeard || isVideoSeen || isDurationUnknown);
  const [saveDuration] =
    useMutation<soundOutput_DurationMutation>(DurationMutation);
  const isDurationUnknownRef = React.useRef(isDurationUnknown);
  isDurationUnknownRef.current = isDurationUnknown;
  const onVideoDuration = React.useCallback(
    (videoId: string, duration: number) => {
      if (!isDurationUnknownRef.current) return;
      saveDuration({ variables: { input: { videoId, duration } } }).catch(
        console.error
      );
    },
    [saveDuration]
  );

  const isWaiting =
    isActive &&
    !local.isMuted &&
    ((isVideoHeard && isPlaying && isVideoBlocked) ||
      (isEngineBlocked &&
        // choisi exprès par le MJ : débloqué d'avance, le premier effet passe
        (props.screen !== "dm" ||
          (status === "ready" && isPlaying) ||
          (ambiences ?? []).length > 0 ||
          isWeatherOn)));

  return (
    <>
      {isVideoNeeded ? (
        <YouTubeVideo
          place={isVideoSeen ? place : null}
          onPlayer={setPlayer}
          onBlocked={setIsVideoBlocked}
          onPlaying={onVideoPlaying}
          onDuration={onVideoDuration}
        />
      ) : null}
      {isWaiting ? (
        <Unlock type="button">
          <Icon.Volume boxSize="18px" />
          Activer le son
        </Unlock>
      ) : null}
    </>
  );
};

/**
 * La vidéo, au-dessus du bouton qui la montre. Sans place, elle reste là sans
 * se voir : c'est peut-être elle qui donne le son.
 */
const YouTubeVideo = (props: {
  place: { left: number; bottom: number } | null;
  onPlayer: (player: YouTubePlayer | null) => void;
  onBlocked: (isBlocked: boolean) => void;
  onPlaying: (key: string) => void;
  onDuration: (videoId: string, seconds: number) => void;
}): React.ReactElement => {
  const { place, onPlayer, onBlocked, onPlaying, onDuration } = props;
  const hostRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!hostRef.current) return;
    const player = new YouTubePlayer(hostRef.current, {
      onError: videoError.set,
      onBlocked,
      onPlaying,
      onDuration,
    });
    onPlayer(player);
    return () => {
      onPlayer(null);
      player.destroy();
      videoError.set(null);
    };
  }, [onPlayer, onBlocked, onPlaying, onDuration]);

  return (
    <VideoFrame
      ref={hostRef}
      id="sound-video"
      data-testid="youtube-video"
      data-is-open={place !== null}
      aria-hidden={place === null}
      style={place ?? undefined}
    />
  );
};

const unfold = keyframes`
  from {
    opacity: 0;
    transform: translateY(8px);
  }
`;

const VideoFrame = styled.div`
  position: fixed;
  bottom: 0;
  left: 0;
  z-index: ${ds.zIndex.aside + 3};
  width: ${VIDEO_WIDTH}px;
  height: ${VIDEO_HEIGHT}px;
  overflow: hidden;
  border-radius: ${ds.radii.md};
  background: #000;
  box-shadow: ${ds.shadows.md};
  visibility: hidden;

  &[data-is-open="true"] {
    visibility: visible;
    animation: ${unfold} 0.16s ease-out;
  }

  iframe {
    display: block;
    width: 100%;
    height: 100%;
    border: 0;
  }
`;

const appear = keyframes`
  from {
    visibility: hidden;
  }
`;

const Unlock = styled.button`
  ${controlBase}
  ${floatingSurface}
  position: fixed;
  /* sous l'ordre du tour, qui reste cliquable */
  top: 136px;
  left: 50%;
  z-index: ${ds.zIndex.overlay};
  height: 48px;
  padding: 0 20px;
  background: ${ds.colors.accent};
  color: ${ds.colors.onAccent};
  font-size: 15px;
  font-weight: 600;
  transform: translateX(-50%);
  /* le navigateur met un instant à dire s'il accepte de jouer */
  animation: ${appear} 0.8s step-end;

  &:hover {
    background: ${ds.colors.accentHover};
    color: ${ds.colors.onAccent};
  }
`;
