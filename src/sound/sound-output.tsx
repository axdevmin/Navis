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
import { Levels, SoundEngine } from "./sound-engine";
import { YouTubePlayer } from "./youtube-player";
import { localSound, videoSlot, youTubeStatus } from "./local-sound";
import { soundOutput_Query } from "./__generated__/soundOutput_Query.graphql";
import { soundOutput_MapFragment$key } from "./__generated__/soundOutput_MapFragment.graphql";

const SoundQuery = graphql`
  query soundOutput_Query @live {
    soundState {
      output
      musicRevision
      skips
      ambiences
      isWeatherOn
      isDucking
      music {
        itemId
        kind
        source
        isPlaying
        position
      }
      effects {
        number
        sound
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
 * la vidéo YouTube (qui doit rester visible) et la demande d'un clic quand le
 * navigateur retient le son.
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
    youTube?.setVolume(levels.master * levels.music);
  }, [levels, isActive, youTube]);

  React.useEffect(() => {
    engineRef.current
      ?.setOutputDevice(local.deviceId)
      // enceinte débranchée depuis : le son reste sur la sortie habituelle
      .catch(console.error);
  }, [local.deviceId, isActive]);

  const weather = map?.weatherSettings;
  const isWeatherOn = state?.isWeatherOn === true;
  const [type, intensity, timeOfDay] = [
    weather?.type,
    weather?.intensity,
    weather?.timeOfDay,
  ];
  React.useEffect(() => {
    engineRef.current?.setWeather(
      isWeatherOn && type && intensity !== undefined && timeOfDay
        ? {
            type: type as WeatherType,
            intensity,
            timeOfDay: timeOfDay as TimeOfDay,
          }
        : null
    );
  }, [isWeatherOn, type, intensity, timeOfDay, isActive]);

  const ambiences = state?.ambiences.join(" ") ?? "";
  React.useEffect(() => {
    engineRef.current?.setAmbiences(ambiences ? ambiences.split(" ") : []);
  }, [ambiences, isActive]);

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
        .filter(({ number }) => number > last)
        .forEach(({ sound }) =>
          engineRef.current?.playEffect(sound, isDucking)
        );
    }
    // sans garder l'ancien maximum : une sauvegarde restaurée repart plus bas
    lastEffectRef.current = Math.max(0, ...effects.map((it) => it.number));
  }, [effects, isDucking, isActive]);

  // une autre requête peut annoncer la musique avant que `source` n'arrive ici
  const isMusicKnown = state?.music?.source !== undefined;
  const music = isActive && isMusicKnown ? state?.music ?? null : null;
  const musicKey = music ? `${music.itemId}:${state?.musicRevision}` : "";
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
      current?.kind === "file"
        ? {
            key: musicKey,
            id: current.itemId,
            isPlaying,
            position,
          }
        : null
    );
    if (current && current.kind !== "file") {
      youTube?.setMusic({
        key: musicKey,
        kind: current.kind as "video" | "playlist",
        source: current.source,
        isPlaying,
        position,
      });
    }
  }, [musicKey, isPlaying, youTube, isActive]);

  const skips = state?.skips ?? 0;
  const lastSkipsRef = React.useRef({ key: musicKey, skips });
  React.useEffect(() => {
    const last = lastSkipsRef.current;
    if (last.key === musicKey && last.skips !== skips) {
      youTube?.skip(skips - last.skips);
    }
    lastSkipsRef.current = { key: musicKey, skips };
  }, [skips, musicKey, youTube]);

  // couper le son de son écran ferme aussi la vidéo
  const isVideoShown =
    music !== null && music.kind !== "file" && !local.isMuted;
  const setPlayer = React.useCallback((player: YouTubePlayer | null) => {
    if (!player) setIsVideoBlocked(false);
    setYouTube(player);
  }, []);

  const isWaiting =
    isActive &&
    !local.isMuted &&
    ((isVideoShown && isPlaying && isVideoBlocked) ||
      (isEngineBlocked &&
        // choisi exprès par le MJ : débloqué d'avance, le premier effet passe
        (props.screen !== "dm" ||
          (music?.kind === "file" && isPlaying) ||
          ambiences !== "" ||
          isWeatherOn)));

  return (
    <>
      {isVideoShown ? (
        <YouTubeWindow
          screen={props.screen}
          onPlayer={setPlayer}
          onBlocked={setIsVideoBlocked}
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

/** YouTube demande un lecteur visible d'au moins 200 px de côté. */
const YouTubeWindow = (props: {
  screen: SoundScreen;
  onPlayer: (player: YouTubePlayer | null) => void;
  onBlocked: (isBlocked: boolean) => void;
}): React.ReactElement => {
  const { onPlayer, onBlocked } = props;
  const hostRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!hostRef.current) return;
    const player = new YouTubePlayer(hostRef.current, {
      onStatus: youTubeStatus.set,
      onBlocked,
    });
    onPlayer(player);
    return () => {
      onPlayer(null);
      player.destroy();
      youTubeStatus.set({ title: "", error: null });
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
    return () => observer.disconnect();
  }, [slot]);

  return (
    <VideoFrame
      data-screen={props.screen}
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
  bottom: 16px;
  left: 16px;
  z-index: ${ds.zIndex.aside + 3};
  width: 240px;
  height: 200px;
  overflow: hidden;
  border-radius: ${ds.radii.md};
  background: #000;
  box-shadow: ${ds.shadows.md};

  /* à droite de la barre d'outils, au-dessus du bouton « Annuler » */
  &[data-screen="dm"] {
    bottom: 64px;
    left: 96px;
  }

  > div {
    height: 100%;
  }

  iframe {
    display: block;
    width: 100%;
    height: 100%;
    border: 0;
  }

  /* un téléphone a sa barre en bas */
  @media (max-width: 560px) {
    &[data-screen="player"] {
      top: 84px;
      bottom: auto;
      left: 10px;
      width: 200px;
    }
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
