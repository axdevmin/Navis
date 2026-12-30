import * as React from "react";
import { getAngleTo } from "./needle-angle";
import type { NeedleState } from "./use-needle";

const SELECTABLE = "a[href], button:not(:disabled), input, textarea, select";

const findSelectable = (target: EventTarget | null): Element | null =>
  target instanceof Element ? target.closest(SELECTABLE) : null;

/**
 * L'aiguille montre ce qu'on survole, ou ce que le clavier a atteint. Son angle
 * vient de la vraie place de l'élément à l'écran : il reste juste quelle que
 * soit la mise en page.
 */
export const usePointingNeedle = (idle: NeedleState = "drift") => {
  const centerRef = React.useRef<HTMLDivElement>(null);
  const [needle, setNeedle] = React.useState<NeedleState>(idle);

  const pointAt = (element: Element | null) => {
    if (element === null || centerRef.current === null) {
      setNeedle(idle);
      return;
    }
    const center = centerRef.current.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    setNeedle(
      Math.round(
        getAngleTo(
          { x: center.left, y: center.top },
          { x: box.left + box.width / 2, y: box.top + box.height / 2 }
        )
      )
    );
  };
  /** Sans rien sous la souris, elle revient à ce qui a le focus. */
  const pointAtFocus = (container: Element) => {
    const { activeElement } = document;
    pointAt(
      container.contains(activeElement) ? findSelectable(activeElement) : null
    );
  };

  return {
    centerRef,
    needle,
    /** À poser sur ce qui contient les éléments à montrer. */
    handlers: {
      onPointerOver: (ev: React.PointerEvent) => {
        const element = findSelectable(ev.target);
        if (element) pointAt(element);
        else pointAtFocus(ev.currentTarget);
      },
      onPointerLeave: (ev: React.PointerEvent) =>
        pointAtFocus(ev.currentTarget),
      onFocus: (ev: React.FocusEvent) => pointAt(findSelectable(ev.target)),
      onBlur: () => setNeedle(idle),
    },
  };
};
