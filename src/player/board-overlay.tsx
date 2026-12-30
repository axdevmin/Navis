import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useFragment } from "relay-hooks";
import styled from "@emotion/styled/macro";
import { ds } from "../design-system";
import { controlBase, floatingSurface } from "../ui";
import * as Icon from "../feather-icons";
import { CombatStrip, useCombatLayout } from "../combat-strip";
import { usePersistedState } from "../hooks/use-persisted-state";
import type { MapControlInterface } from "../map-view";
import { goToTables } from "../table-exits";
import { enterFullscreen } from "./view-mode";
import { HeardLine } from "../sound/heard-line";
import { SoundBoundary } from "../sound/sound-boundary";
import { localSound, updateLocalSound } from "../sound/local-sound";
import { boardOverlay_MapFragment$key } from "./__generated__/boardOverlay_MapFragment.graphql";

const BoardOverlayMapFragment = graphql`
  fragment boardOverlay_MapFragment on Map {
    id
    combat {
      isActive
    }
    ...combatStrip_MapFragment
  }
`;

const IDLE_MS = 3000;

/**
 * Vrai tant qu'une souris ou un doigt vient de bouger. Le plateau est projeté
 * sur la table : à l'ouverture et au repos, rien d'autre que la carte ne doit
 * s'y trouver, pas même le curseur. Seul l'ordre du tour reste, en combat.
 */
const useIsAwake = () => {
  const [isAwake, setIsAwake] = React.useState(false);
  React.useEffect(() => {
    let timer = 0;
    const wake = () => {
      setIsAwake(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        // un bouton resté actif ne doit pas réagir une fois caché
        (document.activeElement as HTMLElement | null)?.blur();
        setIsAwake(false);
      }, IDLE_MS);
    };
    const events = ["pointermove", "pointerdown", "keydown"];
    events.forEach((event) => window.addEventListener(event, wake, true));
    return () => {
      window.clearTimeout(timer);
      events.forEach((event) => window.removeEventListener(event, wake, true));
    };
  }, []);

  React.useEffect(() => {
    document.body.classList.toggle("navis-hide-cursor", !isAwake);
    return () => document.body.classList.remove("navis-hide-cursor");
  }, [isAwake]);
  return isAwake;
};

/**
 * Page rechargée : un navigateur n'ouvre le plein écran qu'après un geste. Le
 * premier le rend, une seule fois : en sortir ensuite est un choix.
 */
const useFullscreenOnFirstGesture = () => {
  React.useEffect(() => {
    const events = ["click", "keydown"];
    const stop = () => {
      events.forEach((event) => window.removeEventListener(event, listener));
      document.removeEventListener("fullscreenchange", stop);
    };
    const listener = (ev: Event) => {
      stop();
      if ((ev as KeyboardEvent).key !== "Escape") enterFullscreen();
    };
    events.forEach((event) => window.addEventListener(event, listener));
    document.addEventListener("fullscreenchange", stop);
    return stop;
  }, []);
};

/** Empêche l'écran de s'éteindre, là où le navigateur le permet (HTTPS). */
const useWakeLock = () => {
  React.useEffect(() => {
    const wakeLock = (navigator as any).wakeLock;
    if (!wakeLock) return;
    let isCurrent = true;
    let lock: { release: () => Promise<void> } | null = null;
    const request = () => {
      if (document.hidden) return;
      wakeLock
        .request("screen")
        .then((nextLock: typeof lock) => {
          if (isCurrent) lock = nextLock;
          else nextLock?.release();
        })
        // refusé (économie d'énergie…) : l'écran suit ses propres réglages
        .catch(() => undefined);
    };
    request();
    document.addEventListener("visibilitychange", request);
    return () => {
      isCurrent = false;
      document.removeEventListener("visibilitychange", request);
      lock?.release().catch(() => undefined);
    };
  }, []);
};

