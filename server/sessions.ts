import { randomUUID } from "crypto";
import type { Maps } from "./maps";
import type { Settings } from "./settings";
import type { Sounds } from "./sounds";

/** Séance en préparation ou en cours. Ses cartes : `sessionSceneIds`. */
export type CurrentSession = {
  id: string;
  title: string;
  notes: string;
  createdAt: number;
  /** Cartes projetées depuis le début de la séance. */
  playedMapIds: Array<string>;
};

export type PastSession = {
  id: string;
  title: string;
  notes: string;
  endedAt: number;
  scenes: Array<{ mapId: string; title: string; isPlayed: boolean }>;
  recordingIds: Array<string>;
};

export const getCurrentSession = (settings: Settings): CurrentSession => {
  const session = settings.get("session");
  if (session) return session;
  const created: CurrentSession = {
    id: randomUUID(),
    title: "",
    notes: "",
    createdAt: Date.now(),
    playedMapIds: [],
  };
  settings.set("session", created);
  return created;
};

export const updateCurrentSession = (
  settings: Settings,
  patch: { title?: string; notes?: string }
): CurrentSession => {
  const session = getCurrentSession(settings);
  const updated = {
    ...session,
    title: patch.title?.slice(0, 200) ?? session.title,
    notes: patch.notes ?? session.notes,
  };
  settings.set("session", updated);
  return updated;
};

/** Range la séance et en ouvre une nouvelle, vide. */
export const closeCurrentSession = (
  deps: { settings: Settings; maps: Maps },
  params: { title: string; recordings: ReadonlyArray<Recording> }
): PastSession => {
  const session = getCurrentSession(deps.settings);
  const sceneIds = deps.settings.get("sessionSceneIds");
  // une carte lancée sans avoir été prévue fait aussi partie de la séance
  // projetée depuis la séance d'avant, elle a servi à celle-ci aussi
  const liveMapId = deps.settings.get("currentMapId");
  const playedMapIds = new Set([
    ...session.playedMapIds,
    ...(liveMapId ? [liveMapId] : []),
  ]);
  const mapIds = Array.from(new Set([...sceneIds, ...playedMapIds]));
  const past: PastSession = {
    // un autre objet que la séance en cours, pour le client
    id: randomUUID(),
    title: params.title.trim().slice(0, 200),
    notes: session.notes,
    endedAt: Date.now(),
    scenes: mapIds.flatMap((mapId) => {
      const map = deps.maps.get(mapId);
      return map
        ? [
            {
              mapId,
              title: map.title,
              isPlayed: playedMapIds.has(mapId),
            },
          ]
        : [];
    }),
    recordingIds: params.recordings
      .filter((recording) => recording.createdAt >= session.createdAt)
      .map((recording) => recording.id),
  };
  deps.settings.setMany({
    pastSessions: [past, ...deps.settings.get("pastSessions")],
    sessionSceneIds: [],
    session: null,
  });
  getCurrentSession(deps.settings);
  return past;
};

type Recording = { id: string; createdAt: number };

export const deletePastSession = (settings: Settings, id: string) =>
  settings.set(
    "pastSessions",
    settings.get("pastSessions").filter((session) => session.id !== id)
  );

/**
 * Une carte vient d'être montrée aux joueurs : elle compte pour la séance, les
 * héros y arrivent comme ils étaient sur la précédente, et ses ambiances
 * remplacent les autres.
 */
export const onMapProjected = async (
  deps: { settings: Settings; maps: Maps; sounds: Sounds },
  mapId: string,
  previousMapId: string | null
): Promise<{ isNewInSession: boolean }> => {
  deps.sounds.followMap(mapId, previousMapId);
  await deps.maps.bringHeroes(previousMapId, mapId);
  const session = getCurrentSession(deps.settings);
  if (session.playedMapIds.includes(mapId)) return { isNewInSession: false };
  deps.settings.set("session", {
    ...session,
    playedMapIds: [...session.playedMapIds, mapId],
  });
  return { isNewInSession: true };
};
