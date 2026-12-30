import * as React from "react";
import styled from "@emotion/styled/macro";
import { ApiError, requestApi } from "../api";
import {
  CompassGate,
  FieldLabel,
  Footnote,
  TextField,
} from "../brand/compass-gate";
import * as Button from "../button";
import { ds } from "../design-system";
import * as Icon from "../feather-icons";
import { ofGameMaster, toGameMaster } from "../game-master";
import { useHash } from "../hooks/use-hash";
import { buildUrl } from "../public-url";
import { ConnectionLostScreen, SplashScreen } from "../splash-screen";
import { Notice, NoticeTone, Paragraph } from "../table-settings/fields";
import { formatBytes } from "../table-settings/format";
import { TableSettings } from "../table-settings/table-settings";
import type {
  SettingsRequest,
  TableSettingsData,
} from "../table-settings/types";
import { controlBase } from "../ui";
import { ArchiveTable } from "./archive-table";
import { CreatedTable, CreateTable } from "./create-table";
import { GameMasterAdmin } from "./game-master-admin";
import { IdeasEditor } from "./ideas-editor";
import {
  AdminTopBar,
  focusRing,
  Heading,
  HeaderLink,
  LoginError,
  LoginForm,
  Main,
  NARROW,
  Page,
  TableHeader,
} from "./layout";

const TOKEN_KEY = "navis.adminToken";
const RETRY_MS = 2500;
const REFRESH_MS = 20_000;

type Overview = {
  tables: TableSettingsData[];
  freeBytes: number | null;
};

/** Toutes les tables de ce serveur, réservé à qui l'administre. */
export const AdminPage = (): React.ReactElement => {
  const [token, setToken] = React.useState(
    () => window.localStorage.getItem(TOKEN_KEY) ?? ""
  );
  const [access, setAccess] = React.useState<
    "loading" | "lost" | "disabled" | "refused" | "open"
  >("loading");

  const changeToken = React.useCallback((next: string) => {
    if (next === "") window.localStorage.removeItem(TOKEN_KEY);
    else window.localStorage.setItem(TOKEN_KEY, next);
    setToken(next);
  }, []);

  React.useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;
    let isCurrent = true;
    const check = () =>
      requestApi<{ hasAdmin: boolean; isAdmin: boolean }>("/admin/auth", {
        token,
      }).then(
        ({ hasAdmin, isAdmin }) => {
          if (!isCurrent) return;
          setAccess(!hasAdmin ? "disabled" : isAdmin ? "open" : "refused");
        },
        () => {
          if (!isCurrent) return;
          setAccess("lost");
          timeout = setTimeout(check, RETRY_MS);
        }
      );
    check();
    return () => {
      isCurrent = false;
      clearTimeout(timeout);
    };
  }, [token]);

  const tableId = useHash().slice(1);
  // une table : son MJ y entre aussi, avec le sien
  const orGameMaster = (page: React.ReactElement, canBeAdmin: boolean) => (
    <GameMasterAdmin
      key={tableId}
      tableId={tableId}
      onAdmin={canBeAdmin ? changeToken : null}
      fallback={page}
    />
  );

  switch (access) {
    case "loading":
      return <SplashScreen text="Ouverture de l'administration" />;
    case "lost":
      return <ConnectionLostScreen />;
    case "disabled":
      return orGameMaster(
        <CompassGate title="Administration fermée" needle="lost">
          <Footnote style={{ marginTop: 0, fontSize: 16, maxWidth: "52ch" }}>
            Ce serveur n'a pas de mot de passe administrateur. Ajoutez la
            variable <strong>ADMIN_PASSWORD</strong> à sa configuration, puis
            redémarrez Navis. <a href={buildUrl("/")}>Revenir à l'accueil</a>
          </Footnote>
        </CompassGate>,
        false
      );
    case "refused":
      return orGameMaster(<AdminLogin onLogIn={changeToken} />, true);
    case "open":
      return (
        <Dashboard
          token={token}
          onRefused={() => setAccess("refused")}
          onLogOut={() => {
            changeToken("");
            setAccess("refused");
          }}
        />
      );
  }
};

