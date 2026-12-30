import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "../design-system";
import { APP_VERSION } from "../version";

/** Le numéro de version, qui accompagne le logo. */
export const VersionTag = (): React.ReactElement => (
  <Tag title={`Navis, version ${APP_VERSION}`}>v{APP_VERSION}</Tag>
);

const Tag = styled.small`
  color: ${ds.colors.textMuted};
  font-size: 11px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  white-space: nowrap;
`;
