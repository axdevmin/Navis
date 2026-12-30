import "./offscreen-canvas-polyfill";
import * as React from "react";
import styled from "@emotion/styled/macro";
import { Box, Center, Heading, Text } from "@chakra-ui/react";
import { loose } from "../chakra-loose";

const BoxLoose = loose(Box);
const CenterLoose = loose(Center);
const HeadingLoose = loose(Heading);
const TextLoose = loose(Text);
import { commitMutation } from "relay-runtime";
import { useRelayEnvironment } from "relay-hooks";
import { useLiveQuery } from "../hooks/use-live-query";
import graphql from "babel-plugin-relay/macro";
import { SelectMapModal } from "./select-map-modal";
import { ImportFileModal } from "./import-file-modal";
import { useSocket } from "../socket";
import { buildApiUrl } from "../public-url";
import { AuthenticationScreen } from "../authentication-screen";
import { ConnectionLostScreen, SplashScreen } from "../splash-screen";
import { FetchContext } from "./fetch-context";
import { ISendRequestTask, sendRequest } from "../http-request";
import { AuthenticatedAppShell } from "../authenticated-app-shell";
import { AccessTokenProvider } from "../hooks/use-access-token";
import { usePersistedState } from "../hooks/use-persisted-state";
import { getTableKey } from "../table";
import { Pass, TableAccess, useTableAccess } from "../table-access";
import { TableExits } from "../table-exits";
import { DmMap, SendLiveMapResult } from "./dm-map";
import { Socket } from "socket.io-client";
import { MapTokenEntity } from "../map-typings";
import { isFileDrag } from "../hooks/use-drop-zone";
import { LIBRARY_DRAG_TYPE, TokenPreset } from "./token-library";
import {
  LIBRARY_CHARACTER_DRAG_TYPE,
  LibraryCharacterDragPayload,
  getLibraryTokenType,
} from "./library/library-character-drag-type";
import { SoundBoundary } from "../sound/sound-boundary";
import { DmSoundOutput } from "./sound/dm-sound-output";
import { SoundSuggestion } from "./sound/sound-suggestion";
import {
  SessionRecorderProvider,
  useSessionRecorder,
} from "./session-recorder/session-recorder-context";
import { useRandomBackground } from "../hooks/use-random-background";
import { MapControlInterface } from "../map-view";
import { useTokenImageUpload } from "./token-image-upload";
import { dmAreaTokenAddManyMutation } from "./__generated__/dmAreaTokenAddManyMutation.graphql";
import { dmArea_MapQuery } from "./__generated__/dmArea_MapQuery.graphql";
import { ErrorBoundary } from "../error-boundary";
import { ProjectedVision } from "./projected-vision";

const useLoadedMapId = () =>
  usePersistedState<string | null>(getTableKey("loadedMapId"), {
    encode: (value) => JSON.stringify(value),
    decode: (rawValue) => {
      if (typeof rawValue === "string") {
        try {
          const parsedValue = JSON.parse(rawValue);
          if (typeof parsedValue === "string") {
            return parsedValue;
          }
          // eslint-disable-next-line no-empty
        } catch (e) {}
      }

      return null;
    },
  });

type Mode =
  | {
      title: "LOADING";
      data: null;
    }
  | {
      title: "SHOW_MAP_LIBRARY";
    }
  | {
      title: "EDIT_MAP";
    };

const createInitialMode = (): Mode => ({
  title: "LOADING",
  data: null,
});

type TokenPartial = Omit<Partial<MapTokenEntity>, "id">;

const LoadedMapDiv = styled.div`
  display: flex;
  height: 100vh;
  /* sur téléphone, la barre d'adresse va et vient */
  height: 100dvh;
  background-color: black;
`;

const DmAreaTokenAddManyMutation = graphql`
  mutation dmAreaTokenAddManyMutation($input: MapTokenAddManyInput!) {
    mapTokenAddMany(input: $input)
  }
`;

const DmArea_MapQuery = graphql`
  query dmArea_MapQuery($loadedMapId: ID!, $noMap: Boolean!) @live {
    map(id: $loadedMapId) @skip(if: $noMap) {
      id
      ...dmMap_DMMapFragment
    }
    activeMap {
      id
    }
  }
`;

