import * as React from "react";
import * as ReactDOM from "react-dom";
import { io, Socket } from "socket.io-client";
import {
  ReactRelayContext,
  RelayEnvironmentProvider,
  useQuery,
} from "relay-hooks";
import graphql from "babel-plugin-relay/macro";
import { buildApiUrl, getPublicHost } from "../../public-url";
import { createEnvironment } from "../../relay-environment";
import { IsDungeonMasterContext } from "../../is-dungeon-master-context";
import { LazyLoadedMapView } from "../../lazy-loaded-map-view";
import { playerViewCapture_ActiveMapQuery } from "./__generated__/playerViewCapture_ActiveMapQuery.graphql";

const WIDTH = 1600;
const HEIGHT = 900;
/** Laisse arriver les images des tokens, les textes et la météo. */
const SETTLE_MS = 2000;
const TIMEOUT_MS = 25000;

const ActiveMapQuery = graphql`
  query playerViewCapture_ActiveMapQuery @live {
    activeMap {
      id
      title
      mediaType
      ...mapView_MapFragment
    }
  }
`;

export type PlayerViewCaptureResult = { image: Blob; mapTitle: string };

type Callbacks = {
  onCapture: (result: PlayerViewCaptureResult) => void;
  onError: (message: string) => void;
};

const toJpeg = (source: HTMLCanvasElement) =>
  new Promise<Blob | null>((resolve) => {
    const ratio = Math.min(1, WIDTH / source.width);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(source.width * ratio);
    canvas.height = Math.round(source.height * ratio);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#0b0b0c";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(resolve, "image/jpeg", 0.88);
  });

const PlayerMap = (props: Callbacks): React.ReactElement | null => {
  const { data, error } =
    useQuery<playerViewCapture_ActiveMapQuery>(ActiveMapQuery);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const activeMap = data?.activeMap ?? null;
  // Retenu par carte : si le MJ en projette une autre pendant la préparation,
  // il faut attendre le brouillard de la nouvelle.
  const [readyMapId, setReadyMapId] = React.useState<string | null>(null);
  const isReady = activeMap !== null && readyMapId === activeMap.id;

  const problem = error
    ? "La vue des joueurs n'a pas pu être chargée."
    : data && !activeMap
    ? "Les joueurs ne voient aucune carte : projetez-en une d'abord."
    : activeMap?.mediaType === "video_url"
    ? "Une carte YouTube ne peut pas être capturée."
    : null;

  React.useEffect(() => {
    if (problem) {
      props.onError(problem);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [problem]);

  const mapTitle = activeMap?.title ?? "";
  React.useEffect(() => {
    if (!isReady) return;
    const timer = window.setTimeout(async () => {
      const canvas = containerRef.current?.querySelector("canvas");
      const image = canvas ? await toJpeg(canvas) : null;
      if (image) {
        props.onCapture({ image, mapTitle });
      } else {
        props.onError("La capture a échoué.");
      }
    }, SETTLE_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReady]);

  return (
    <div ref={containerRef} style={{ width: WIDTH, height: HEIGHT }}>
      {activeMap && !problem ? (
        <React.Suspense fallback={null}>
          <LazyLoadedMapView
            key={activeMap.id}
            map={activeMap}
            activeTool={null}
            sharedContexts={[ReactRelayContext, IsDungeonMasterContext]}
            fogOpacity={1}
            preserveDrawingBuffer
            onReady={() => setReadyMapId(activeMap.id)}
          />
        </React.Suspense>
      ) : null}
    </div>
  );
};

/**
 * Photographie ce que voient les joueurs, hors écran.
 *
 * Réutiliser les données du MJ montrerait les pions cachés : c'est le serveur
 * qui les retire, selon le rôle de la connexion. On ouvre donc une connexion
 * de joueur le temps de la capture. Les images finissent dans des résumés
 * partagés avec la table, rien de secret ne doit y passer.
 */
export const PlayerViewCapture = (
  props: Callbacks & { password: string }
): React.ReactElement | null => {
  const [environment, setEnvironment] = React.useState<ReturnType<
    typeof createEnvironment
  > | null>(null);

  const isDoneRef = React.useRef(false);
  const once =
    <T,>(callback: (value: T) => void) =>
    (value: T) => {
      if (isDoneRef.current) return;
      isDoneRef.current = true;
      callback(value);
    };
  const onError = once(props.onError);

  React.useEffect(() => {
    const socket: Socket = io(getPublicHost(), {
      path: buildApiUrl("/socket.io"),
      forceNew: true,
    });
    const nextEnvironment = createEnvironment(socket);
    socket.on("connect", () => {
      socket.emit("authenticate", {
        password: props.password,
        desiredRole: "user",
      });
    });
    socket.on("authenticated", () => setEnvironment(nextEnvironment));
    const timeout = window.setTimeout(
      () => onError("La vue des joueurs met trop de temps à s'afficher."),
      TIMEOUT_MS
    );
    return () => {
      window.clearTimeout(timeout);
      socket.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!environment) {
    return null;
  }

  return ReactDOM.createPortal(
    <div
      aria-hidden
      style={{
        position: "fixed",
        top: 0,
        left: -WIDTH * 2,
        width: WIDTH,
        height: HEIGHT,
        pointerEvents: "none",
      }}
    >
      <RelayEnvironmentProvider environment={environment}>
        <IsDungeonMasterContext.Provider value={false}>
          <PlayerMap onCapture={once(props.onCapture)} onError={onError} />
        </IsDungeonMasterContext.Provider>
      </RelayEnvironmentProvider>
    </div>,
    document.body
  );
};
