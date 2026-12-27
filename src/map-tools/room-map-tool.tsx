import * as React from "react";
import type { MapTool } from "./map-tool";
import { usePinchWheelZoom } from "./drag-pan-zoom-map-tool";
import { Rectangle } from "./area-select-map-tool";
import { ThreeLine } from "../three-line";
import { isPointInRoom, MapRoom, roomVertices } from "../map-rooms";
import { getRectangleCorners } from "./room-rectangle";

type Point = [number, number];

export type RoomToolContextValue = {
  rooms: ReadonlyArray<MapRoom>;
  /** Sommets de la pièce en cours de tracé (coordonnées image). */
  draft: ReadonlyArray<Point>;
  setDraft: React.Dispatch<React.SetStateAction<ReadonlyArray<Point>>>;
  /** Le tracé est fermé : la pièce peut être créée. */
  onCreateRoom: (points: ReadonlyArray<Point>) => void;
  /** Clic dans une pièce existante. `hide` : la remasquer au lieu de la révéler. */
  onToggleRoom: (room: MapRoom, hide?: boolean) => void;
};

export const RoomToolContext = React.createContext<RoomToolContextValue>(
  undefined as any
);

const ROOM_COLOR = "#e3b565";
const SHELTERED_COLOR = "#5ac8fa";
/** En dessous, en pixels d'écran, la main a tremblé pendant un clic. */
const MIN_SIDE = 8;

/** Rectangle en cours : son premier coin (image) et où en est le pointeur. */
type Drag = {
  pointerId: number;
  from: Point;
  to: Point;
  clientFrom: Point;
  clientTo: Point;
};

const isTooSmall = ({ clientFrom, clientTo }: Drag) =>
  Math.abs(clientTo[0] - clientFrom[0]) < MIN_SIDE ||
  Math.abs(clientTo[1] - clientFrom[1]) < MIN_SIDE;

const DraftRectangle = (props: {
  corners: Array<[number, number, number]>;
}): React.ReactElement => {
  const [topLeft, , bottomRight] = props.corners;
  return (
    <>
      <mesh
        renderOrder={100}
        position={[
          (topLeft[0] + bottomRight[0]) / 2,
          (topLeft[1] + bottomRight[1]) / 2,
          0,
        ]}
        scale={[
          Math.abs(bottomRight[0] - topLeft[0]),
          Math.abs(bottomRight[1] - topLeft[1]),
          1,
        ]}
      >
        <planeBufferGeometry attach="geometry" args={[1, 1]} />
        <meshBasicMaterial
          attach="material"
          color={ROOM_COLOR}
          transparent
          opacity={0.25}
          depthTest={false}
        />
      </mesh>
      <Rectangle p1={topLeft} p2={bottomRight} borderColor="#ffffff" />
    </>
  );
};

/**
 * Outil « Pièces ».
 *  - Glisser d'un coin à l'autre : crée une pièce rectangulaire.
 *  - Clic hors de toute pièce : pose un sommet, pour les autres formes.
 *    Recliquer sur le premier sommet (ou Entrée) ferme le tracé.
 *  - Clic dans une pièce : la révèle, ou la remasque si elle l'est déjà.
 *  - Alt + glisser, ou glisser pendant un tracé par sommets : déplace la carte.
 */
