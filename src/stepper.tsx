import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "./design-system";
import { controlBase } from "./ui";
import * as Icon from "./feather-icons";

/** Un petit nombre, réglé par − et +. */
export const Stepper = (props: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  /** Ce qui s'affiche, « 3 tours » par exemple. */
  format?: (value: number) => string;
  isLarge?: boolean;
}): React.ReactElement => (
  <Container role="group" aria-label={props.label} isLarge={props.isLarge}>
    <button
      type="button"
      aria-label={`${props.label} : moins`}
      disabled={props.value <= props.min}
      onClick={() => props.onChange(props.value - 1)}
    >
      <Icon.Minus boxSize="14px" />
    </button>
    <output>{props.format?.(props.value) ?? props.value}</output>
    <button
      type="button"
      aria-label={`${props.label} : plus`}
      disabled={props.value >= props.max}
      onClick={() => props.onChange(props.value + 1)}
    >
      <Icon.Plus boxSize="14px" />
    </button>
  </Container>
);

const Container = styled.div<{ isLarge?: boolean }>`
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  border-radius: ${ds.radii.md};
  background: ${ds.colors.hover};
  color: ${ds.colors.textPrimary};
  font-size: ${(p) => (p.isLarge ? "15px" : "13px")};
  font-variant-numeric: tabular-nums;

  > button {
    ${controlBase}
    justify-content: center;
    width: ${(p) => (p.isLarge ? "44px" : "28px")};
    height: ${(p) => (p.isLarge ? "44px" : "28px")};
    padding: 0;
  }

  > output {
    min-width: 22px;
    text-align: center;
    white-space: nowrap;
  }
`;
