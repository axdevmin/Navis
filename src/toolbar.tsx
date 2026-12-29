import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "./design-system";
import { controlBase, floatingSurface } from "./ui";

/**
 * Rail d'outils du MJ : icône et libellé l'un sous l'autre. Sur un écran bas
 * ou étroit, seules les icônes restent (le libellé demeure le nom du bouton).
 */
const COMPACT = "@media (max-width: 720px), (max-height: 700px)";

const ToolbarBase = styled.div`
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 8px;
  gap: 4px;
  font-family: ${ds.font.sans};

  ${COMPACT} {
    padding: 6px;
    gap: 2px;
  }
`;

const ToolbarItem = styled.li<{
  isActive?: boolean;
  isOpen?: boolean;
  hasIndicator?: boolean;
}>`
  position: relative;
  list-style: none;

  > button {
    color: ${(p) =>
      p.isActive
        ? ds.colors.accent
        : p.isOpen
        ? ds.colors.textPrimary
        : ds.colors.textSecondary};
    background: ${(p) =>
      p.isActive
        ? ds.colors.accentMuted
        : p.isOpen
        ? ds.colors.selected
        : "transparent"};
  }

  > button:hover:not(:disabled) {
    color: ${(p) =>
      p.isActive ? ds.colors.accentHover : ds.colors.textPrimary};
    background: ${(p) =>
      p.isActive
        ? ds.colors.accentMuted
        : p.isOpen
        ? ds.colors.selected
        : ds.colors.hover};
  }

  /* pastille : « cet état est en cours » (météo active…) */
  ${(p) =>
    p.hasIndicator
      ? `
    > button::after {
      content: "";
      position: absolute;
      top: 8px;
      left: calc(50% + 11px);
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: ${ds.colors.accent};
    }`
      : ""}
`;

const ToolbarButton = styled.button`
  ${controlBase}
  position: relative;
  flex-direction: column;
  justify-content: center;
  gap: 6px;
  width: 100%;
  height: 58px;
  padding: 0;
  font-size: 12px;

  ${COMPACT} {
    height: 40px;

    > [data-toolbar-label] {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
  }
`;

const PopupSurface = styled.div`
  ${floatingSurface}
  position: absolute;
  top: 0;
  left: calc(100% + 14px);
  min-width: 200px;
  z-index: 100;
  text-align: left;
`;

const WINDOW_MARGIN = 12;
const TOP_BAR_HEIGHT = 56;

/** Panneau d'un bouton du rail, remonté s'il dépasse le bas de la fenêtre. */
const ToolbarPopup = (props: {
  children: React.ReactNode;
  /** Le menu d'un outil en main : il s'efface devant un autre menu. */
  isTool?: boolean;
}): React.ReactElement => {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const popup = ref.current;
    const anchor = popup?.offsetParent;
    if (!popup || !anchor) return;
    const place = () => {
      const { top } = anchor.getBoundingClientRect();
      // la barre de son, en bas, reste cliquable
      const bar = parseFloat(
        getComputedStyle(popup).getPropertyValue("--sound-bar-height")
      );
      const floor = window.innerHeight - (bar || 0) - WINDOW_MARGIN;
      // plus haut que l'écran : il défile, sans passer sous la barre du haut
      const room = floor - TOP_BAR_HEIGHT - WINDOW_MARGIN;
      const isTall = popup.scrollHeight > room;
      popup.style.maxHeight = isTall ? `${room}px` : "";
      popup.style.overflowY = isTall ? "auto" : "";
      const lowest = floor - popup.offsetHeight;
      popup.style.top = `${Math.min(0, lowest - top)}px`;
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(popup);
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
    };
  }, []);
  return (
    <PopupSurface ref={ref} data-toolbar-popup={props.isTool ? "tool" : "menu"}>
      {props.children}
    </PopupSurface>
  );
};

/** Repousse ce qui suit au bas du rail. */
const Spacer = styled.li`
  flex: 1;
  list-style: none;
`;

export const Toolbar = Object.assign(ToolbarBase, {
  Item: ToolbarItem,
  Button: ToolbarButton,
  Popup: ToolbarPopup,
  Spacer,
});
