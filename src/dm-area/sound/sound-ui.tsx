import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import { controlBase } from "../../ui";

/** Ce que les parties de la barre de son ont en commun. */

export const Segments = styled.div`
  display: flex;
  flex-shrink: 0;
  gap: 2px;
  padding: 3px;
  border-radius: ${ds.radii.md};
  background: ${ds.colors.bg};
`;

export const Segment = styled.button`
  ${controlBase}
  flex: 1 1 auto;
  justify-content: center;
  height: 28px;
  padding: 0 6px;

  &[aria-selected="true"],
  &[aria-checked="true"] {
    background: ${ds.colors.selected};
    color: ${ds.colors.textPrimary};
  }
`;

export const Hint = styled.p`
  margin: 0;
  color: ${ds.colors.textSecondary};
  font-size: 12px;
  line-height: 1.5;
`;

/** Ce qui joue reste en vue pendant qu'on parcourt les sons. */
export const Scroller = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-height: 0;
  margin: 0 -14px -14px;
  padding: 0 14px 14px;
  overflow-y: auto;

  > * {
    flex-shrink: 0;
  }
`;
