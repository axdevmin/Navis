import * as React from "react";
import styled from "@emotion/styled/macro";
import { ApiError, requestApi } from "../api";
import { CompassGate } from "../brand/compass-gate";
import { UPRIGHT } from "../brand/compass-stage";
import { usePointingNeedle } from "../brand/use-pointing-needle";
import { ds } from "../design-system";
import { ofGameMaster } from "../game-master";
import * as Icon from "../feather-icons";
import { useHash } from "../hooks/use-hash";
import { buildAdminUrl, buildTableUrl, buildUrl } from "../public-url";
import { ConnectionLostScreen, SplashScreen } from "../splash-screen";
import { getGameMasterToken, getLastTableId, TableInfo } from "../table";
import { controlBase } from "../ui";
import { formatLastPlayed } from "./format-last-played";
import { IdeaBox } from "./idea-box";

const RETRY_MS = 2500;
/** Une table peut se mettre à jouer pendant qu'on regarde la liste. */
const REFRESH_MS = 30_000;
/** Au-delà, un téléphone a besoin de la place de la boussole. */
const MAX_BESIDE_ROSE = 3;

const IDEAS_HASH = "#idees";

const useTables = () => {
  const [tables, setTables] = React.useState<TableInfo[] | null>(null);
  const [isLost, setIsLost] = React.useState(false);

  React.useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;
    let isCurrent = true;
    const load = () =>
      requestApi<TableInfo[]>("/tables").then(
        (result) => {
          if (!isCurrent) return;
          setTables(result);
          setIsLost(false);
          timeout = setTimeout(load, REFRESH_MS);
        },
        (_: ApiError) => {
          if (!isCurrent) return;
          setIsLost(true);
          timeout = setTimeout(load, RETRY_MS);
        }
      );
    load();
    return () => {
      isCurrent = false;
      clearTimeout(timeout);
    };
  }, []);

  return { tables, isLost };
};

/** L'arrivée sur Navis : choisir sa table. */
export const HomePage = (): React.ReactElement => {
  const { tables, isLost } = useTables();
  const { centerRef, needle, handlers } = usePointingNeedle();
  const isIdeas = useHash() === IDEAS_HASH;

  if (tables === null) {
    return isLost ? (
      <ConnectionLostScreen />
    ) : (
      <SplashScreen text="Ouverture de Navis" />
    );
  }

  if (isIdeas) {
    return (
      <CompassGate
        key="ideas"
        title="Boîte à idées"
        needle={needle}
        centerRef={centerRef}
        isLong
      >
        <Content {...handlers}>
          <IdeaBox />
          <Footer>
            <FooterLink href={buildUrl("/#tables")}>
              <Icon.ChevronLeft boxSize="16px" />
              Revenir aux tables
            </FooterLink>
          </Footer>
        </Content>
      </CompassGate>
    );
  }

  const lastTableId = getLastTableId();
  return (
    <CompassGate
      key="tables"
      title={tables.length === 0 ? "Bienvenue sur Navis" : "Votre table"}
      needle={needle}
      centerRef={centerRef}
      isLong={tables.length > MAX_BESIDE_ROSE}
    >
      <Content {...handlers}>
        {tables.length === 0 ? (
          <Empty>
            Aucune table n'est affichée ici. Demandez l'adresse de la vôtre à
            votre MJ.
          </Empty>
        ) : (
          <List>
            {tables.map((table) => (
              <Row key={table.id}>
                <TableLink href={buildTableUrl("", table.slug)}>
                  <Name>{table.name}</Name>
                  {table.description ? (
                    <Description>{table.description}</Description>
                  ) : null}
                  <Details>
                    {table.isPlaying ? (
                      <Live>En jeu</Live>
                    ) : (
                      <span>{formatLastPlayed(table.lastPlayedAt)}</span>
                    )}
                    {table.gameMaster ? (
                      <span>Menée par {table.gameMaster}</span>
                    ) : null}
                  </Details>
                  {table.id === lastTableId ? <Resume>Reprendre</Resume> : null}
                </TableLink>
                <RowActions>
                  <LeadLink
                    href={buildTableUrl("/mj", table.slug)}
                    aria-label={`Mener ${table.name}`}
                    title={`Mener la partie : l'écran ${ofGameMaster(
                      table.gameMaster
                    )}`}
                    // cet appareil est celui de son MJ
                    data-is-mine={getGameMasterToken(table) !== ""}
                  >
                    <Icon.Crown boxSize="16px" />
                    Mener
                  </LeadLink>
                  <RowLink
                    href={buildAdminUrl(table.id)}
                    aria-label={`Administrer ${table.name}`}
                    title="Administrer la table"
                  >
                    <Icon.Settings boxSize="16px" />
                  </RowLink>
                </RowActions>
              </Row>
            ))}
          </List>
        )}
        <Footer>
          <FooterLink href={buildUrl(`/${IDEAS_HASH}`)}>
            <Icon.Lightbulb boxSize="16px" />
            Boîte à idées
          </FooterLink>
          <FooterLink href={buildUrl("/admin")}>
            <Icon.Settings boxSize="16px" />
            Administration
          </FooterLink>
        </Footer>
      </Content>
    </CompassGate>
  );
};

