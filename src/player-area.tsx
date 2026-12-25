import * as React from "react";
import useAsyncEffect from "@n1ru4l/use-async-effect";
import { ReactRelayContext, useMutation, useQuery } from "relay-hooks";
import graphql from "babel-plugin-relay/macro";
import styled from "@emotion/styled/macro";
import { Toolbar } from "./toolbar";
import * as Icon from "./feather-icons";
import { SplashScreen } from "./splash-screen";
import { AuthenticationScreen } from "./authentication-screen";
import { buildApiUrl } from "./public-url";
import { AuthenticatedAppShell } from "./authenticated-app-shell";
import { useSocket } from "./socket";
import { MapView, MapControlInterface } from "./map-view";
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
import { useRandomBackground } from "./hooks/use-random-background";
import { CombatTracker } from "./dm-area/combat/combat-tracker";

const ToolbarContainer = styled.div`
  position: absolute;
  display: flex;
  justify-content: center;
  pointer-events: none;
  user-select: none;
  bottom: 20px;
  left: 50%;
  transform: translateX(-50%);
  white-space: nowrap;
`;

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
      ...combatTracker_MapFragment
    }
  }
`;

const MapPingMutation = graphql`
  mutation playerArea_MapPingMutation($input: MapPingInput!) {
    mapPing(input: $input)
  }
`;

const PlayerMap = ({
  fetch,
  socket,
  isMapOnly,
  onLogout,
}: {
  fetch: typeof window.fetch;
  socket: ReturnType<typeof useSocket>;
  isMapOnly: boolean;
  onLogout: () => void;
}) => {
  const currentMap = useQuery<playerArea_PlayerMap_ActiveMapQuery>(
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

  const [showItems, setShowItems] = React.useState(true);

  const [wikiAddress, setWikiAddress] = React.useState<string | null>(null);
  React.useEffect(() => {
    let isCurrent = true;
    fetch("/outline/address")
      .then((response) => response.json())
      .then((body) => {
        if (isCurrent) setWikiAddress(body.data?.url ?? null);
      })
      // sans adresse, le bouton reste simplement absent
      .catch(console.error);
    return () => {
      isCurrent = false;
    };
  }, [fetch]);

  return (
    <>
      <div
        style={{
          background: currentMap.data?.activeMap
            ? "#0b0b0c"
            : `url("${randomBackground}") center/cover no-repeat #0b0b0c`,
          height: "100vh",
        }}
      >
        <FlatContextProvider
          value={[
            [
              MarkAreaToolContext.Provider,
              {
                value: {
                  onMarkArea: ([x, y]) => {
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
                activeTool={PlayerMapTool}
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
        {currentMap.data?.activeMap ? (
          <CombatTracker map={currentMap.data.activeMap} isEditable={false} />
        ) : null}
      </div>
      {!showSplashScreen ? (
        isMapOnly ? null : (
          <>
            <ToolbarContainer>
              <Toolbar horizontal transparent>
                <Toolbar.Logo
                  cursor="pointer"
                  role="button"
                  title={showItems ? "Replier la barre" : "Déplier la barre"}
                  onClick={() => setShowItems((showItems) => !showItems)}
                >
                  {showItems ? (
                    <Icon.ChevronDown boxSize="16px" />
                  ) : (
                    <Icon.ChevronUp boxSize="16px" />
                  )}
                </Toolbar.Logo>
                {showItems ? (
                  <Toolbar.Group>
                    <Toolbar.Item>
                      <Toolbar.Button
                        onClick={() => {
                          controlRef.current?.controls.center();
                        }}
                        onTouchStart={(ev) => {
                          ev.preventDefault();
                          controlRef.current?.controls.center();
                        }}
                      >
                        <Icon.Compass boxSize="16px" />
                        <Icon.Label>Centrer</Icon.Label>
                      </Toolbar.Button>
                    </Toolbar.Item>
                    <Toolbar.Item>
                      <Toolbar.LongPressButton
                        onClick={() => {
                          controlRef.current?.controls.zoomIn();
                        }}
                        onLongPress={() => {
                          const interval = setInterval(() => {
                            controlRef.current?.controls.zoomIn();
                          }, 100);
                          return () => clearInterval(interval);
                        }}
                      >
                        <Icon.ZoomIn boxSize="16px" />
                        <Icon.Label>Zoom +</Icon.Label>
                      </Toolbar.LongPressButton>
                    </Toolbar.Item>
                    <Toolbar.Item>
                      <Toolbar.LongPressButton
                        onClick={() => {
                          controlRef.current?.controls.zoomOut();
                        }}
                        onLongPress={() => {
                          const interval = setInterval(() => {
                            controlRef.current?.controls.zoomOut();
                          }, 100);
                          return () => clearInterval(interval);
                        }}
                      >
                        <Icon.ZoomOut boxSize="16px" />
                        <Icon.Label>Zoom −</Icon.Label>
                      </Toolbar.LongPressButton>
                    </Toolbar.Item>
                    {wikiAddress ? (
                      <Toolbar.Item>
                        <Toolbar.Button
                          title="Ouvrir le wiki dans un nouvel onglet"
                          onClick={() => {
                            window.open(wikiAddress, "_blank", "noopener");
                          }}
                        >
                          <Icon.Book boxSize="16px" />
                          <Icon.Label>Wiki</Icon.Label>
                        </Toolbar.Button>
                      </Toolbar.Item>
                    ) : null}
                    <Toolbar.Item>
                      <Toolbar.Button
                        onClick={() => {
                          window.location.href = "/mj";
                        }}
                      >
                        <Icon.Shield boxSize="16px" />
                        <Icon.Label>Mode MJ</Icon.Label>
                      </Toolbar.Button>
                    </Toolbar.Item>
                    <Toolbar.Item>
                      <Toolbar.Button onClick={onLogout}>
                        <Icon.LogOut boxSize="16px" />
                        <Icon.Label>Quitter</Icon.Label>
                      </Toolbar.Button>
                    </Toolbar.Item>
                  </Toolbar.Group>
                ) : null}
              </Toolbar>
            </ToolbarContainer>
          </>
        )
      ) : (
        <AbsoluteFullscreenContainer>
          <SplashScreen
            text="En attente d'une carte..."
            tagline="Plateau des Joueurs"
          />
        </AbsoluteFullscreenContainer>
      )}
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
  isMapOnly: boolean;
  onLogout: () => void;
}> = (props) => {
  const socket = useSocket();

  return (
    <AuthenticatedAppShell
      password={props.pcPassword}
      socket={socket}
      isMapOnly={props.isMapOnly}
      role="Player"
    >
      <PlayerMap
        fetch={props.localFetch}
        socket={socket}
        isMapOnly={props.isMapOnly}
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
    return <SplashScreen text="Chargement..." tagline="Plateau des Joueurs" />;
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

  if (mode === "READY") {
    return (
      <AuthenticatedContent
        localFetch={localFetch}
        pcPassword={usedPassword}
        isMapOnly={props.isMapOnly}
        onLogout={() => {
          setPcPassword("");
          setMode("AUTHENTICATE");
        }}
      />
    );
  }

  throw new Error("Invalid mode.");
};
