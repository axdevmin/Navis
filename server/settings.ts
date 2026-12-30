import * as path from "path";
import * as fs from "fs-extra";
import type { CurrentSession, PastSession } from "./sessions";
import type { MapAmbience, SoundItem, SoundState } from "./sounds";
import type { SoundMood } from "./sound-moods";
import { setAsideSync, toJson, writeFileSafelySync } from "./write-file";

type SettingsEntity = {
  currentMapId: string | null;
  /** Cartes préparées pour la séance, dans l'ordre. */
  sessionSceneIds: Array<string>;
  session: CurrentSession | null;
  /** Séances terminées, la plus récente d'abord. */
  pastSessions: Array<PastSession>;
  /** Sons du MJ : YouTube et fichiers. */
  sounds: Array<SoundItem>;
  /** Ce qui se joue, et les volumes. */
  soundState: SoundState | null;
  /** Ambiances prêtes ; null : celles fournies, jamais retouchées. */
  soundMoods: Array<SoundMood> | null;
  /** Les ambiances de chaque carte, quand elle en a. */
  mapAmbiences: Record<string, MapAmbience>;
};

const defaultSettings: Readonly<SettingsEntity> = {
  currentMapId: null,
  sessionSceneIds: [],
  session: null,
  pastSessions: [],
  sounds: [],
  soundState: null,
  soundMoods: null,
  mapAmbiences: {},
};

export class Settings {
  private _settingsPath: string;
  private settings: SettingsEntity;
  private isClosed = false;
  constructor({ dataDirectory }: { dataDirectory: string }) {
    this._settingsPath = path.join(dataDirectory, "settings.json");
    this.settings = { ...defaultSettings, ...this.read() };
  }

  private read(): Partial<SettingsEntity> {
    let raw: string;
    try {
      raw = fs.readFileSync(this._settingsPath, "utf8");
    } catch (err) {
      // un disque qui refuse de lire n'est pas une table neuve
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
      writeFileSafelySync(this._settingsPath, toJson(defaultSettings));
      return {};
    }
    try {
      const settings = JSON.parse(raw);
      if (settings === null || typeof settings !== "object") {
        throw new Error("Ce ne sont pas des réglages.");
      }
      return settings;
    } catch (err) {
      // il contient peut-être encore les séances et les sons : on le garde
      const aside = setAsideSync(this._settingsPath);
      console.error(
        `[settings] Réglages illisibles, gardés ici : ${aside}`,
        err
      );
      writeFileSafelySync(this._settingsPath, toJson(defaultSettings));
      return {};
    }
  }

  get<TKey extends keyof SettingsEntity>(name: TKey): SettingsEntity[TKey] {
    return this.settings[name];
  }

  set<TKey extends keyof SettingsEntity>(
    name: TKey,
    value: SettingsEntity[TKey]
  ) {
    this.setMany({ [name]: value } as Partial<SettingsEntity>);
  }

  /** Plusieurs réglages en une seule écriture : tous, ou aucun. */
  setMany(values: Partial<SettingsEntity>) {
    Object.assign(this.settings, values);
    if (this.isClosed) return;
    writeFileSafelySync(this._settingsPath, toJson(this.settings));
  }

  /** Le fichier peut être remplacé : plus rien n'y est écrit. */
  close() {
    this.isClosed = true;
  }
}
