import * as React from "react";
import useAsyncEffect from "@n1ru4l/use-async-effect";
import { ReactRelayContext, useMutation } from "relay-hooks";
import { useLiveQuery } from "./hooks/use-live-query";
import graphql from "babel-plugin-relay/macro";
import styled from "@emotion/styled/macro";
import { keyframes } from "@emotion/react";
import { EMBLEM_TOP, SplashScreen } from "./splash-screen";
import { AuthenticationScreen } from "./authentication-screen";
import { buildApiUrl } from "./public-url";
import { AuthenticatedAppShell } from "./authenticated-app-shell";
import { useSocket } from "./socket";
import { MapControlInterface } from "./map-view";
import { usePersistedState } from "./hooks/use-persisted-state";
import { PlayerMapTool } from "./map-tools/player-map-tool";
import {
  ComponentWithPropsTuple,
  FlatContextProvider,
} from "./flat-context-provider";
import { MarkAreaToolContext } from "./map-tools/mark-area-map-tool";
import { playerArea_PlayerMap_ActiveMapQuery } from "./__generated__/playerArea_PlayerMap_ActiveMapQuery.graphql";
import { playerArea_MapPingMutation } from "./__generated__/playerArea_MapPingMutation.graphql";
import { UpdateTokenContext } from "./update-token-context";
import { LazyLoadedMapView } from "./lazy-loaded-map-view";
import { MarkAreaMapTool } from "./map-tools/mark-area-map-tool";
import { BoardOverlay } from "./player/board-overlay";
import { PlayerHud } from "./player/player-hud";
import { JoinScreen } from "./player/join-screen";
import { WelcomeScreen } from "./player/welcome-screen";
import { ViewMode, useViewMode } from "./player/view-mode";
import * as userSession from "./chat/user-session";
import { SoundBoundary } from "./sound/sound-boundary";
import { SoundOutput } from "./sound/sound-output";
import { WaitingScreen } from "./player/waiting-screen";
import { ds } from "./design-system";

const openTo = (radius: string) => keyframes`
  from { clip-path: circle(0px at 50% ${EMBLEM_TOP}); }
  to { clip-path: circle(${radius} at 50% ${EMBLEM_TOP}); }
`;
const openRim = openTo("calc(76% + 14px)");
const openMap = openTo("76%");
const OPENING = "1.1s cubic-bezier(0.7, 0, 0.2, 1)";

/** Mince bord de laiton autour de la carte qui s'ouvre. */
const Rim = styled.div`
  position: absolute;
  inset: 0;
  background: ${ds.colors.accent};
  animation: ${openRim} ${OPENING} both;
`;

/**
 * La carte reste cachée jusqu'à ce qu'elle soit complète, puis s'ouvre en
 * cercle depuis l'emblème de l'écran de chargement ou d'attente.
 */
const MapStage = styled.div`
  position: relative;
  height: 100vh;

  &[data-state="loading"] {
    clip-path: circle(0 at 50% ${EMBLEM_TOP});
  }

  &[data-state="opening"] {
    animation: ${openMap} ${OPENING} both;
  }
`;

const PlayerMap_ActiveMapQuery = graphql`
  query playerArea_PlayerMap_ActiveMapQuery @live {
    activeMap {
      id
      mediaType
      ...mapView_MapFragment
      ...boardOverlay_MapFragment
      ...playerHud_MapFragment
      ...soundOutput_MapFragment
    }
  }
`;

const MapPingMutation = graphql`
  mutation playerArea_MapPingMutation($input: MapPingInput!) {
    mapPing(input: $input)
  }
`;