const useIsFullscreen = () => {
  const [isFullscreen, setIsFullscreen] = React.useState(
    document.fullscreenElement !== null
  );
  React.useEffect(() => {
    const listener = () => setIsFullscreen(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", listener);
    return () => document.removeEventListener("fullscreenchange", listener);
  }, []);
  return isFullscreen;
};

const fading = (p: { isShown: boolean }) => `
  opacity: ${p.isShown ? 1 : 0};
  visibility: ${p.isShown ? "visible" : "hidden"};
  transition: opacity ${ds.transitions.slow}, visibility ${ds.transitions.slow};

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`;

const Top = styled.div`
  position: absolute;
  top: 16px;
  left: 16px;
  right: 16px;
  z-index: ${ds.zIndex.aside};
  display: flex;
  justify-content: center;
  pointer-events: none;

  &[data-layout="list"] {
    bottom: 16px;
    justify-content: flex-end;
    align-items: center;
  }
`;

const Bar = styled.div<{ isShown: boolean }>`
  ${floatingSurface}
  position: absolute;
  bottom: 20px;
  left: 50%;
  z-index: ${ds.zIndex.aside};
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 2px;
  width: max-content;
  max-width: calc(100vw - 16px);
  padding: 5px;
  transform: translateX(-50%);
  ${fading}
`;

const BarButton = styled.button`
  ${controlBase}
  height: 40px;

  &[aria-pressed="true"] {
    color: ${ds.colors.textPrimary};
    background: ${ds.colors.selected};
  }
`;

const Heard = styled.div`
  display: flex;
  max-width: 280px;
  padding: 0 10px;

  &:empty {
    display: none;
  }
`;

/** Couper cet écran sans rien changer pour les autres. */
const LocalSoundButton = () => {
  const { isMuted } = localSound.use();
  return (
    <BarButton onClick={() => updateLocalSound({ isMuted: !isMuted })}>
      {isMuted ? (
        <Icon.VolumeOff boxSize="16px" />
      ) : (
        <Icon.Volume boxSize="16px" />
      )}
      {isMuted ? "Remettre le son" : "Couper le son"}
    </BarButton>
  );
};

/** Écran projeté : la carte, l'ordre du tour, et les boutons si la souris bouge. */
export const BoardOverlay = (props: {
  map: boardOverlay_MapFragment$key | null;
  controlRef: React.MutableRefObject<MapControlInterface | null>;
  onLeave: (() => void) | null;
  onLogout: () => void;
}): React.ReactElement => {
  const map = useFragment(BoardOverlayMapFragment, props.map);
  const isAwake = useIsAwake();
  const isFullscreen = useIsFullscreen();
  useWakeLock();
  useFullscreenOnFirstGesture();
  const [showTurns, setShowTurns] = usePersistedState<boolean>(
    "navis.board.showTurns",
    { encode: String, decode: (value) => value !== "false" }
  );
  const [layout, setLayout] = useCombatLayout("board");
  const controls = () => props.controlRef.current?.controls;
  const [isLeaving, setIsLeaving] = React.useState(false);
  React.useEffect(() => {
    // rangée d'elle-même : un clic plus tard ne doit pas quitter la partie
    if (!isAwake) setIsLeaving(false);
  }, [isAwake]);
  const leave = (action: () => void) => () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(console.error);
    }
    action();
  };

  return (
    <>
      {map && showTurns ? (
        <Top data-layout={layout}>
          <CombatStrip map={map} size="large" layout={layout} />
        </Top>
      ) : null}
      {isLeaving ? (
        <Bar isShown={isAwake} role="toolbar" aria-label="Quitter le plateau">
          {props.onLeave ? (
            <BarButton onClick={leave(props.onLeave)}>
              <Icon.Users boxSize="16px" />
              Changer d'écran
            </BarButton>
          ) : null}
          <BarButton onClick={leave(goToTables)}>
            <Icon.Compass boxSize="16px" />
            Changer de table
          </BarButton>
          <BarButton onClick={leave(props.onLogout)}>
            <Icon.LogOut boxSize="16px" />
            Se déconnecter
          </BarButton>
          <BarButton
            onClick={() => setIsLeaving(false)}
            aria-label="Rester sur le plateau"
            title="Rester sur le plateau"
            autoFocus
          >
            <Icon.X boxSize="16px" />
          </BarButton>
        </Bar>
      ) : (
        <Bar isShown={isAwake} role="toolbar" aria-label="Plateau">
          {document.fullscreenEnabled ? (
            <BarButton
              onClick={() => {
                const change = isFullscreen
                  ? document.exitFullscreen()
                  : document.documentElement.requestFullscreen();
                change.catch(console.error);
              }}
            >
              <Icon.Maximize boxSize="16px" />
              {isFullscreen ? "Quitter le plein écran" : "Plein écran"}
            </BarButton>
          ) : null}
          {map ? (
            <>
              <BarButton onClick={() => controls()?.center()}>
                <Icon.Compass boxSize="16px" />
                Centrer
              </BarButton>
              <BarButton
                onClick={() => controls()?.zoomOut()}
                aria-label="Dézoomer"
                title="Dézoomer"
              >
                <Icon.ZoomOut boxSize="16px" />
              </BarButton>
              <BarButton
                onClick={() => controls()?.zoomIn()}
                aria-label="Zoomer"
                title="Zoomer"
              >
                <Icon.ZoomIn boxSize="16px" />
              </BarButton>
            </>
          ) : null}
          {map?.combat.isActive ? (
            <BarButton
              aria-pressed={showTurns}
              onClick={() => setShowTurns((value) => !value)}
            >
              <Icon.Swords boxSize="16px" />
              Ordre du tour
            </BarButton>
          ) : null}
          {map?.combat.isActive && showTurns ? (
            <BarButton
              onClick={() => setLayout(layout === "list" ? "strip" : "list")}
            >
              {layout === "list" ? (
                <Icon.Columns boxSize="16px" />
              ) : (
                <Icon.List boxSize="16px" />
              )}
              {layout === "list" ? "En bande" : "En liste"}
            </BarButton>
          ) : null}
          <LocalSoundButton />
          <SoundBoundary>
            <Heard>
              <HeardLine screen="board" />
            </Heard>
          </SoundBoundary>
          <BarButton onClick={() => setIsLeaving(true)}>
            <Icon.LogOut boxSize="16px" />
            Quitter
          </BarButton>
        </Bar>
      )}
    </>
  );
};
