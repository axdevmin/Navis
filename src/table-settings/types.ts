/** Réglages d'une table, comme les rend le serveur à son MJ ou à l'admin. */
export type TableSettingsData = {
  id: string;
  slug: string;
  name: string;
  gameMaster: string;
  description: string;
  isDefault: boolean;
  isListed: boolean;
  isArchived: boolean;
  createdAt: number;
  lastPlayedAt: number | null;
  pcPassword: string | null;
  hasPcPassword: boolean;
  hasDmPassword: boolean;
  /** Le serveur autorise les pages d'Outline à être recopiées ici. */
  canMirror: boolean;
  suggestedDirectory: string;
  outline: null | {
    url: string;
    hasToken: boolean;
    tokenHint: string;
    charactersCollection: string;
    heroesFolder: string;
    isMirrored: boolean;
  };
  nextcloud: null | {
    url: string;
    user: string;
    hasPassword: boolean;
    directory: string;
  };
  status: "open" | "closed" | "restarting" | "failed";
  stats: null | {
    mapCount: number;
    characterCount: number;
    imageCount: number;
    sessionCount: number;
    recordedSeconds: number;
    diskBytes: number;
  };
  presence: null | { players: number; boards: number };
};

/** Appelle une route des réglages de la table affichée. */
export type SettingsRequest = <T = TableSettingsData>(
  path: string,
  options?: { method?: string; body?: unknown }
) => Promise<T>;

export type SectionProps = {
  data: TableSettingsData;
  request: SettingsRequest;
  onChange: (data: TableSettingsData) => void;
  /** L'administrateur peut aussi archiver, et viser une adresse interne. */
  isAdmin: boolean;
};