/** Ce qui s'affiche tant que la carte n'est pas ouverte. */
const Cover = (props: {
  /** On sait si une carte est diffusée. */
  hasLoaded: boolean;
  state: "none" | "loading" | "opening";
  mode: ViewMode;
  fetch: typeof window.fetch;
}) => {
  // la carte qui arrive après une attente s'ouvre sur l'écran d'attente
  const [hasWaited, setHasWaited] = React.useState(false);
  const isWaiting = props.hasLoaded && props.state === "none";
  React.useEffect(() => {
    if (isWaiting) setHasWaited(true);
  }, [isWaiting]);

  if (isWaiting || hasWaited) {
    return (
      <WaitingScreen
        mode={props.mode}
        fetch={props.fetch}
        isArriving={props.state !== "none"}
      />
    );
  }
  return (
    <SplashScreen
      text={props.hasLoaded ? "Ouverture de la carte" : undefined}
      needle={props.state === "opening" ? "north" : "search"}
    />
  );
};

/** Où en est la carte diffusée : absente, en chargement, qui s'ouvre, ouverte. */
const useMapOpening = (
  map: { readonly id: string; readonly mediaType: string } | null,
  controlRef: React.MutableRefObject<MapControlInterface | null>
) => {
  const mapId = map?.id ?? null;
  const [loadedMapId, setLoadedMapId] = React.useState<string | null>(null);
  const [readyMapId, setReadyMapId] = React.useState<string | null>(null);
  const [openMapId, setOpenMapId] = React.useState<string | null>(null);
  const latestMapId = React.useRef(mapId);
  latestMapId.current = mapId;

  // carte arrêtée : relancée, elle s'ouvrira de nouveau
  React.useEffect(() => {
    if (mapId !== null) return;
    setLoadedMapId(null);
    setReadyMapId(null);
    setOpenMapId(null);
  }, [mapId]);

  // Chargée ne veut pas dire dessinée : la scène se prépare encore. Ouverte
  // trop tôt, elle montrerait un rond noir.
  React.useEffect(() => {
    if (mapId === null || loadedMapId !== mapId) return;
    let drawnFrames = 0;
    let frame = 0;
    const step = () => {
      if (controlRef.current) drawnFrames++;
      if (drawnFrames > 3) setReadyMapId(mapId);
      else frame = window.requestAnimationFrame(step);
    };
    frame = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frame);
  }, [mapId, loadedMapId, controlRef]);

  const isReady =
    // une vidéo YouTube ne dit pas quand elle est prête
    mapId !== null && (readyMapId === mapId || map?.mediaType === "video_url");
  const state: "none" | "loading" | "opening" | "open" =
    mapId === null
      ? "none"
      : openMapId === mapId
      ? "open"
      : isReady
      ? "opening"
      : "loading";

  return {
    state,
    onReady: React.useCallback(() => setLoadedMapId(latestMapId.current), []),
    onOpened: () => setOpenMapId(mapId),
  };
};

