import * as React from "react";
import type { PointerEvent as ScenePointerEvent } from "react-three-fiber";
import type { SharedMapToolState } from "./map-tool";

type Point = [number, number];

/** Un glisser en cours : son départ et où en est le pointeur. */
export type PointerDrag = {
  pointerId: number;
  /** En pixels de l'image. */
  from: Point;
  to: Point;
  /** En pixels d'écran. */
  clientFrom: Point;
  clientTo: Point;
};

/** Position dans l'image, même quand le pointeur est sorti de la carte. */
export const clientToImage = (
  mapContext: SharedMapToolState,
  canvas: Element,
  [x, y]: Point
): Point => {
  const bounds = canvas.getBoundingClientRect();
  const { factor } = mapContext.viewport;
  return mapContext.helper.threePointToImageCoordinates([
    (x - bounds.left - bounds.width / 2) / factor,
    (bounds.top + bounds.height / 2 - y) / factor,
  ]);
};

/**
 * Suit un glisser sur la fenêtre et non sur la carte : on va souvent jusqu'au
 * bord, et le bouton est alors relâché en dehors. Échap ou un second doigt
 * (c'est un zoom) l'abandonnent.
 */
export const usePointerDrag = (
  mapContext: SharedMapToolState,
  onEnd: (drag: PointerDrag) => void
) => {
  const [drag, setDrag] = React.useState<PointerDrag | null>(null);
  const dragRef = React.useRef<PointerDrag | null>(null);
  const canvasRef = React.useRef<Element | null>(null);
  const update = (next: PointerDrag | null) => {
    dragRef.current = next;
    setDrag(next);
  };

  const latestRef = React.useRef({ mapContext, onEnd });
  React.useEffect(() => {
    latestRef.current = { mapContext, onEnd };
  });

  React.useEffect(() => {
    const isOther = (ev: PointerEvent) =>
      !dragRef.current || ev.pointerId !== dragRef.current.pointerId;
    const onMove = (ev: PointerEvent) => {
      if (isOther(ev) || !canvasRef.current) return;
      const clientTo: Point = [ev.clientX, ev.clientY];
      update({
        ...dragRef.current!,
        clientTo,
        to: clientToImage(
          latestRef.current.mapContext,
          canvasRef.current,
          clientTo
        ),
      });
    };
    const onUp = (ev: PointerEvent) => {
      if (isOther(ev)) return;
      const current = dragRef.current!;
      update(null);
      latestRef.current.onEnd(current);
    };
    const cancel = () => {
      if (dragRef.current) update(null);
    };
    const onDown = (ev: PointerEvent) => {
      if (isOther(ev)) cancel();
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

  /** À appeler dans `onPointerDown` ; rend le point de départ, ou null. */
  const start = (event: ScenePointerEvent): Point | null => {
    if (event.button !== 0 || event.isPrimary === false) return null;
    const canvas = (event as any).nativeEvent?.target ?? event.target;
    if (!(canvas instanceof Element)) return null;
    canvasRef.current = canvas;
    const client: Point = [event.clientX, event.clientY];
    const from = clientToImage(mapContext, canvas, client);
    update({
      pointerId: event.pointerId,
      from,
      to: from,
      clientFrom: client,
      clientTo: client,
    });
    return from;
  };

  return { drag, dragRef, start };
};
