import * as React from "react";
import useAsyncEffect from "@n1ru4l/use-async-effect";
import { ReactRelayContext, useMutation } from "relay-hooks";
import { useLiveQuery } from "./hooks/use-live-query";
import graphql from "babel-plugin-relay/macro";
import styled from "@emotion/styled/macro";
import { SplashScreen } from "./splash-screen";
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
import { useRandomBackground } from "./hooks/use-random-background";

const AbsoluteFullscreenContainer = styled.div`
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
`;

const PlayerMap_ActiveMapQuery = graphql`
  query playerArea_PlayerMap_ActiveMapQuery @live {
    activeMap {
      id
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
  const showSplashScreen = mapId === null;

  const randomBackground = useRandomBackground();
  const controlRef = React.useRef<MapControlInterface | null>(null);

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
        currentMap.retry();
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
      <div
        style={{
          background: currentMap.data?.activeMap
            ? "#0b0b0c"
            : `url("${randomBackground}") center/cover no-repeat #0b0b0c`,
          height: "100vh",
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
              />
            </React.Suspense>
          ) : null}
        </FlatContextProvider>
      </div>
      {showSplashScreen ? (
        <AbsoluteFullscreenContainer>
          <SplashScreen
            text="En attente d'une carte"
            tagline={props.mode === "board" ? "Plateau" : "Table des joueurs"}
          />
        </AbsoluteFullscreenContainer>
      ) : null}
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
    return <SplashScreen text="Chargement..." tagline="Table des joueurs" />;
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