const Content = ({
  socket,
  token,
  onLogout,
}: {
  socket: Socket;
  token: string;
  onLogout: () => void;
}): React.ReactElement => {
  const [loadedMapId, setLoadedMapId] = useLoadedMapId();
  /** Carte lancée en direct : son brouillard vient de partir en entier. */
  const [launched, setLaunched] = React.useState<{ mapId: string } | null>(
    null
  );
  const loadMap = (mapId: string) => {
    setLaunched(null);
    setMode({ title: "EDIT_MAP" });
    setLoadedMapId(mapId);
  };
  const onLaunched = (mapId: string) => {
    setLaunched({ mapId });
    setMode({ title: "EDIT_MAP" });
    setLoadedMapId(mapId);
  };
  const randomBackground = useRandomBackground();

  const dmAreaResponse = useLiveQuery<dmArea_MapQuery>(DmArea_MapQuery, {
    loadedMapId: loadedMapId ?? "",
    noMap: loadedMapId === null,
  });

  React.useEffect(() => {
    if (loadedMapId === null && dmAreaResponse.data?.activeMap) {
      setLoadedMapId(dmAreaResponse.data.activeMap.id);
    }
  }, [dmAreaResponse.data?.activeMap?.id, loadedMapId]);

  // EDIT_MAP, SHOW_MAP_LIBRARY
  const [mode, setMode] = React.useState<Mode>(createInitialMode);

  const localFetch = React.useCallback(
    (input, init = {}) => {
      return fetch(buildApiUrl(input), {
        ...init,
        headers: {
          Authorization: token ? `Bearer ${token}` : undefined,
          ...init.headers,
        },
      }).then((res) => {
        if (res.status === 401) {
          console.error("Unauthenticated access.");
          throw new Error("Unauthenticated access.");
        }
        return res;
      });
    },
    [token]
  );

  const updateToken = React.useCallback(
    (id: string, updates: TokenPartial) => {
      localFetch(`/map/${loadedMapId}/token/${id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ...updates, socketId: socket.id }),
      });
    },
    [loadedMapId, localFetch, socket.id]
  );

  const sendLiveMapTaskRef = React.useRef<null | ISendRequestTask>(null);
  const sendLiveMap = React.useCallback(
    async (
      canvas: HTMLCanvasElement,
      // le brouillard d'une carte que les joueurs ne voient plus ne doit pas
      // la leur remontrer
      { onlyIfProjected } = { onlyIfProjected: false }
    ): Promise<SendLiveMapResult> => {
      const loadedMapId = dmAreaResponse.data?.map?.id;

      if (!loadedMapId) {
        return "error";
      }

      sendLiveMapTaskRef.current?.abort();
      const blob = await new Promise<Blob | null>((res) => {
        canvas.toBlob(res);
      });
      if (!blob) {
        return "error";
      }

      const formData = new FormData();
      formData.append(
        "image",
        new File([blob], "fog.live.png", { type: "image/png" })
      );

      const task = sendRequest({
        url: buildApiUrl(
          `/map/${loadedMapId}/send${onlyIfProjected ? "?onlyIfProjected" : ""}`
        ),
        method: "POST",
        body: formData,
        headers: {
          Authorization: token ? `Bearer ${token}` : null,
        },
      });
      sendLiveMapTaskRef.current = task;
      const result = await task.done;
      return result.type === "success"
        ? "success"
        : result.type === "abort"
        ? "aborted"
        : "error";
    },
    [dmAreaResponse.data?.map?.id, token]
  );

  const sendProgressFogTaskRef = React.useRef<null | ISendRequestTask>(null);
  const saveFogProgress = React.useCallback(
    async (canvas: HTMLCanvasElement): Promise<SendLiveMapResult> => {
      const loadedMapId = dmAreaResponse.data?.map?.id;

      if (!loadedMapId) {
        return "error";
      }

      // Seule la sauvegarde précédente du brouillard est annulée : annuler ici
      // l'envoi aux joueurs (comme avant) faisait perdre un « Envoyer » si le
      // MJ redessinait juste après.
      sendProgressFogTaskRef.current?.abort();
      const blob = await new Promise<Blob | null>((res) => {
        canvas.toBlob(res);
      });
      if (!blob) {
        return "error";
      }

      const formData = new FormData();
      formData.append(
        "image",
        new File([blob], "fog.png", { type: "image/png" })
      );

      const task = sendRequest({
        url: buildApiUrl(`/map/${loadedMapId}/fog`),
        method: "POST",
        body: formData,
        headers: {
          Authorization: token ? `Bearer ${token}` : null,
        },
      });
      sendProgressFogTaskRef.current = task;
      const result = await task.done;
      return result.type === "success"
        ? "success"
        : result.type === "abort"
        ? "aborted"
        : "error";
    },
    [dmAreaResponse.data?.map?.id, token]
  );

  const hideMap = React.useCallback(async () => {
    await localFetch("/active-map", {
      method: "POST",
      body: JSON.stringify({
        mapId: null,
      }),
      headers: {
        "Content-Type": "application/json",
      },
    });
  }, [localFetch]);

  const showMapModal = React.useCallback(() => {
    setMode({ title: "SHOW_MAP_LIBRARY" });
  }, []);

  const [importModalFile, setImportModalFile] = React.useState<null | File>(
    null
  );

  const controlRef = React.useRef<MapControlInterface | null>(null);

  const dragRef = React.useRef(0);
  const [isDraggingFile, setIsDraggingFile] = React.useState(false);

  const objectUrlCleanupRef = React.useRef<null | (() => void)>(null);
  React.useEffect(
    () => () => {
      objectUrlCleanupRef.current?.();
    },
    []
  );
  const [cropperNode, selectFile] = useTokenImageUpload();
  const relayEnvironment = useRelayEnvironment();
  const projectedMapId = dmAreaResponse.data?.activeMap?.id ?? null;

  return (
    <ErrorBoundary>
      <FetchContext.Provider value={localFetch}>
        {/* jamais en même temps que la carte ouverte : deux requêtes sur la
            même carte lui donneraient un instant des tokens incomplets */}
        {projectedMapId !== null &&
        dmAreaResponse.data?.map?.id !== projectedMapId &&
        loadedMapId !== projectedMapId ? (
          <ErrorBoundary key={projectedMapId} fallback={null}>
            <ProjectedVision mapId={projectedMapId} />
          </ErrorBoundary>
        ) : null}
        {!dmAreaResponse.data && !dmAreaResponse.error ? (
          <SplashScreen />
        ) : !dmAreaResponse.data?.map ? (
          <div
            style={{
              position: "fixed",
              inset: 0,
              backgroundImage: `url("${randomBackground}")`,
              backgroundSize: "cover",
              backgroundPosition: "center",
              zIndex: 0,
            }}
          />
        ) : null}
        {(dmAreaResponse.error === null &&
          // because it is a live query isLoading is always true
          // thanks relay :D
          // so we wanna show the map library if the data is loaded aka data is not undefined but data.map is undefined :D
          dmAreaResponse.data &&
          !dmAreaResponse.data.map) ||
        mode.title === "SHOW_MAP_LIBRARY" ? (
          <SelectMapModal
            canClose={!!dmAreaResponse.data?.map}
            loadedMapId={loadedMapId}
            liveMapId={dmAreaResponse.data?.activeMap?.id ?? null}
            closeModal={() => {
              setMode({ title: "EDIT_MAP" });
            }}
            setLoadedMapId={loadMap}
            onLaunched={onLaunched}
            onLogout={onLogout}
          />
        ) : null}
        {dmAreaResponse.error ? (
          <CenterLoose height="100vh" flexDirection="column" color="white">
            <HeadingLoose size="lg" mb={4}>
              Erreur de chargement
            </HeadingLoose>
            <TextLoose>{dmAreaResponse.error.message}</TextLoose>
            <TableExits onLogout={onLogout} />
          </CenterLoose>
        ) : null}
        {dmAreaResponse.data?.map != null ? (
          <LoadedMapDiv
            onDragEnter={(ev) => {
              if (isFileDrag(ev) === false) {
                return;
              }
              ev.dataTransfer.dropEffect = "copy";
              dragRef.current++;
              setIsDraggingFile(dragRef.current !== 0);
              ev.preventDefault();
            }}
            onDragLeave={(ev) => {
              if (isFileDrag(ev) === false) {
                return;
              }
              dragRef.current--;
              setIsDraggingFile(dragRef.current !== 0);
              ev.preventDefault();
            }}
            onDragOver={(ev) => {
              const isLibraryDrag =
                ev.dataTransfer.types.includes(LIBRARY_DRAG_TYPE);
              const isLibraryCharacterDrag = ev.dataTransfer.types.includes(
                LIBRARY_CHARACTER_DRAG_TYPE
              );
              if (
                !isFileDrag(ev) &&
                !isLibraryDrag &&
                !isLibraryCharacterDrag
              ) {
                return;
              }
              ev.preventDefault();
            }}
            onDrop={(ev) => {
              ev.preventDefault();

              const context = controlRef.current?.getContext();
              if (!context) return;

              const characterJson = ev.dataTransfer.getData(
                LIBRARY_CHARACTER_DRAG_TYPE
              );
              if (characterJson) {
                const character = JSON.parse(
                  characterJson
                ) as LibraryCharacterDragPayload;
                const coords = context.helper.coordinates.screenToImage([
                  ev.clientX,
                  ev.clientY,
                ]);
                commitMutation<dmAreaTokenAddManyMutation>(relayEnvironment, {
                  mutation: DmAreaTokenAddManyMutation,
                  variables: {
                    input: {
                      mapId: dmAreaResponse.data!.map!.id,
                      tokens: [
                        {
                          color: character.color,
                          x: coords[0],
                          y: coords[1],
                          rotation: 0,
                          label: character.label,
                          isVisibleForPlayers: false,
                          isMovableByPlayers: false,
                          isLocked: false,
                          tokenType: getLibraryTokenType(character.faction),
                          copies: character.copies ?? 1,
                          isAlive: true,
                          imageUrl: character.imageUrl,
                        },
                      ],
                    },
                  },
                });
                return;
              }

              const presetJson = ev.dataTransfer.getData(LIBRARY_DRAG_TYPE);
              if (presetJson) {
                const preset = JSON.parse(presetJson) as TokenPreset;
                const coords = context.helper.coordinates.screenToImage([
                  ev.clientX,
                  ev.clientY,
                ]);
                commitMutation<dmAreaTokenAddManyMutation>(relayEnvironment, {
                  mutation: DmAreaTokenAddManyMutation,
                  variables: {
                    input: {
                      mapId: dmAreaResponse.data!.map!.id,
                      tokens: [
                        {
                          color: preset.color,
                          x: coords[0],
                          y: coords[1],
                          rotation: 0,
                          label: preset.label,
                          isVisibleForPlayers: false,
                          isMovableByPlayers: false,
                          isLocked: false,
                          tokenType: preset.tokenType,
                          copies: preset.copies ?? 1,
                          isAlive: true,
                          imageUrl: preset.imageUrl,
                          lightType: preset.lightType ?? null,
                          lightRadius: preset.lightRadius ?? null,
                        },
                      ],
                    },
                  },
                });
                return;
              }

              if (!isFileDrag(ev)) return;

              dragRef.current = 0;
              setIsDraggingFile(dragRef.current !== 0);

              const [file] = Array.from(ev.dataTransfer.files);

              if (!file?.type.match(/image/)) {
                return;
              }
              const coords = context.helper.coordinates.screenToImage([
                ev.clientX,
                ev.clientY,
              ]);

              const addTokenWithImageId = (tokenImageId: string) => {
                commitMutation<dmAreaTokenAddManyMutation>(relayEnvironment, {
                  mutation: DmAreaTokenAddManyMutation,
                  variables: {
                    input: {
                      mapId: dmAreaResponse.data!.map!.id,
                      tokens: [
                        {
                          color: "#3355cc",
                          x: coords[0],
                          y: coords[1],
                          rotation: 0,
                          isVisibleForPlayers: false,
                          isMovableByPlayers: false,
                          isLocked: false,
                          tokenImageId,
                          tokenType: "character",
                          label: "",
                        },
                      ],
                    },
                  },
                });
              };

              selectFile(file, [], ({ tokenImageId }) => {
                addTokenWithImageId(tokenImageId);
              });
            }}
          >
            {cropperNode}
            {isDraggingFile ? (
              <CenterLoose
                position="absolute"
                top="0"
                width="100%"
                zIndex={99999999}
                justifyContent="center"
              >
                <DropZone
                  onDragEnter={(ev) => {
                    if (isFileDrag(ev) === false) {
                      return;
                    }
                    ev.dataTransfer.dropEffect = "copy";
                    dragRef.current++;
                    setIsDraggingFile(dragRef.current !== 0);
                    ev.preventDefault();
                  }}
                  onDragLeave={(ev) => {
                    if (isFileDrag(ev) === false) {
                      return;
                    }
                    dragRef.current--;
                    setIsDraggingFile(dragRef.current !== 0);
                    ev.preventDefault();
                  }}
                  onDragOver={(ev) => {
                    if (isFileDrag(ev) === false) {
                      return;
                    }
                    ev.preventDefault();
                  }}
                  onDrop={(ev) => {
                    ev.preventDefault();
                    if (isFileDrag(ev) === false) {
                      return;
                    }

                    dragRef.current = 0;
                    setIsDraggingFile(dragRef.current !== 0);

                    ev.stopPropagation();
                    const [file] = Array.from(ev.dataTransfer.files);
                    if (file) {
                      setImportModalFile(file);
                    }
                  }}
                >
                  Déposez le fichier ici pour l'importer (carte ou image du
                  carnet)
                </DropZone>
              </CenterLoose>
            ) : null}
            <div
              style={{
                flex: 1,
                position: "relative",
                overflow: "hidden",
              }}
            >
              <DmMap
                controlRef={controlRef}
                token={token}
                map={dmAreaResponse.data.map}
                liveMapId={dmAreaResponse.data?.activeMap?.id ?? null}
                sendLiveMap={sendLiveMap}
                saveFogProgress={saveFogProgress}
                hideMap={hideMap}
                showMapModal={showMapModal}
                loadMap={loadMap}
                launched={launched}
                onLaunched={onLaunched}
                updateToken={updateToken}
                onLogout={onLogout}
              />
            </div>
          </LoadedMapDiv>
        ) : null}
        {importModalFile ? (
          <ImportFileModal
            file={importModalFile}
            close={() => setImportModalFile(null)}
          />
        ) : null}
      </FetchContext.Provider>
    </ErrorBoundary>
  );
};

const DmAreaRenderer = ({
  access,
}: {
  access: TableAccess;
}): React.ReactElement => {
  const socket = useSocket();
  const { token } = access;

  return (
    <AuthenticatedAppShell
      socket={socket}
      token={token}
      onRefused={access.onRefused}
      isMapOnly={false}
      role="DM"
    >
      <Content socket={socket} token={token} onLogout={access.leave} />
      <SoundBoundary>
        <DmSoundOutput />
        <SoundSuggestion />
      </SoundBoundary>
    </AuthenticatedAppShell>
  );
};

/** Le mot de passe du MJ a changé pendant que cet écran était ouvert. */
const ExpiredScreen = (props: {
  onAuthenticate: (pass: Pass) => void;
}): React.ReactElement => {
  const { phase } = useSessionRecorder();
  return (
    <AuthenticationScreen
      screen="DM"
      onAuthenticate={props.onAuthenticate}
      notice={
        phase === "idle"
          ? "Le mot de passe du MJ a changé."
          : "Le mot de passe du MJ a changé. L'enregistrement de la séance continue : ne fermez pas cette page, et saisissez le nouveau pour l'envoyer."
      }
    />
  );
};

export const DmArea = () => {
  const access = useTableAccess("DM");
  const { token } = access;

  const localFetch = React.useCallback(
    (input, init = {}) => {
      return fetch(buildApiUrl(input), {
        ...init,
        headers: {
          Authorization: token ? `Bearer ${token}` : undefined,
          ...init.headers,
        },
      }).then((res) => {
        if (res.status === 401) {
          console.error("Unauthenticated access.");
          throw new Error("Unauthenticated access.");
        }
        return res;
      });
    },
    [token]
  );

  switch (access.status) {
    case "loading":
      return <SplashScreen />;
    case "lost":
      return <ConnectionLostScreen />;
    case "refused":
      if (access.isExpired) break;
      return <AuthenticationScreen screen="DM" onAuthenticate={access.enter} />;
  }
  return (
    <AccessTokenProvider value={token}>
      {/* au-dessus de AuthenticatedAppShell, qui démonte tout à chaque coupure
        réseau, et de la connexion : l'enregistrement de la séance doit
        survivre aux deux */}
      <SessionRecorderProvider fetch={localFetch}>
        {access.status === "open" ? (
          <DmAreaRenderer access={access} />
        ) : (
          <ExpiredScreen onAuthenticate={access.enter} />
        )}
      </SessionRecorderProvider>
    </AccessTokenProvider>
  );
};

type DropZoneProps = {
  children: React.ReactNode;
} & Pick<
  React.ComponentProps<typeof Box>,
  "onDragEnter" | "onDragOver" | "onDragLeave" | "onDrop"
>;

const DropZone = (props: DropZoneProps): React.ReactElement => {
  return (
    <BoxLoose
      padding="2"
      marginTop="76px"
      color="#f2f2f2"
      fontSize="14px"
      background="rgba(11, 11, 12,0.9)"
      borderRadius="10px"
      outline="2px dashed rgba(227, 181, 101,0.5)"
      outlineOffset="-10px"
      onDragEnter={props.onDragEnter}
      onDragOver={props.onDragOver}
      onDragLeave={props.onDragLeave}
      onDrop={props.onDrop}
    >
      <BoxLoose padding="2">{props.children}</BoxLoose>
    </BoxLoose>
  );
};
