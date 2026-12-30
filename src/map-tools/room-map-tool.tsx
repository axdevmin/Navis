import * as React from "react";
import type { MapTool } from "./map-tool";
import { usePinchWheelZoom } from "./drag-pan-zoom-map-tool";
import { PointerDrag, usePointerDrag } from "./use-pointer-drag";
import { Rectangle } from "./area-select-map-tool";
import { ThreeLine } from "../three-line";
import type { MapRoom } from "../map-rooms";
import { isPointInRoom, roomVertices } from "../room-geometry";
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

const isTooSmall = ({ clientFrom, clientTo }: PointerDrag) =>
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

    const imageSize = props.mapContext.helper.vector.canvasToImage([
      props.mapContext.mapCanvas.width,
      props.mapContext.mapCanvas.height,
    ]);

    const { drag, dragRef, start } = usePointerDrag(
      props.mapContext,
      (finished) => {
        if (isTooSmall(finished)) return;
        context.onCreateRoom(
          getRectangleCorners(finished.from, finished.to, imageSize)
        );
      }
    );

    const isPanning = props.mapContext.isAltPressed || context.draft.length > 0;

    props.useMapGesture({
      onPointerDown: ({ event }) => {
        if (!isPanning) start(event);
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
