import { buildApiUrl } from "./public-url";

export class ApiError extends Error {
  /** 0 : le serveur n'a pas répondu. */
  status: number;
  code: string | null;
  constructor(status: number, code: string | null, message: string) {
    super(message);
    // les classes dérivées d'Error perdent leur prototype une fois compilées
    Object.setPrototypeOf(this, ApiError.prototype);
    this.status = status;
    this.code = code;
  }
  /** Réessayer a des chances de marcher : coupure, ou table qui redémarre. */
  get isTemporary() {
    return this.status === 0 || this.status >= 500;
  }
}

/** Appelle l'API et rend `data`, ou lève l'erreur que donne le serveur. */
export const requestApi = async <T>(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
    /** Une autre table que celle affichée. */
    slug?: string;
  } = {}
): Promise<T> => {
  const response = await fetch(buildApiUrl(path, options.slug), {
    method: options.method ?? "GET",
    headers: {
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.body === undefined
        ? {}
        : { "Content-Type": "application/json" }),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  }).catch(() => {
    throw new ApiError(0, null, "Navis ne répond pas. Vérifiez votre réseau.");
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || body === null) {
    throw new ApiError(
      response.ok ? 502 : response.status,
      body?.error?.code ?? null,
      body?.error?.message ?? "Une erreur est survenue. Réessayez."
    );
  }
  return body.data;
};
