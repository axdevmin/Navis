import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import { controlBase } from "../../ui";

/** Ce que la barre de son et l'onglet Son ont en commun. */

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