export const RoomMapTool: MapTool = {
  id: "room-map-tool",
  Component: (props) => {
    const context = React.useContext(RoomToolContext);
    usePinchWheelZoom(props.mapContext);

    const toScene = (point: Point): [number, number, number] => [
      ...props.mapContext.helper.imageCoordinatesToThreePoint(point),
      0,
    ];

    // Distance (en pixels image) sous laquelle un clic « ferme » le tracé :
    // une douzaine de pixels d'écran, quel que soit le zoom.
    const closeDistance = Math.abs(
      props.mapContext.helper.vector.canvasToImage([14, 0])[0]
    );

    const [drag, setDrag] = React.useState<Drag | null>(null);
    const dragRef = React.useRef<Drag | null>(null);
    const updateDrag = (next: Drag | null) => {
      dragRef.current = next;
      setDrag(next);
    };
    const imageSize = props.mapContext.helper.vector.canvasToImage([
      props.mapContext.mapCanvas.width,
      props.mapContext.mapCanvas.height,
    ]);

    /** Position dans l'image, même quand le pointeur est sorti de la carte. */
    const clientToImage = (canvas: Element, [x, y]: Point): Point => {
      const bounds = canvas.getBoundingClientRect();
      const { factor } = props.mapContext.viewport;
      return props.mapContext.helper.threePointToImageCoordinates([
        (x - bounds.left - bounds.width / 2) / factor,
        (bounds.top + bounds.height / 2 - y) / factor,
      ]);
    };

    // Le geste est suivi sur la fenêtre : on trace souvent une pièce jusqu'au
    // bord de la carte, et le bouton est alors relâché en dehors.
    const followRef = React.useRef<{
      move: (ev: PointerEvent, canvas: Element) => void;
      end: (ev: PointerEvent) => void;
    } | null>(null);
    const canvasRef = React.useRef<Element | null>(null);
    React.useEffect(() => {
      followRef.current = {
        move: (ev, canvas) => {
          const current = dragRef.current;
          if (!current || ev.pointerId !== current.pointerId) return;
          const clientTo: Point = [ev.clientX, ev.clientY];
          updateDrag({
            ...current,
            clientTo,
            to: clientToImage(canvas, clientTo),
          });
        },
        end: (ev) => {
          const current = dragRef.current;
          if (!current || ev.pointerId !== current.pointerId) return;
          updateDrag(null);
          if (isTooSmall(current)) return;
          context.onCreateRoom(
            getRectangleCorners(current.from, current.to, imageSize)
          );
        },
      };
    });
    React.useEffect(() => {
      const onMove = (ev: PointerEvent) => {
        if (canvasRef.current) followRef.current?.move(ev, canvasRef.current);
      };
      const onUp = (ev: PointerEvent) => followRef.current?.end(ev);
      const cancel = () => {
        if (dragRef.current) updateDrag(null);
      };
      // un second doigt : c'est un zoom
      const onDown = (ev: PointerEvent) => {
        if (dragRef.current && ev.pointerId !== dragRef.current.pointerId) {
          cancel();
        }
      };
      const onKeyDown = (ev: KeyboardEvent) => {
        if (ev.key !== "Escape" || !dragRef.current) return;
        ev.stopImmediatePropagation();
        cancel();
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", cancel);
      window.addEventListener("blur", cancel);
      window.addEventListener("pointerdown", onDown, true);
      window.addEventListener("keydown", onKeyDown, true);
      return () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", cancel);
        window.removeEventListener("blur", cancel);
        window.removeEventListener("pointerdown", onDown, true);
        window.removeEventListener("keydown", onKeyDown, true);
      };
    }, []);

    const isPanning = props.mapContext.isAltPressed || context.draft.length > 0;

    props.useMapGesture({
      onPointerDown: ({ event }) => {
        if (isPanning || event.button !== 0 || event.isPrimary === false) {
          return;
        }
        const canvas = event.nativeEvent?.target ?? event.target;
        if (!(canvas instanceof Element)) return;
        canvasRef.current = canvas;
        const client: Point = [event.clientX, event.clientY];
        const from = clientToImage(canvas, client);
        updateDrag({
          pointerId: event.pointerId,
          from,
          to: from,
          clientFrom: client,
          clientTo: client,
        });
      },
      onDrag: ({ movement, memo, event, tap }) => {
        event.stopPropagation();
        if (tap === true) {
          if (event.button !== 0) return;
          // @ts-ignore le typage de l'événement n'expose pas `point`
          const scenePoint: THREE.Vector3 = event.point;
          const point = props.mapContext.helper.threePointToImageCoordinates([
            scenePoint.x,
            scenePoint.y,
          ]);

          if (context.draft.length === 0) {
            // on regarde d'abord la dernière pièce tracée (celle du dessus)
            const room = [...context.rooms]
              .reverse()
              .find((room) => isPointInRoom(point, room.points));
            if (room) {
              // un clic bascule ; Maj + clic force le masquage
              context.onToggleRoom(
                room,
                event.shiftKey === true ? true : undefined
              );
              return;
            }
          }

          const first = context.draft[0];
          if (
            context.draft.length >= 3 &&
            first &&
            Math.hypot(first[0] - point[0], first[1] - point[1]) <=
              closeDistance
          ) {
            context.onCreateRoom(context.draft);
            return;
          }
          context.setDraft((draft) => [...draft, point]);
          return;
        }

        // commencé comme un déplacement, le geste le reste jusqu'au bout
        if (dragRef.current || (!isPanning && memo === undefined)) return;
        memo = memo ?? props.mapContext.mapState.position.get();
        props.mapContext.setMapState({
          position: [
            memo[0] + movement[0] / props.mapContext.viewport.factor,
            memo[1] - movement[1] / props.mapContext.viewport.factor,
            0,
          ],
          immediate: true,
        });
        return memo;
      },
    });

    const markerRadius = Math.abs(
      props.mapContext.helper.vector.canvasToThree([5, 0])[0]
    );

    return (
      <>
        {context.rooms.map((room) => {
          const vertices = roomVertices(room.points).map(toScene);
          if (vertices.length < 3) return null;
          return (
            <ThreeLine
              key={room.id + room.points.join(",")}
              points={[...vertices, vertices[0]]}
              color={room.hasWeather ? ROOM_COLOR : SHELTERED_COLOR}
              lineWidth={0.5}
              transparent
            />
          );
        })}
        {drag && !isTooSmall(drag) ? (
          <DraftRectangle
            corners={getRectangleCorners(drag.from, drag.to, imageSize).map(
              toScene
            )}
          />
        ) : null}
        {context.draft.length >= 2 ? (
          <ThreeLine
            key={context.draft.length}
            points={context.draft.map(toScene)}
            color="#ffffff"
            lineWidth={0.5}
            transparent
          />
        ) : null}
        {context.draft.map((point, index) => (
          <mesh key={index} position={toScene(point)}>
            <circleBufferGeometry
              attach="geometry"
              // le premier sommet est plus gros : c'est lui qu'on reclique
              args={[index === 0 ? markerRadius * 1.6 : markerRadius, 20]}
            />
            <meshBasicMaterial
              attach="material"
              color={index === 0 ? ROOM_COLOR : "#ffffff"}
            />
          </mesh>
        ))}
      </>
    );
  },
};