const PlayerMap = (props: {
  fetch: typeof window.fetch;
  socket: ReturnType<typeof useSocket>;
  mode: ViewMode;
  /** Revenir au choix « plateau ou joueur » ; absent si l'adresse l'impose. */
  onLeave: (() => void) | null;
  onLogout: () => void;
}) => {
  const { fetch, socket } = props;
  const currentMap = useLiveQuery<playerArea_PlayerMap_ActiveMapQuery>(
    PlayerMap_ActiveMapQuery
  );
  const [mapPing] = useMutation<playerArea_MapPingMutation>(MapPingMutation);

  const mapId = currentMap?.data?.activeMap?.id ?? null;
  const controlRef = React.useRef<MapControlInterface | null>(null);
  const opening = useMapOpening(currentMap.data?.activeMap ?? null, controlRef);

  React.useEffect(() => {
    const contextmenuListener = (ev: Event) => {
      ev.preventDefault();
    };
    window.addEventListener("contextmenu", contextmenuListener);
    return () => {
      window.removeEventListener("contextmenu", contextmenuListener);
    };
  }, []);

  React.useEffect(() => {
    const listener = () => {
      if (document.hidden === false) {
        // depuis ce qu'on a déjà : sinon la carte se ferme et se rouvre à
        // chaque retour sur l'onglet, ou téléphone déverrouillé
        currentMap.retry(undefined, { fetchPolicy: "store-and-network" });
      }
    };

    window.document.addEventListener("visibilitychange", listener, false);

    return () =>
      window.document.removeEventListener("visibilitychange", listener, false);
  }, []);

  const updateToken = React.useCallback(
    ({ id, ...updates }) => {
      if (currentMap.data?.activeMap) {
        fetch(`/map/${currentMap.data.activeMap.id}/token/${id}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ...updates,
            socketId: socket.id,
          }),
        });
      }
    },
    [currentMap, fetch]
  );

  const [isPointing, setIsPointing] = React.useState(false);

  return (
    <>
      {opening.state === "open" ? null : (
        <Cover
          hasLoaded={currentMap.data !== null && currentMap.data !== undefined}
          state={opening.state}
          mode={props.mode}
          fetch={fetch}
        />
      )}
      {opening.state === "opening" ? <Rim /> : null}
      <MapStage
        data-state={opening.state}
        onAnimationEnd={(ev) => {
          if (ev.target === ev.currentTarget) opening.onOpened();
        }}
        style={{
          background: mapId ? ds.colors.bg : undefined,
          cursor: isPointing ? "crosshair" : undefined,
        }}
      >
        <FlatContextProvider
          value={[
            [
              MarkAreaToolContext.Provider,
              {
                value: {
                  onMarkArea: ([x, y]) => {
                    setIsPointing(false);
                    if (currentMap.data?.activeMap) {
                      mapPing({
                        variables: {
                          input: {
                            mapId: currentMap.data.activeMap.id,
                            x,
                            y,
                          },
                        },
                      });
                    }
                  },
                },
              },
            ] as ComponentWithPropsTuple<
              React.ComponentProps<typeof MarkAreaToolContext.Provider>
            >,
            [
              UpdateTokenContext.Provider,
              {
                value: (id, { x, y }) => updateToken({ id, x, y }),
              },
            ] as ComponentWithPropsTuple<
              React.ComponentProps<typeof UpdateTokenContext.Provider>
            >,
          ]}
        >
          {currentMap.data?.activeMap ? (
            <React.Suspense fallback={null}>
              <LazyLoadedMapView
                map={currentMap.data.activeMap}
                activeTool={isPointing ? MarkAreaMapTool : PlayerMapTool}
                controlRef={controlRef}
                sharedContexts={[
                  MarkAreaToolContext,
                  ReactRelayContext,
                  UpdateTokenContext,
                ]}
                fogOpacity={1}
                onReady={opening.onReady}
              />
            </React.Suspense>
          ) : null}
        </FlatContextProvider>
      </MapStage>
      {props.mode === "board" ? (
        <BoardOverlay
          map={currentMap.data?.activeMap ?? null}
          controlRef={controlRef}
          onLeave={props.onLeave}
        />
      ) : (
        <PlayerHud
          map={currentMap.data?.activeMap ?? null}
          controlRef={controlRef}
          fetch={fetch}
          isPointing={isPointing}
          setIsPointing={setIsPointing}
          onLeave={props.onLeave}
          onLogout={props.onLogout}
        />
      )}
      <SoundBoundary>
        <SoundOutput
          screen={props.mode}
          map={currentMap.data?.activeMap ?? null}
        />
      </SoundBoundary>
    </>
  );
};

const usePcPassword = () =>
  usePersistedState<string>("pcPassword", {
    encode: (value) => JSON.stringify(value),
    decode: (rawValue) => {
      if (typeof rawValue === "string") {
        try {
          const parsedValue = JSON.parse(rawValue);
          if (typeof parsedValue === "string") {
            return parsedValue;
          }
        } catch (e) {}
      }
      return "";
    },
  });

const AuthenticatedContent: React.FC<{
  pcPassword: string;
  localFetch: typeof fetch;
  mode: ViewMode;
  /** Demander son nom et son personnage avant d'entrer. */
  askWho: boolean;
  onLeave: (() => void) | null;
  onLogout: () => void;
}> = (props) => {
  const socket = useSocket();

  return (
    <AuthenticatedAppShell
      password={props.pcPassword}
      socket={socket}
      isMapOnly={props.mode === "board"}
      role="Player"
      renderGate={
        props.askWho
          ? (enter) => (
              <JoinScreen
                submitLabel="Rejoindre la table"
                cancelLabel="Retour"
                onCancel={() => props.onLeave?.()}
                onJoin={(answer) => {
                  const id =
                    userSession.getUser()?.id ?? userSession.createUserId();
                  userSession.saveUser({ id, ...answer });
                  enter();
                }}
              />
            )
          : null
      }
    >
      <PlayerMap
        fetch={props.localFetch}
        socket={socket}
        mode={props.mode}
        onLeave={props.onLeave}
        onLogout={props.onLogout}
      />
    </AuthenticatedAppShell>
  );
};

export const PlayerArea: React.FC<{
  password: string | null;
  isMapOnly: boolean;
}> = (props) => {
  const [pcPassword, setPcPassword] = usePcPassword();
  const initialPcPassword = React.useRef(pcPassword);
  let usedPassword = pcPassword;
  // the password in the query parameters has priority.
  if (pcPassword === initialPcPassword.current && props.password) {
    usedPassword = props.password;
  }

  const [mode, setMode] = React.useState("LOADING");
  const [savedViewMode, setViewMode] = useViewMode();
  // « ?map_only » : lien direct vers le plateau (projecteur, box Android)
  const viewMode = props.isMapOnly ? "board" : savedViewMode;
  // Après un choix fait à l'instant on demande qui joue ; en rechargeant la
  // page on retrouve directement son personnage.
  const [hasJustChosen, setHasJustChosen] = React.useState(false);

  const localFetch = React.useCallback(
    (input, init = {}) => {
      return fetch(buildApiUrl(input), {
        ...init,
        headers: {
          Authorization: usedPassword ? `Bearer ${usedPassword}` : undefined,
          ...init.headers,
        },
      }).then((res) => {
        if (res.status === 401) {
          console.error("Unauthenticated access.");
          setMode("AUTHENTICATE");
        }
        return res;
      });
    },
    [usedPassword]
  );

  useAsyncEffect(
    function* () {
      const result: any = yield localFetch("/auth").then((res) => res.json());
      if (!result.data.role) {
        setMode("AUTHENTICATE");
        return;
      }
      setMode("READY");
    },
    [localFetch]
  );

  if (mode === "LOADING") {
    return <SplashScreen />;
  }

  if (mode === "AUTHENTICATE") {
    return (
      <AuthenticationScreen
        requiredRole="PC"
        fetch={localFetch}
        onAuthenticate={(password) => {
          setPcPassword(password);
        }}
      />
    );
  }

  if (mode === "READY" && viewMode === null) {
    return (
      <WelcomeScreen
        onChoose={(nextMode) => {
          setHasJustChosen(true);
          setViewMode(nextMode);
        }}
      />
    );
  }

  if (mode === "READY" && viewMode !== null) {
    return (
      <AuthenticatedContent
        // changer de mode repart d'une connexion neuve : le serveur ne doit
        // pas garder un joueur parti ou un plateau éteint
        key={viewMode}
        localFetch={localFetch}
        pcPassword={usedPassword}
        mode={viewMode}
        askWho={
          viewMode === "player" &&
          (hasJustChosen || userSession.getUser() === null)
        }
        onLeave={props.isMapOnly ? null : () => setViewMode(null)}
        onLogout={() => {
          setViewMode(null);
          setPcPassword("");
          setMode("AUTHENTICATE");
        }}
      />
    );
  }

  throw new Error("Invalid mode.");
};
