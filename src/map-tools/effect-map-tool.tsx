import * as React from "react";
import type { MapEffect } from "../../server/map-effects";
import { MapEffectMesh } from "../map-effects";
import type { MapTool } from "./map-tool";
import { usePinchWheelZoom } from "./drag-pan-zoom-map-tool";
import { PointerDrag, usePointerDrag } from "./use-pointer-drag";

export type EffectToolContextValue = {
  effects: ReadonlyArray<MapEffect>;
  selectedId: string | null;
  select: (id: string | null) => void;
  /** L'effet que poserait un clic à cet endroit. */
  createDraft: (x: number, y: number, radius?: number) => MapEffect;
  add: (effect: MapEffect) => void;
  update: (id: string, patch: Partial<MapEffect>) => void;
};

export const EffectToolContext = React.createContext<EffectToolContextValue>(
  undefined as any
);

/** En dessous, en pixels d'écran, la main a tremblé pendant un clic. */
const MIN_DRAG = 8;

const isClick = ({ clientFrom, clientTo }: PointerDrag) =>
  Math.hypot(clientTo[0] - clientFrom[0], clientTo[1] - clientFrom[1]) <
  MIN_DRAG;

/**
 * Outil « Effets ».
 *  - Clic ou glisser depuis le centre : pose l'effet choisi.
 *  - Clic sur un effet : le sélectionne ; glisser : le déplace.
 *  - Alt + glisser : déplace la carte.
 */
export const EffectMapTool: MapTool = {
  id: "effect-map-tool",
  Component: (props) => {
    const context = React.useContext(EffectToolContext);
    const { helper } = props.mapContext;
    usePinchWheelZoom(props.mapContext);
    const grabbedRef = React.useRef<MapEffect | null>(null);

    /** L'effet tel que le laisserait ce glisser s'il s'arrêtait là. */
    const getResult = ({ from, to }: PointerDrag): MapEffect => {
      const grabbed = grabbedRef.current;
      return grabbed
        ? {
            ...grabbed,
            x: grabbed.x + to[0] - from[0],
            y: grabbed.y + to[1] - from[1],
          }
        : context.createDraft(
            from[0],
            from[1],
            Math.hypot(to[0] - from[0], to[1] - from[1])
          );
    };

    const { drag, dragRef, start } = usePointerDrag(
      props.mapContext,
      (finished) => {
        const grabbed = grabbedRef.current;
        if (!isClick(finished)) {
          const result = getResult(finished);
          if (grabbed) context.update(result.id, { x: result.x, y: result.y });
          else context.add(result);
        } else if (grabbed) {
          context.select(grabbed.id);
        } else {
          context.add(context.createDraft(...finished.from));
        }
      }
    );

    props.useMapGesture({
      onPointerDown: ({ event }) => {
        if (props.mapContext.isAltPressed) return;
        const from = start(event);
        if (!from) return;
        // le dernier posé est au-dessus
        grabbedRef.current =
          [...context.effects]
            .reverse()
            .find(
              ({ x, y, radius }) =>
                Math.hypot(from[0] - x, from[1] - y) <= radius
            ) ?? null;
      },
      onDrag: ({ movement, memo, event, tap }) => {
        event.stopPropagation();
        // commencé comme un déplacement, le geste le reste jusqu'au bout
        if (tap === true || dragRef.current) return;
        if (!props.mapContext.isAltPressed && memo === undefined) return;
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

    const draft = drag && !isClick(drag) ? getResult(drag) : null;
    const outlined = draft
      ? [...context.effects.filter(({ id }) => id !== draft.id), draft]
      : context.effects;
    return (
      <>
        {draft ? (
          <MapEffectMesh
            effect={draft}
            position={helper.imageCoordinatesToThreePoint([draft.x, draft.y])}
            radius={helper.size.fromImageToThree(draft.radius)}
            mapSize={props.mapContext.dimensions}
            renderOrder={99}
            opacity={0.8}
          />
        ) : null}
        {outlined.map(({ id, x, y, radius }) => {
          const size = helper.size.fromImageToThree(radius);
          const isSelected = id === (draft?.id ?? context.selectedId);
          return (
            <mesh
              key={id}
              position={[...helper.imageCoordinatesToThreePoint([x, y]), 0]}
              scale={[size, size, 1]}
              renderOrder={100}
            >
              <ringBufferGeometry
                attach="geometry"
                args={[isSelected ? 0.965 : 0.985, 1, 96]}
              />
              <meshBasicMaterial
                attach="material"
                color={isSelected ? "#e3b565" : "#ffffff"}
                transparent
                opacity={isSelected ? 1 : 0.45}
                depthTest={false}
              />
            </mesh>
          );
        })}
      </>
    );
  },
};
