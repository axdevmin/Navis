import type { Server as IOServer, Socket as IOSocket } from "socket.io";
import { recoverInterruptedRestore, RestoreSwap } from "../backups";
import { readCollectionId } from "../outline-space";
import type { YouTubeAudio } from "../youtube-audio";
import type { Access } from "./access";
import type { TableRecord, TableRegistry } from "./registry";
import type { Secrets } from "./secrets";
import { Table } from "./table";

export type TableStatus = "open" | "closed" | "restarting" | "failed";

type Entry = {
  status: TableStatus;
  table: Table | null;
  /** Une ouverture ou une fermeture à la fois. */
  queue: Promise<unknown>;
};

const PLAYED_EVERY_MS = 10 * 60 * 1000;
/** Un écran qui revient pendant un redémarrage retente à ce rythme. */
const RETRY_MS = 1000;

/** Ouvre, ferme et retrouve les tables de ce serveur. */
export class Tables {
  private deps: {
    registry: TableRegistry;
    access: Access;
    secrets: Secrets;
    io: IOServer;
    youTube: YouTubeAudio;
    baseUrl: string;
    isMirrorAllowed: boolean;
    isBackupAutomatic: boolean;
  };
  private entries = new Map<string, Entry>();

  constructor(deps: Tables["deps"]) {
    this.deps = deps;
  }

  private getEntry(id: string): Entry {
    const entry = this.entries.get(id);
    if (entry) return entry;
    const created: Entry = {
      status: "closed",
      table: null,
      queue: Promise.resolve(),
    };
    this.entries.set(id, created);
    return created;
  }

  private run<T>(id: string, process: (entry: Entry) => Promise<T>) {
    const entry = this.getEntry(id);
    const result = entry.queue.then(() => process(entry));
    entry.queue = result.catch(() => undefined);
    return result;
  }

  getStatus(id: string): TableStatus {
    return this.getEntry(id).status;
  }

  /** `null` si elle est fermée, ou en train de redémarrer. */
  getOpen(id: string): Table | null {
    const { status, table } = this.getEntry(id);
    return status === "open" ? table : null;
  }

  private async openNow(entry: Entry, record: TableRecord) {
    const { registry, ...deps } = this.deps;
    entry.table = await Table.open({
      ...deps,
      record,
      directory: registry.getDirectory(record),
      onPlayed: () => {
        const now = Date.now();
        if (now - (record.lastPlayedAt ?? 0) > PLAYED_EVERY_MS) {
          registry.touch(record.id, now);
        }
      },
      isSpaceTaken: (collectionId) =>
        registry
          .list()
          .some(
            (other) =>
              other !== record &&
              readCollectionId(registry.getDirectory(other)) === collectionId
          ),
      restore: (swap) => this.restore(record, swap),
    });
    entry.status = "open";
  }

  open(record: TableRecord): Promise<void> {
    return this.run(record.id, async (entry) => {
      if (entry.table !== null) return;
      try {
        recoverInterruptedRestore(this.deps.registry.getDirectory(record));
        await this.openNow(entry, record);
      } catch (err) {
        entry.status = "failed";
        throw err;
      }
    });
  }

  close(id: string): Promise<void> {
    return this.run(id, async (entry) => {
      const { table } = entry;
      entry.status = "closed";
      entry.table = null;
      await table?.close();
    });
  }

  /**
   * Une table abîmée ne doit pas empêcher les autres de jouer. La première,
   * si : le déploiement compte sur ce refus pour revenir en arrière.
   */
  async openAll() {
    const main = this.deps.registry.getDefault();
    await this.open(main);
    for (const record of this.deps.registry.list()) {
      if (record.isArchived || record === main) continue;
      await this.open(record).catch((err) =>
        console.error(`La table « ${record.name} » ne s'ouvre pas :`, err)
      );
    }
  }

  async closeAll() {
    await Promise.all(
      Array.from(this.entries.keys()).map((id) => this.close(id))
    );
  }

  /** Si les données remises ne s'ouvrent pas, on revient à celles d'avant. */
  private restore(record: TableRecord, swap: RestoreSwap) {
    this.run(record.id, async (entry) => {
      console.log(`Restauration de « ${record.name} »…`);
      const stop = async () => {
        const { table } = entry;
        entry.status = "restarting";
        entry.table = null;
        await table?.close();
      };
      try {
        await stop();
        try {
          await swap.apply();
          await this.openNow(entry, record);
        } catch (err) {
          console.error("Restauration annulée :", err);
          await stop();
          await swap.rollback();
          await this.openNow(entry, record);
          return;
        }
        await swap.commit();
        console.log("Restauration terminée.");
      } catch (err) {
        // rouvrir la table, ou relancer Navis, remet les données d'avant
        if (entry.table === null) entry.status = "failed";
        throw err;
      }
    }).catch((err) => console.error("Restauration :", err));
  }

  /** Relie un écran à la table qu'il demande. */
  authenticate(
    socket: IOSocket,
    message: { table?: unknown; token?: unknown; desiredRole?: unknown }
  ) {
    const { registry, access } = this.deps;
    const record =
      typeof message?.table === "string"
        ? registry.findBySlug(message.table)
        : null;
    const refuse = () => {
      socket.emit("unauthorized");
    };
    if (record === null || record.isArchived) return refuse();
    const role = access.getRole(
      record,
      typeof message.token === "string" ? message.token : null
    );
    if (role === null) return refuse();
    const table = this.getOpen(record.id);
    if (table === null) {
      // la connexion coupée, l'écran revient de lui-même
      setTimeout(() => socket.conn.close(), RETRY_MS).unref();
      return;
    }
    // un seul essai réussi par connexion : elle ne change jamais de table
    socket.removeAllListeners("authenticate");
    table.attach(socket, role, message.desiredRole);
    socket.emit("authenticated");
  }
}
