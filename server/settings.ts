import * as path from "path";
import * as fs from "fs-extra";
import type { CurrentSession, PastSession } from "./sessions";
import type { MapAmbience, SoundItem, SoundState } from "./sounds";
import type { SoundMood } from "./sound-moods";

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
    let settings = {};
    try {
      const settingsRaw = fs.readFileSync(this._settingsPath, "utf8");
      settings = JSON.parse(settingsRaw);
    } catch (err) {
      fs.writeFileSync(
        this._settingsPath,
        JSON.stringify(defaultSettings, undefined, 2)
      );
    }

    this.settings = Object.assign({}, defaultSettings, settings);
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
    fs.writeFileSync(
      this._settingsPath,
      JSON.stringify(this.settings, undefined, 2)
    );
  }

  /** Le fichier peut être remplacé : plus rien n'y est écrit. */
  close() {
    this.isClosed = true;
  }
}
