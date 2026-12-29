import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import styled from "@emotion/styled/macro";
import { keyframes } from "@emotion/react";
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
import {
  isWeatherQuiet,
  localSound,
  videoDuration,
  videoError,
  videoSlot,
} from "./local-sound";
import { getWeatherLayers, HeardWeather } from "./weather-sound";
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
        status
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
 * la demande d'un clic quand le navigateur retient le son. La musique de
 * YouTube arrive du serveur Navis, comme un fichier ; seul le MJ peut voir la
 * vidéo, muette, dans son panneau.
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
  /** Le serveur n'a pas la piste : chez le MJ, la vidéo donne le son. */
  const isVideoHeard =
    props.screen === "dm" &&
    isActive &&
    music?.videoId != null &&
    status === "error";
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
      current && status === "ready"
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
    if (current?.videoId && status !== "loading") {
      youTube?.setMusic({
        key: musicKey,
        videoId: current.videoId,
        isPlaying,
        position,
        isLooping: current.isLooping,
      });
    }
  }, [musicKey, isPlaying, status, youTube, isActive]);

  const videoVolume = isVideoHeard ? levels.master * levels.music : null;
  React.useEffect(() => {
    youTube?.setVolume(videoVolume);
  }, [youTube, videoVolume]);

  // le plateau et les joueurs n'ont jamais de lecteur YouTube
  const hasSlot = videoSlot.use() !== null;
  const isVideoShown =
    props.screen === "dm" &&
    music?.videoId != null &&
    status !== "loading" &&
    (hasSlot || isVideoHeard);
  const setPlayer = React.useCallback((player: YouTubePlayer | null) => {
    if (!player) setIsVideoBlocked(false);
    setYouTube(player);
  }, []);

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
      {isVideoShown ? (
        <YouTubeWindow onPlayer={setPlayer} onBlocked={setIsVideoBlocked} />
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

/** YouTube demande un lecteur visible d'au moins 200 px de côté. */
const YouTubeWindow = (props: {
  onPlayer: (player: YouTubePlayer | null) => void;
  onBlocked: (isBlocked: boolean) => void;
}): React.ReactElement => {
  const { onPlayer, onBlocked } = props;
  const hostRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!hostRef.current) return;
    const player = new YouTubePlayer(hostRef.current, {
      onError: videoError.set,
      onBlocked,
      onDuration: (videoId, seconds) => videoDuration.set({ videoId, seconds }),
    });
    onPlayer(player);
    return () => {
      onPlayer(null);
      player.destroy();
      videoError.set(null);
    };
  }, [onPlayer, onBlocked]);

  // déplacer une iframe dans la page la recharge : elle reste ici, et se pose
  // seulement par-dessus l'emplacement que lui garde le panneau Son
  const slot = videoSlot.use();
  const [rect, setRect] = React.useState<DOMRect | null>(null);
  React.useLayoutEffect(() => {
    if (!slot) {
      setRect(null);
      return;
    }
    const measure = () => setRect(slot.getBoundingClientRect());
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(slot);
    observer.observe(document.body);
    // l'emplacement bouge quand ce qui l'entoure change de taille
    if (slot.parentElement) observer.observe(slot.parentElement);
    if (slot.offsetParent) observer.observe(slot.offsetParent);
    return () => observer.disconnect();
  }, [slot]);

  return (
    <VideoFrame
      data-testid="youtube-window"
      style={
        rect
          ? {
              top: rect.top,
              left: rect.left,
              bottom: "auto",
              width: rect.width,
              height: rect.height,
              boxShadow: "none",
            }
          : undefined
      }
    >
      <div ref={hostRef} />
    </VideoFrame>
  );
};

const VideoFrame = styled.div`
  position: fixed;
  /* à droite de la barre d'outils, au-dessus du son et de « Annuler » */
  bottom: 112px;
  left: 96px;
  z-index: ${ds.zIndex.aside + 3};
  width: 240px;
  height: 200px;
  overflow: hidden;
  border-radius: ${ds.radii.md};
  background: #000;
  box-shadow: ${ds.shadows.md};

  > div {
    height: 100%;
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
