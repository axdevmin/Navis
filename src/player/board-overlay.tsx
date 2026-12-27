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
 * sur la table : au repos, rien d'autre que la carte ne doit s'y trouver, pas
 * même le curseur.
 */
const useIsAwake = () => {
  const [isAwake, setIsAwake] = React.useState(true);
  React.useEffect(() => {
    let timer = 0;
    const wake = () => {
      setIsAwake(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIsAwake(false), IDLE_MS);
    };
    wake();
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
  transform: translate(-50%, ${(p) => (p.isShown ? 0 : "12px")});
  opacity: ${(p) => (p.isShown ? 1 : 0)};
  visibility: ${(p) => (p.isShown ? "visible" : "hidden")};
  transition: opacity ${ds.transitions.slow}, transform ${ds.transitions.slow},
    visibility ${ds.transitions.slow};

  &:focus-within {
    transform: translate(-50%, 0);
    opacity: 1;
    visibility: visible;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`;

const BarButton = styled.button`
  ${controlBase}
  height: 40px;

  &[aria-pressed="true"] {
    color: ${ds.colors.textPrimary};
    background: ${ds.colors.selected};
  }
`;

/** Écran projeté sur la table : la carte, l'ordre du tour, et rien d'autre. */
export const BoardOverlay = (props: {
  map: boardOverlay_MapFragment$key | null;
  controlRef: React.MutableRefObject<MapControlInterface | null>;
  onLeave: (() => void) | null;
}): React.ReactElement => {
  const map = useFragment(BoardOverlayMapFragment, props.map);
  const isAwake = useIsAwake();
  const isFullscreen = useIsFullscreen();
  useWakeLock();
  const [showTurns, setShowTurns] = usePersistedState<boolean>(
    "navis.board.showTurns",
    { encode: String, decode: (value) => value !== "false" }
  );
  const [layout, setLayout] = useCombatLayout("board");
  const controls = () => props.controlRef.current?.controls;

  return (
    <>
      {map && showTurns ? (
        <Top data-layout={layout}>
          <CombatStrip map={map} size="large" layout={layout} />
        </Top>
      ) : null}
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
        {props.onLeave ? (
          <BarButton onClick={props.onLeave}>
            <Icon.LogOut boxSize="16px" />
            Changer d'écran
          </BarButton>
        ) : null}
      </Bar>
    </>
  );
};