const AdminLogin = (props: { onLogIn: (token: string) => void }) => {
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [isLoading, setIsLoading] = React.useState(false);
  return (
    <CompassGate
      title="Administration"
      needle={isLoading ? "search" : error ? "lost" : "drift"}
    >
      <LoginForm
        onSubmit={async (ev) => {
          ev.preventDefault();
          setError(null);
          setIsLoading(true);
          try {
            const { token } = await requestApi<{ token: string }>(
              "/admin/auth",
              { method: "POST", body: { password } }
            );
            props.onLogIn(token);
          } catch (err) {
            setError((err as Error).message);
            setIsLoading(false);
          }
        }}
      >
        <FieldLabel htmlFor="admin-password">
          Mot de passe administrateur
        </FieldLabel>
        <TextField
          id="admin-password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(ev) => {
            setPassword(ev.target.value);
            setError(null);
          }}
          aria-invalid={error !== null}
          aria-describedby={error ? "admin-password-error" : undefined}
          autoFocus
        />
        {error ? (
          <LoginError id="admin-password-error" role="alert">
            {error}
          </LoginError>
        ) : null}
        <Button.Primary big type="submit" disabled={isLoading}>
          {isLoading ? "Connexion…" : "Entrer"}
        </Button.Primary>
      </LoginForm>
      <Footnote style={{ maxWidth: 380 }}>
        Vous êtes MJ d'une table ? Ses réglages s'ouvrent aussi depuis le menu
        de son écran du MJ, avec votre mot de passe.
        <br />
        <a href={buildUrl("/")}>Revenir à l'accueil</a>
      </Footnote>
    </CompassGate>
  );
};

// --- Tableau de bord -------------------------------------------------------

const getStatus = (
  table: TableSettingsData
): { text: string; tone: NoticeTone | "muted" } => {
  if (table.isArchived) return { text: "Archivée", tone: "muted" };
  if (table.status === "failed") {
    return { text: "Ne s'ouvre pas", tone: "danger" };
  }
  if (table.status === "restarting") {
    return { text: "Redémarre…", tone: "warning" };
  }
  if (!table.hasDmPassword) {
    return { text: "Sans mot de passe MJ", tone: "warning" };
  }
  const count = table.presence?.players ?? 0;
  if (count > 0) {
    return {
      text: count > 1 ? `En jeu, ${count} joueurs` : "En jeu, un joueur",
      tone: "success",
    };
  }
  if ((table.presence?.boards ?? 0) > 0) {
    return { text: "Plateau affiché", tone: "success" };
  }
  return {
    text: table.isListed ? "Ouverte" : "Ouverte, masquée",
    tone: "muted",
  };
};

/** Les autres vues ont pour adresse l'identifiant d'une table. */
const NEW_HASH = "#nouvelle";
const IDEAS_HASH = "#idees";

