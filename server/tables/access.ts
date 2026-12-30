import { isSameText, Secrets, verifyPassword } from "./secrets";
import type { TableRecord, TableRegistry } from "./registry";

export type TableRole = "DM" | "PC";

/**
 * « session » : un écran ouvert. « media » : pour les images de carte, dont
 * l'adresse contient le jeton ; il ne permet rien d'autre.
 */
export type TokenUse = "session" | "media";

const ADMIN_SESSION_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Mots de passe et jetons. Un jeton porte la version du mot de passe qui l'a
 * donné : changer le mot de passe annule tous ceux d'avant.
 */
export class Access {
  private registry: TableRegistry;
  private secrets: Secrets;
  private adminPassword: string | null;

  constructor(deps: {
    registry: TableRegistry;
    secrets: Secrets;
    adminPassword: string | null;
  }) {
    this.registry = deps.registry;
    this.secrets = deps.secrets;
    this.adminPassword = deps.adminPassword;
  }

  /** Une table sans mot de passe est ouverte à tous : Navis lancé en local. */
  private getOpenRole(table: TableRecord): TableRole | null {
    if (table.access.dm.hash === null) return "DM";
    return table.access.pc.secret === null ? "PC" : null;
  }

  async isDmPassword(table: TableRecord, password: string): Promise<boolean> {
    const { hash } = table.access.dm;
    return hash !== null && (await verifyPassword(password, hash));
  }

  isPcPassword(table: TableRecord, password: string): boolean {
    const expected = this.registry.getPcPassword(table);
    return expected !== null && isSameText(password, expected);
  }

  async logIn(table: TableRecord, password: string): Promise<TableRole | null> {
    const trimmed = password.trim();
    // un clavier de téléphone ajoute souvent une espace à la fin
    for (const candidate of Array.from(new Set([password, trimmed]))) {
      if (await this.isDmPassword(table, candidate)) return "DM";
      if (this.isPcPassword(table, candidate)) return "PC";
    }
    const openRole = this.getOpenRole(table);
    // un mauvais mot de passe reste une erreur, même si les joueurs entrent
    // sans : sinon, celui du MJ s'essaierait sans limite
    return openRole === "DM" || trimmed === "" ? openRole : null;
  }

  private getVersion(table: TableRecord, role: TableRole) {
    return role === "DM" ? table.access.dm.version : table.access.pc.version;
  }

  createToken(
    table: TableRecord,
    role: TableRole,
    use: TokenUse = "session"
  ): string {
    const payload = `${role}.${use}.${table.id}.${this.getVersion(
      table,
      role
    )}`;
    return `${payload}.${this.secrets.sign(payload)}`;
  }

  getRole(
    table: TableRecord,
    token: string | null,
    use: TokenUse = "session"
  ): TableRole | null {
    const openRole = this.getOpenRole(table);
    if (openRole === "DM" || !token) return openRole;
    for (const role of ["DM", "PC"] as const) {
      if (isSameText(token, this.createToken(table, role, use))) return role;
    }
    return openRole;
  }

  // --- Administration -------------------------------------------------------

  get hasAdmin() {
    return this.adminPassword !== null;
  }

  private signAdmin(expiresAt: string) {
    // le mot de passe entre dans la signature : le changer annule les jetons
    return this.secrets.sign(`admin.${expiresAt}.${this.adminPassword}`);
  }

  logInAdmin(password: string): string | null {
    if (this.adminPassword === null) return null;
    if (!isSameText(password, this.adminPassword)) return null;
    const expiresAt = String(Date.now() + ADMIN_SESSION_MS);
    return `admin.${expiresAt}.${this.signAdmin(expiresAt)}`;
  }

  isAdmin(token: string | null): boolean {
    if (this.adminPassword === null || !token) return false;
    const [kind, expiresAt, signature] = token.split(".");
    return (
      kind === "admin" &&
      !!signature &&
      isSameText(signature, this.signAdmin(expiresAt)) &&
      Number(expiresAt) > Date.now()
    );
  }
}

/**
 * Freine qui essaie des mots de passe au hasard. Une table entière partage
 * souvent la même connexion : la limite laisse à chacun de se tromper.
 */
export class AttemptLimiter {
  private failures = new Map<string, Array<number>>();
  private max: number;
  private windowMs: number;
  private now: () => number;

  constructor({
    max = 15,
    windowMs = 5 * 60 * 1000,
    now = Date.now,
  }: { max?: number; windowMs?: number; now?: () => number } = {}) {
    this.max = max;
    this.windowMs = windowMs;
    this.now = now;
  }

  private getRecent(key: string): Array<number> {
    const since = this.now() - this.windowMs;
    return (this.failures.get(key) ?? []).filter((date) => date > since);
  }

  /** Secondes à attendre, 0 si l'essai est permis. */
  getDelay(key: string): number {
    const recent = this.getRecent(key);
    if (recent.length < this.max) return 0;
    return Math.ceil((recent[0] + this.windowMs - this.now()) / 1000);
  }

  /** Compté avant de vérifier : cent essais lancés d'un coup comptent tous. */
  begin(key: string) {
    if (this.failures.size > 10_000) {
      for (const other of Array.from(this.failures.keys())) {
        if (this.getRecent(other).length === 0) this.failures.delete(other);
      }
    }
    this.failures.set(key, [...this.getRecent(key), this.now()]);
  }

  succeed(key: string) {
    const recent = this.getRecent(key).slice(0, -1);
    if (recent.length === 0) this.failures.delete(key);
    else this.failures.set(key, recent);
  }
}
