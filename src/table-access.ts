import * as React from "react";
import { ApiError, requestApi } from "./api";
import { usePersistedState } from "./hooks/use-persisted-state";
import { ofGameMaster } from "./game-master";
import { getCurrentTable, getTableKey, setGameMasterToken } from "./table";

export type AccessScreen = "DM" | "PC";
type Role = "DM" | "PC" | null;

/** Un MJ peut aussi ouvrir l'écran des joueurs. */
const canEnter = (screen: AccessScreen, role: Role) =>
  role === "DM" || (role === "PC" && screen === "PC");

const RETRY_MS = 2500;

const LEGACY_PASSWORDS = { DM: "dmPassword", PC: "pcPassword" };

/**
 * Mot de passe retenu par la version d'avant les tables. Il sert une fois, le
 * temps d'obtenir un jeton, puis l'appareil l'oublie.
 */
const readLegacyPassword = (screen: AccessScreen): string | null => {
  if (!getCurrentTable()?.isDefault) return null;
  try {
    const password = JSON.parse(
      window.localStorage.getItem(LEGACY_PASSWORDS[screen]) ?? "null"
    );
    return typeof password === "string" && password !== "" ? password : null;
  } catch {
    return null;
  }
};
const forgetLegacyPassword = (screen: AccessScreen) =>
  window.localStorage.removeItem(LEGACY_PASSWORDS[screen]);

export type Pass = { token: string; role: Role };

/** Échange un mot de passe contre un jeton, seul retenu par l'appareil. */
export const logIn = async (
  screen: AccessScreen,
  password: string
): Promise<Pass> => {
  const { role, token } = await requestApi<{ role: Role; token: string }>(
    "/auth",
    { method: "POST", body: { password } }
  );
  if (screen === "DM" && role !== "DM") {
    throw new ApiError(
      401,
      "ERR_PLAYER_PASSWORD",
      `C'est le mot de passe des joueurs. Il faut ici celui ${ofGameMaster()}.`
    );
  }
  // entré par l'écran des joueurs, le MJ n'aura pas à le redire pour le sien
  if (role === "DM") setGameMasterToken(getCurrentTable()!, token);
  return { token, role };
};

let renewal: Promise<unknown> = Promise.resolve();
let applyRenewal: ((pass: Pass) => void) | null = null;

/**
 * Le MJ change son propre mot de passe : le serveur coupe tous les écrans de
 * MJ, le sien compris, juste avant de lui rendre un jeton neuf.
 */
export const renewAccess = <T extends { token?: string }>(
  request: Promise<T>
): Promise<T> => {
  renewal = request.then(
    ({ token }) => {
      if (token) applyRenewal?.({ token, role: "DM" });
    },
    () => undefined
  );
  return request;
};

export type TableAccess = {
  /** `lost` : le serveur ne répond pas, un nouvel essai suit. */
  status: "loading" | "lost" | "refused" | "open";
  token: string;
  /** Entré avec le mot de passe du MJ, même sur l'écran des joueurs. */
  isGameMaster: boolean;
  enter: (pass: Pass) => void;
  leave: () => void;
  /** `refused` parce que le mot de passe a changé, et non sur demande. */
  isExpired: boolean;
  /**
   * Le serveur a refusé ce jeton. Rend `true` s'il l'accepte finalement :
   * l'écran peut se présenter de nouveau.
   */
  onRefused: () => Promise<boolean>;
};

/** L'accès de cet appareil à la table, retenu d'une visite à l'autre. */
export const useTableAccess = (
  screen: AccessScreen,
  /** Donné par un lien (`?password=`) : il passe avant ce qui est retenu. */
  linkPassword: string | null = null
): TableAccess => {
  const [token, setToken] = usePersistedState<string>(
    getTableKey(screen === "DM" ? "dmToken" : "pcToken"),
    {
      encode: (value) => value,
      decode: (value) => (typeof value === "string" ? value : ""),
    }
  );
  const [status, setStatus] = React.useState<TableAccess["status"]>("loading");

  const [isExpired, setIsExpired] = React.useState(false);
  const [isGameMaster, setIsGameMaster] = React.useState(false);

  const latestToken = React.useRef(token);
  const enter = React.useCallback(
    (next: Pass) => {
      latestToken.current = next.token;
      setToken(next.token);
      setIsGameMaster(next.role === "DM");
      setStatus("open");
      setIsExpired(false);
    },
    [setToken]
  );

  React.useEffect(() => {
    let isCurrent = true;
    let timeout: ReturnType<typeof setTimeout>;

    const check = async (): Promise<Pass | null> => {
      const legacyPassword = token === "" ? readLegacyPassword(screen) : null;
      for (const password of [linkPassword, legacyPassword]) {
        if (!password) continue;
        try {
          const next = await logIn(screen, password);
          if (password === legacyPassword) forgetLegacyPassword(screen);
          return next;
        } catch (err) {
          if ((err as ApiError).isTemporary) throw err;
          // refusé : l'accès déjà retenu vaut peut-être encore
          if (password === legacyPassword && (err as ApiError).status === 401) {
            forgetLegacyPassword(screen);
          }
        }
      }
      const { role } = await requestApi<{ role: Role }>("/auth", { token });
      return canEnter(screen, role) ? { token, role } : null;
    };

    const run = () =>
      check().then(
        (next) => {
          if (!isCurrent) return;
          if (next === null) {
            setStatus("refused");
            return;
          }
          enter(next);
        },
        (err: ApiError) => {
          if (!isCurrent) return;
          if (!err.isTemporary) {
            setStatus("refused");
            return;
          }
          setStatus("lost");
          timeout = setTimeout(run, RETRY_MS);
        }
      );
    run();
    return () => {
      isCurrent = false;
      clearTimeout(timeout);
    };
    // une seule vérification, en arrivant : ensuite, c'est `enter` et `leave`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const forget = React.useCallback(() => {
    latestToken.current = "";
    setToken("");
    setStatus("refused");
  }, [setToken]);
  const leave = React.useCallback(() => {
    // entré avec le même mot de passe sur l'autre écran : l'appareil l'oublie
    // aussi, sinon l'écran du MJ resterait ouvert à qui le reprend
    for (const name of ["dmToken", "pcToken"].map(getTableKey)) {
      if (window.localStorage.getItem(name) === latestToken.current) {
        window.localStorage.removeItem(name);
      }
    }
    setIsExpired(false);
    forget();
  }, [forget]);

  React.useEffect(() => {
    applyRenewal = enter;
    return () => {
      applyRenewal = null;
    };
  }, [enter]);

  const isMounted = React.useRef(true);
  React.useEffect(
    () => () => {
      isMounted.current = false;
    },
    []
  );

  const onRefused = React.useCallback(async () => {
    // un jeton neuf est peut-être en route, ou déjà arrivé
    await renewal;
    while (isMounted.current) {
      const checked = latestToken.current;
      try {
        const { role } = await requestApi<{ role: Role }>("/auth", {
          token: checked,
        });
        // remplacé pendant la question : la réponse ne le concerne pas
        if (checked !== latestToken.current) continue;
        if (canEnter(screen, role)) return true;
        // avant `forget` : l'écran du MJ garde alors son enregistrement
        setIsExpired(true);
        forget();
        return false;
      } catch (err) {
        if ((err as ApiError).status === 404) {
          // la table est archivée : la page rechargée l'explique
          window.location.reload();
          return false;
        }
        // coupure ou redémarrage : cela ne dit rien du jeton
        await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
      }
    }
    return false;
  }, [screen, forget]);

  return { status, token, isGameMaster, enter, leave, isExpired, onRefused };
};
