import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "../design-system";
import { controlBase, floatingSurface } from "../ui";
import * as Icon from "../feather-icons";
import { useOnClickOutside } from "../hooks/use-on-click-outside";

const MARGIN = 12;

type TriggerProps = React.ComponentPropsWithoutRef<"button">;

/** Bouton « … » : les actions utiles, mais pas à chaque minute. */
export const MoreMenu = (props: {
  label: string;
  /** Un autre bouton que « … » ; le menu s'aligne alors sur sa gauche. */
  renderTrigger?: (triggerProps: TriggerProps) => React.ReactElement;
  /** Appelé quand le menu se ferme, pour revenir à sa première page. */
  onClose?: () => void;
  children: (close: () => void) => React.ReactNode;
}): React.ReactElement => {
  const [isOpen, setIsOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const listRef = React.useRef<HTMLDivElement>(null);
  const close = () => {
    if (!isOpen) return;
    setIsOpen(false);
    props.onClose?.();
  };
  useOnClickOutside(containerRef, close);
  const isStart = props.renderTrigger !== undefined;

  // il s'ouvre au-dessus du bouton, ou se décale, plutôt que de sortir de
  // l'écran ; son contenu peut changer de taille en route
  React.useLayoutEffect(() => {
    const list = listRef.current;
    const container = containerRef.current;
    if (!isOpen || !list || !container) return;
    const place = () => {
      const style = getComputedStyle(list);
      const bar = parseFloat(style.getPropertyValue("--sound-bar-height"));
      const rail = parseFloat(style.getPropertyValue("--rail-width"));
      const anchor = container.getBoundingClientRect();
      const floor = window.innerHeight - (bar || 0) - MARGIN;
      const isAbove = anchor.bottom + 8 + list.offsetHeight > floor;
      list.style.top = isAbove ? "auto" : "calc(100% + 8px)";
      list.style.bottom = isAbove ? "calc(100% + 8px)" : "auto";
      const left = isStart ? anchor.left : anchor.right - list.offsetWidth;
      // sur un écran étroit, le rail peut le couvrir : mieux vaut lui que le bord
      const start = Math.min(
        (rail || 0) + MARGIN,
        window.innerWidth - list.offsetWidth - MARGIN
      );
      const right = Math.max(left, start) + list.offsetWidth;
      list.style.right = `${anchor.right - right}px`;
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(list);
    return () => observer.disconnect();
  }, [isOpen, isStart]);

  const triggerProps: TriggerProps = {
    type: "button",
    title: props.label,
    "aria-label": props.label,
    "aria-haspopup": "menu",
    "aria-expanded": isOpen,
    onClick: () => (isOpen ? close() : setIsOpen(true)),
  };

  return (
    <Container
      ref={containerRef}
      canShrink={isStart}
      onKeyDown={(ev) => {
        if (!isOpen) return;
        if (ev.key === "Escape") {
          ev.stopPropagation();
          close();
          containerRef.current?.querySelector("button")?.focus();
          return;
        }
        const step = ev.key === "ArrowDown" ? 1 : ev.key === "ArrowUp" ? -1 : 0;
        if (step === 0) return;
        const items = Array.from(
          listRef.current?.querySelectorAll<HTMLElement>("[role^=menuitem]") ??
            []
        );
        if (items.length === 0) return;
        ev.preventDefault();
        const index = items.indexOf(document.activeElement as HTMLElement);
        items[
          index === -1
            ? step === 1
              ? 0
              : items.length - 1
            : (index + step + items.length) % items.length
        ].focus();
      }}
    >
      {props.renderTrigger ? (
        props.renderTrigger(triggerProps)
      ) : (
        <Trigger {...triggerProps}>
          <Icon.MoreHorizontal boxSize="18px" />
        </Trigger>
      )}
      {isOpen ? <List ref={listRef}>{props.children(close)}</List> : null}
    </Container>
  );
};

/** Une ligne du menu ; avec `isChecked`, un réglage qu'on coche. */
export const MenuItem = (props: {
  icon: React.ReactElement;
  children: React.ReactNode;
  onClick: () => void;
  isDanger?: boolean;
  isChecked?: boolean;
  /** Ouvre une autre page du menu. */
  hasMore?: boolean;
}): React.ReactElement => (
  <Item
    type="button"
    role={props.isChecked === undefined ? "menuitem" : "menuitemcheckbox"}
    aria-checked={props.isChecked}
    isDanger={props.isDanger}
    onClick={props.onClick}
  >
    {React.cloneElement(props.icon, { boxSize: "16px" })}
    <span>{props.children}</span>
    {props.isChecked === undefined ? null : (
      <Check isChecked={props.isChecked}>
        {props.isChecked ? <Icon.Check boxSize="12px" /> : null}
      </Check>
    )}
    {props.hasMore ? <Icon.ChevronRight boxSize="14px" /> : null}
  </Item>
);

export const MenuSeparator = styled.div`
  height: 1px;
  margin: 5px 10px;
  background: ${ds.colors.border};
`;

const Container = styled.div<{ canShrink: boolean }>`
  position: relative;
  display: flex;
  flex-shrink: ${(p) => (p.canShrink ? 1 : 0)};
  min-width: ${(p) => (p.canShrink ? "0" : "auto")};
`;

const Trigger = styled.button`
  ${controlBase}
  justify-content: center;
  width: 32px;
  height: auto;
  min-height: 32px;
  padding: 0;

  &[aria-expanded="true"] {
    background: ${ds.colors.selected};
    color: ${ds.colors.textPrimary};
  }
`;

const List = styled.div`
  ${floatingSurface}
  position: absolute;
  z-index: 100;
  width: max-content;
  min-width: 240px;
  max-width: calc(100vw - ${2 * MARGIN}px);
  padding: 5px;
  background: ${ds.colors.surface};
`;

const Item = styled.button<{ isDanger?: boolean }>`
  ${controlBase}
  display: flex;
  width: 100%;
  height: 36px;
  color: ${(p) => (p.isDanger ? ds.colors.danger : ds.colors.textPrimary)};
  text-align: left;

  > span:first-of-type {
    flex: 1;
  }

  > svg {
    flex-shrink: 0;
  }

  &:hover {
    background: ${(p) =>
      p.isDanger ? ds.colors.dangerMuted : ds.colors.hover};
    color: ${(p) => (p.isDanger ? ds.colors.danger : ds.colors.textPrimary)};
  }
`;

const Check = styled.span<{ isChecked: boolean }>`
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  margin-left: 12px;
  border: 1px solid
    ${(p) => (p.isChecked ? ds.colors.accent : ds.colors.borderStrong)};
  border-radius: 5px;
  background: ${(p) => (p.isChecked ? ds.colors.accent : "transparent")};
  color: ${ds.colors.onAccent};
`;