const Dashboard = (props: {
  token: string;
  onRefused: () => void;
  onLogOut: () => void;
}) => {
  const { token, onRefused } = props;
  const [overview, setOverview] = React.useState<Overview | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const hash = useHash();
  const [created, setCreated] = React.useState<CreatedTable | null>(null);

  const request = React.useCallback(
    async <T,>(
      path: string,
      options?: { method?: string; body?: unknown }
    ): Promise<T> => {
      try {
        return await requestApi<T>(`/admin${path}`, { ...options, token });
      } catch (err) {
        if ((err as ApiError).status === 401) onRefused();
        throw err;
      }
    },
    [token, onRefused]
  );

  const refresh = React.useCallback(
    () =>
      request<Overview>("/tables").then(
        (next) => {
          setOverview(next);
          setError(null);
        },
        (err: Error) => setError(err.message)
      ),
    [request]
  );
  React.useEffect(() => {
    refresh();
    const interval = setInterval(() => {
      if (!document.hidden) refresh();
    }, REFRESH_MS);
    return () => clearInterval(interval);
  }, [refresh]);

  const updateTable = (table: TableSettingsData) =>
    setOverview(
      (current) =>
        current && {
          ...current,
          tables: current.tables.map((other) =>
            other.id === table.id ? table : other
          ),
        }
    );

  if (overview === null) {
    return error ? (
      <ConnectionLostScreen />
    ) : (
      <SplashScreen text="Ouverture de l'administration" />
    );
  }

  const table = overview.tables.find(({ id }) => hash === `#${id}`) ?? null;
  const hasView = table !== null || hash === NEW_HASH || hash === IDEAS_HASH;
  const active = overview.tables.filter(({ isArchived }) => !isArchived);
  const archived = overview.tables.filter(({ isArchived }) => isArchived);
  const open = (next: string) => {
    window.location.hash = next;
    setCreated(null);
  };

  const renderEntry = (entry: TableSettingsData) => {
    const status = getStatus(entry);
    return (
      <li key={entry.id}>
        <Entry
          type="button"
          aria-current={table?.id === entry.id ? "page" : undefined}
          onClick={() => open(entry.id)}
        >
          <strong>{entry.name}</strong>
          <EntryDetails>
            <Status data-tone={status.tone}>{status.text}</Status>
            {entry.gameMaster ? (
              <span>Menée par {entry.gameMaster}</span>
            ) : null}
          </EntryDetails>
        </Entry>
      </li>
    );
  };

  return (
    <Page>
      <AdminTopBar title="Administration" onLogOut={props.onLogOut} />
      <Columns data-has-view={hasView}>
        <Side aria-label="Tables">
          <Entries>{active.map(renderEntry)}</Entries>
          <SideButton
            type="button"
            aria-current={hash === NEW_HASH ? "page" : undefined}
            onClick={() => open(NEW_HASH)}
          >
            <Icon.Plus boxSize="16px" />
            Nouvelle table
          </SideButton>
          <SideButton
            type="button"
            aria-current={hash === IDEAS_HASH ? "page" : undefined}
            onClick={() => open(IDEAS_HASH)}
          >
            <Icon.Lightbulb boxSize="16px" />
            Boîte à idées
          </SideButton>
          {archived.length > 0 ? (
            <>
              <SideTitle>Archivées</SideTitle>
              <Entries>{archived.map(renderEntry)}</Entries>
            </>
          ) : null}
          {overview.freeBytes !== null ? (
            <Free>{formatBytes(overview.freeBytes)} libres sur le serveur</Free>
          ) : null}
        </Side>
        <Main>
          {hasView ? (
            <BackButton type="button" onClick={() => open("")}>
              <Icon.ChevronLeft boxSize="16px" />
              Toutes les tables
            </BackButton>
          ) : null}
          {error ? (
            <Padded>
              <Notice tone="danger">{error}</Notice>
            </Padded>
          ) : null}
          {table ? (
            <TableView
              key={table.id}
              table={table}
              created={created?.id === table.id ? created : null}
              request={request}
              onChange={updateTable}
            />
          ) : hash === NEW_HASH ? (
            <Padded>
              <CreateTable
                request={request}
                onCreated={async (next) => {
                  await refresh();
                  setCreated(next);
                  window.location.hash = next.id;
                }}
              />
            </Padded>
          ) : hash === IDEAS_HASH ? (
            <Padded>
              <IdeasEditor request={request} />
            </Padded>
          ) : (
            <Hello>
              <Heading>Choisissez une table</Heading>
              <Paragraph>
                Son nom, ses mots de passe, son wiki et son Nextcloud se règlent
                ici. Pour accueillir un autre MJ, créez-lui une table : ses
                cartes, ses notes et ses joueurs resteront à part des autres.
              </Paragraph>
            </Hello>
          )}
        </Main>
      </Columns>
    </Page>
  );
};

const TableView = (props: {
  table: TableSettingsData;
  created: CreatedTable | null;
  request: SettingsRequest;
  onChange: (table: TableSettingsData) => void;
}) => {
  const { table, request } = props;
  const [isReopening, setIsReopening] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const tableRequest = React.useCallback<SettingsRequest>(
    (path, options) => request(`/tables/${table.id}${path}`, options),
    [request, table.id]
  );
  return (
    <>
      <TableHeader>
        <Heading>{table.name}</Heading>
        {table.isArchived ? null : (
          <HeaderLink href={buildUrl(`/table-${table.slug}/mj`)}>
            <Icon.Crown boxSize="14px" />
            Écran {ofGameMaster(table.gameMaster)}
          </HeaderLink>
        )}
      </TableHeader>
      <Padded data-is-tight>
        {props.created ? (
          <CreatedNotice
            created={props.created}
            gameMaster={table.gameMaster}
          />
        ) : null}
        {table.status === "failed" && !table.isArchived ? (
          <Notice tone="danger">
            Cette table ne s'ouvre pas ; les autres ne sont pas touchées. Le
            journal du serveur dit pourquoi.{" "}
            <Button.Secondary
              small
              type="button"
              disabled={isReopening}
              onClick={async () => {
                setIsReopening(true);
                setError(null);
                try {
                  props.onChange(
                    await tableRequest("/reopen", { method: "POST" })
                  );
                } catch (err) {
                  setError((err as Error).message);
                }
                setIsReopening(false);
              }}
            >
              {isReopening ? "Ouverture…" : "Rouvrir"}
            </Button.Secondary>
          </Notice>
        ) : null}
        {error ? <Notice tone="danger">{error}</Notice> : null}
      </Padded>
      <TableSettings
        data={table}
        request={tableRequest}
        onChange={props.onChange}
        isAdmin
        initialTab={props.created ? "access" : "details"}
        extraTab={{
          name: "Archivage",
          content: (
            <ArchiveTable
              table={table}
              request={tableRequest}
              onChange={props.onChange}
            />
          ),
        }}
      />
    </>
  );
};

