import * as React from "react";
import { ApiError, requestApi } from "../api";
import {
  CompassGate,
  FieldLabel,
  Footnote,
  TextField,
} from "../brand/compass-gate";
import * as Button from "../button";
import * as Icon from "../feather-icons";
import { ofGameMaster } from "../game-master";
import { buildTableUrl, buildUrl } from "../public-url";
import { ConnectionLostScreen, SplashScreen } from "../splash-screen";
import { getGameMasterToken, setGameMasterToken, TableInfo } from "../table";
import { Notice } from "../table-settings/fields";
import { TableSettings } from "../table-settings/table-settings";
import type {
  SettingsRequest,
  TableSettingsData,
} from "../table-settings/types";
import {
  AdminTopBar,
  HeaderLink,
  Heading,
  LoginError,
  LoginForm,
  Main,
  Page,
  TableHeader,
} from "./layout";

const RETRY_MS = 2500;

/** La table choisie à l'accueil ; `null` si elle n'y est pas affichée. */
const useListedTable = (tableId: string) => {
  const [state, setState] = React.useState<
    | { status: "loading" }
    | { status: "lost" }
    | { status: "ready"; table: TableInfo | null }
  >({ status: "loading" });
  React.useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;
    let isCurrent = true;
    const load = () =>
      requestApi<TableInfo[]>("/tables").then(
        (tables) => {
          if (!isCurrent) return;
          const table = tables.find(({ id }) => id === tableId) ?? null;
          setState({ status: "ready", table });
        },
        () => {
          if (!isCurrent) return;
          setState({ status: "lost" });
          timeout = setTimeout(load, RETRY_MS);
        }
      );
    load();
    return () => {
      isCurrent = false;
      clearTimeout(timeout);
    };
  }, [tableId]);
  return state;
};

/**
 * Une table choisie à l'accueil pour la régler : son MJ y entre avec son propre
 * mot de passe, et n'y voit qu'elle.
 */
export const GameMasterAdmin = (props: {
  tableId: string;
  /** Le mot de passe donné était celui de l'administrateur. */
  onAdmin: ((token: string) => void) | null;
  /** Pour les autres adresses. */
  fallback: React.ReactElement;
}): React.ReactElement => {
  const listed = useListedTable(props.tableId);
  if (props.tableId === "") return props.fallback;
  if (listed.status === "loading") {
    return <SplashScreen text="Ouverture de l'administration" />;
  }
  if (listed.status === "lost") return <ConnectionLostScreen />;
  if (listed.table === null) return props.fallback;
  return <TableAdmin table={listed.table} onAdmin={props.onAdmin} />;
};

const TableAdmin = (props: {
  table: TableInfo;
  onAdmin: ((token: string) => void) | null;
}) => {
  const { table } = props;
  const { slug } = table;
  const [token, setToken] = React.useState(() => getGameMasterToken(table));
  const [data, setData] = React.useState<TableSettingsData | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const keepToken = React.useCallback(
    (next: string) => {
      setGameMasterToken(table, next);
      setToken(next);
    },
    [table]
  );
  const request = React.useCallback<SettingsRequest>(
    async (path, options) => {
      try {
        return await requestApi(`/table/settings${path}`, {
          ...options,
          token,
          slug,
        });
      } catch (err) {
        if ((err as ApiError).status === 401) {
          setData(null);
          setToken("");
        }
        throw err;
      }
    },
    [token, slug]
  );

  React.useEffect(() => {
    if (token === "" || data !== null) return;
    let isCurrent = true;
    setError(null);
    request("").then(
      (next) => {
        if (isCurrent) setData(next);
      },
      (err: ApiError) => {
        if (isCurrent && err.status !== 401) setError(err.message);
      }
    );
    return () => {
      isCurrent = false;
    };
  }, [token, data, request]);

  if (token === "") {
    return (
      <TableLogin table={table} onEnter={keepToken} onAdmin={props.onAdmin} />
    );
  }
  if (data === null && error === null) {
    return <SplashScreen text="Ouverture de l'administration" />;
  }
  return (
    <Page>
      <AdminTopBar
        title="Administration"
        onLogOut={() => {
          setData(null);
          keepToken("");
        }}
      />
      <Main style={{ flex: 1 }}>
        <TableHeader>
          <Heading>{data?.name ?? table.name}</Heading>
          <HeaderLink href={buildTableUrl("/mj", data?.slug ?? slug)}>
            <Icon.Crown boxSize="14px" />
            Mener la partie
          </HeaderLink>
        </TableHeader>
        {data ? (
          <TableSettings
            data={data}
            request={request}
            onChange={setData}
            isAdmin={false}
            changeOwnPassword={async (sent) => {
              const next = await sent;
              if (next.token) keepToken(next.token);
              return next;
            }}
          />
        ) : (
          <div style={{ padding: "0 20px" }}>
            <Notice tone="danger">{error}</Notice>
          </div>
        )}
      </Main>
    </Page>
  );
};

const TableLogin = (props: {
  table: TableInfo;
  onEnter: (token: string) => void;
  onAdmin: ((token: string) => void) | null;
}) => {
  const { table, onAdmin } = props;
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [isLoading, setIsLoading] = React.useState(false);

  const logIn = async () => {
    const body = { password };
    let isPlayer = false;
    try {
      const { role, token } = await requestApi<{ role: string; token: string }>(
        "/auth",
        { method: "POST", body, slug: table.slug }
      );
      if (role === "DM") return props.onEnter(token);
      isPlayer = true;
    } catch (err) {
      if ((err as ApiError).status !== 401 || onAdmin === null) throw err;
    }
    if (onAdmin !== null) {
      try {
        const { token } = await requestApi<{ token: string }>("/admin/auth", {
          method: "POST",
          body,
        });
        return onAdmin(token);
      } catch (err) {
        if (!isPlayer) throw err;
      }
    }
    throw new Error(
      `C'est le mot de passe des joueurs. Il faut ici celui ${ofGameMaster(
        table.gameMaster
      )}.`
    );
  };

  return (
    <CompassGate
      title={table.name}
      needle={isLoading ? "search" : error ? "lost" : "drift"}
    >
      <LoginForm
        onSubmit={async (ev) => {
          ev.preventDefault();
          setError(null);
          setIsLoading(true);
          try {
            // cet écran disparaît : plus rien à mettre à jour ici
            await logIn();
          } catch (err) {
            setError((err as Error).message);
            setIsLoading(false);
          }
        }}
      >
        <FieldLabel htmlFor="table-password">
          Mot de passe {ofGameMaster(table.gameMaster)}
          {onAdmin ? " ou de l'administrateur" : null}
        </FieldLabel>
        <TextField
          id="table-password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(ev) => {
            setPassword(ev.target.value);
            setError(null);
          }}
          aria-invalid={error !== null}
          aria-describedby={error ? "table-password-error" : undefined}
          autoFocus
        />
        {error ? (
          <LoginError id="table-password-error" role="alert">
            {error}
          </LoginError>
        ) : null}
        <Button.Primary big type="submit" disabled={isLoading}>
          {isLoading ? "Connexion…" : "Régler la table"}
        </Button.Primary>
      </LoginForm>
      <Footnote style={{ maxWidth: 380 }}>
        <a href={buildUrl("/")}>Revenir à l'accueil</a>
      </Footnote>
    </CompassGate>
  );
};