/** S'arrête avant l'anneau de la boussole, dont les traits gêneraient. */
const Content = styled.div`
  max-width: max(320px, calc(68vw - 47vmin - clamp(24px, 5vw, 72px) - 24px));

  ${UPRIGHT} {
    max-width: none;
  }
`;

const Empty = styled.p`
  max-width: 46ch;
  margin: 0;
  font-size: 16px;
  line-height: 1.55;
  color: ${ds.colors.textSecondary};
`;

const List = styled.ul`
  margin: 0 -16px;
  padding: 0;
  list-style: none;
`;

const Row = styled.li`
  display: flex;
  align-items: center;
  border-radius: ${ds.radii.lg};
  transition: background ${ds.transitions.base};

  & + & {
    margin-top: 4px;
  }

  &:hover,
  &:focus-within {
    background: ${ds.colors.hover};
  }
`;

const focusRing = `
  &:focus-visible {
    outline: 2px solid ${ds.colors.accent};
    outline-offset: -2px;
  }
`;

const TableLink = styled.a`
  flex: 1;
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  column-gap: 16px;
  padding: 14px 8px 14px 16px;
  border-radius: ${ds.radii.lg};
  color: ${ds.colors.textPrimary};
  text-decoration: none;
  ${focusRing}
`;

const Name = styled.span`
  grid-column: 1;
  font-size: 19px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: -0.01em;
  overflow-wrap: anywhere;
`;

const Description = styled.span`
  grid-column: 1;
  margin-top: 3px;
  font-size: 14px;
  line-height: 1.45;
  color: ${ds.colors.textSecondary};
  overflow-wrap: anywhere;
`;

const Details = styled.span`
  grid-column: 1;
  display: flex;
  flex-wrap: wrap;
  gap: 2px 16px;
  margin-top: 5px;
  font-size: 13px;
  line-height: 1.45;
  color: ${ds.colors.textMuted};
`;

const Live = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-weight: 500;
  color: ${ds.colors.success};

  &::before {
    content: "";
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: currentColor;
  }
`;

const Resume = styled.span`
  grid-column: 2;
  grid-row: 1 / span 3;
  font-size: 14px;
  font-weight: 500;
  color: ${ds.colors.accent};
`;

const RowActions = styled.div`
  display: flex;
  flex-shrink: 0;
  gap: 6px;
  margin-right: 12px;
`;

const RowLink = styled.a`
  ${controlBase}
  justify-content: center;
  min-width: 44px;
  height: 40px;
  background: ${ds.colors.surfaceHover};
  text-decoration: none;
  ${focusRing}

  &:hover {
    background: ${ds.colors.surfaceActive};
    color: ${ds.colors.textPrimary};
  }
`;

/** Pour celui qui mène : discret, sauf sur son propre appareil. */
const LeadLink = styled(RowLink)`
  gap: 7px;
  padding: 0 14px;
  background: transparent;
  box-shadow: inset 0 0 0 1px ${ds.colors.borderStrong};

  > svg {
    color: ${ds.colors.accent};
  }

  &[data-is-mine="true"] {
    box-shadow: inset 0 0 0 1px ${ds.colors.accentBorder};
    color: ${ds.colors.accent};
  }

  &:hover {
    background: ${ds.colors.accent};
    box-shadow: none;
    color: ${ds.colors.onAccent};

    > svg {
      color: inherit;
    }
  }
`;

const Footer = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  margin: 28px -10px 0;
`;

const FooterLink = styled.a`
  ${controlBase}
  height: 40px;
  font-size: 14px;
  text-decoration: none;
  ${focusRing}
`;
