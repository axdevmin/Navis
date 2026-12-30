import * as React from "react";
import { createSharedValue } from "./shared-value";

export const VIDEO_WIDTH = 320;
/** YouTube demande au moins 200 px de côté. */
export const VIDEO_HEIGHT = 200;
const MARGIN = 8;

/** Au-dessus du bouton, sans sortir de l'écran. */
export const placeAbove = (
  button: { left: number; width: number; top: number },
  screen: { width: number; height: number }
): { left: number; bottom: number } => ({
  left: Math.max(
    MARGIN,
    Math.min(
      button.left + button.width / 2 - VIDEO_WIDTH / 2,
      screen.width - VIDEO_WIDTH - MARGIN
    )
  ),
  bottom: screen.height - button.top + MARGIN + 4,
});

/** Le MJ regarde la vidéo. Repliée sinon, même quand elle donne le son. */
export const isVideoOpen = createSharedValue<boolean>(false);

/** Le bouton de la barre de son qui la montre ; null quand il n'est pas là. */
export const videoButton = createSharedValue<HTMLElement | null>(null);

/** Où montrer la vidéo ; null : repliée. */
export const useVideoPlace = () => {
  const isOpen = isVideoOpen.use();
  const button = videoButton.use();
  const [place, setPlace] = React.useState<{
    left: number;
    bottom: number;
  } | null>(null);
  React.useLayoutEffect(() => {
    if (!isOpen || !button) {
      setPlace(null);
      return;
    }
    const measure = () =>
      setPlace(
        placeAbove(button.getBoundingClientRect(), {
          width: window.innerWidth,
          height: window.innerHeight,
        })
      );
    measure();
    // ce qui l'entoure le pousse : la fenêtre, le titre, la liste des sons
    const observer = new ResizeObserver(measure);
    observer.observe(button.parentElement!);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [isOpen, button]);
  return place;
};