/** Seule occasion de relire le mot de passe du MJ. */
const CreatedNotice = (props: {
  created: CreatedTable;
  gameMaster: string;
}) => (
  <Notice tone="success">
    <strong>La table est ouverte.</strong> Donnez son adresse{" "}
    {toGameMaster(props.gameMaster)}, avec son mot de passe :{" "}
    <strong>{props.created.dmPassword}</strong>
    <br />
    Notez-le maintenant, il ne sera plus affiché.
  </Notice>
);

const Columns = styled.div`
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 288px minmax(0, 1fr);

  ${NARROW} {
    grid-template-columns: minmax(0, 1fr);

    /* la liste, ou ce qu'on y a choisi */
    &[data-has-view="true"] > nav,
    &[data-has-view="false"] > main {
      display: none;
    }
  }
`;

const Side = styled.nav`
  display: flex;
  flex-direction: column;
  padding: 12px;
  overflow-y: auto;
  border-right: 1px solid ${ds.colors.border};
  touch-action: pan-y;

  ${NARROW} {
    border-right: none;
  }
`;

const Entries = styled.ul`
  margin: 0 0 8px;
  padding: 0;
  list-style: none;
`;

const Entry = styled.button`
  display: block;
  width: 100%;
  padding: 10px 12px;
  border: none;
  border-radius: ${ds.radii.md};
  background: transparent;
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  text-align: left;
  cursor: pointer;
  transition: background ${ds.transitions.fast};
  ${focusRing}

  > strong {
    display: block;
    font-size: 14px;
    font-weight: 600;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }

  &:hover {
    background: ${ds.colors.hover};
  }

  &[aria-current] {
    background: ${ds.colors.selected};
  }
`;

const EntryDetails = styled.span`
  display: flex;
  flex-wrap: wrap;
  gap: 0 12px;
  font-size: 12.5px;
  line-height: 1.45;
  color: ${ds.colors.textMuted};
  overflow-wrap: anywhere;
`;

const Status = styled.span`
  &[data-tone="success"] {
    color: ${ds.colors.success};
  }
  &[data-tone="warning"] {
    color: ${ds.colors.warning};
  }
  &[data-tone="danger"] {
    color: #f87171;
  }
`;

const SideButton = styled.button`
  ${controlBase}
  flex-shrink: 0;
  width: 100%;
  height: 40px;
  padding: 0 12px;
  ${focusRing}

  &[aria-current] {
    background: ${ds.colors.selected};
    color: ${ds.colors.textPrimary};
  }
`;

const SideTitle = styled.h2`
  margin: 24px 12px 6px;
  font-size: 13px;
  font-weight: 500;
  color: ${ds.colors.textSecondary};
`;

const Free = styled.p`
  margin: auto 12px 4px;
  padding-top: 24px;
  font-size: 12.5px;
  color: ${ds.colors.textMuted};
`;

const BackButton = styled.button`
  ${controlBase}
  display: none;
  align-self: flex-start;
  height: 40px;
  margin: 8px 8px 0;
  ${focusRing}

  ${NARROW} {
    display: inline-flex;
  }
`;

const Padded = styled.div`
  max-width: 760px;
  padding: 24px 20px;
  overflow-y: auto;
  touch-action: pan-y;

  &[data-is-tight] {
    flex-shrink: 0;
    padding: 0 20px;
  }
`;

const Hello = styled.div`
  margin: auto;
  max-width: 440px;
  padding: 24px;
`;
