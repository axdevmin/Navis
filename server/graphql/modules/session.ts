import { pipe } from "fp-ts/lib/function";
import * as RT from "fp-ts/lib/ReaderTask";
import { t, GraphQLContextType } from "../factory";
import * as auth from "../../auth";
import { GraphQLMapType } from "./map";
import { invalidateResourcesRT } from "../../live-query-store";
import type { SessionRecording } from "../../session-recordings";
import {
  CurrentSession,
  PastSession,
  closeCurrentSession,
  deletePastSession,
  getCurrentSession,
  updateCurrentSession,
} from "../../sessions";

/** Tout ce qui touche aux séances est réservé au MJ. */
const asDm = <T>(
  run: (context: GraphQLContextType) => T,
  invalidated: Array<string> = []
) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<GraphQLContextType>()),
    RT.map(run),
    RT.chainW((result) =>
      pipe(
        invalidateResourcesRT(invalidated),
        RT.map(() => result)
      )
    )
  );

const GraphQLSessionType = t.objectType<CurrentSession>({
  name: "Session",
  description: "La séance que le MJ prépare ou joue.",
  fields: () => [
    t.field({ name: "id", type: t.NonNull(t.ID) }),
    t.field({ name: "title", type: t.NonNull(t.String) }),
    t.field({ name: "notes", type: t.NonNull(t.String) }),
    t.field({
      name: "playedMapIds",
      type: t.NonNull(t.List(t.NonNull(t.ID))),
    }),
  ],
});

const GraphQLPastSceneType = t.objectType<PastSession["scenes"][number]>({
  name: "PastScene",
  fields: () => [
    t.field({ name: "mapId", type: t.NonNull(t.ID) }),
    t.field({
      name: "title",
      type: t.NonNull(t.String),
      // la carte a pu changer de nom ; supprimée, il reste celui d'alors
      resolve: (scene, _, { maps }) =>
        maps.get(scene.mapId)?.title ?? scene.title,
    }),
    t.field({ name: "isPlayed", type: t.NonNull(t.Boolean) }),
    t.field({
      name: "map",
      description: "La carte telle qu'elle est aujourd'hui, si elle existe.",
      type: GraphQLMapType,
      resolve: (scene, _, { maps }) => maps.get(scene.mapId),
    }),
  ],
});

const GraphQLPastRecordingType = t.objectType<SessionRecording>({
  name: "PastRecording",
  fields: () => [
    t.field({ name: "id", type: t.NonNull(t.ID) }),
    t.field({ name: "date", type: t.NonNull(t.String) }),
    t.field({ name: "durationSeconds", type: t.NonNull(t.Float) }),
    t.field({
      name: "isPublished",
      type: t.NonNull(t.Boolean),
      resolve: (recording) => recording.status === "published",
    }),
  ],
});

const GraphQLPastSessionType = t.objectType<PastSession>({
  name: "PastSession",
  fields: () => [
    t.field({ name: "id", type: t.NonNull(t.ID) }),
    t.field({ name: "title", type: t.NonNull(t.String) }),
    t.field({ name: "notes", type: t.NonNull(t.String) }),
    t.field({ name: "endedAt", type: t.NonNull(t.Float) }),
    t.field({
      name: "scenes",
      type: t.NonNull(t.List(t.NonNull(GraphQLPastSceneType))),
    }),
    t.field({
      name: "recordings",
      description: "Ceux qui existent encore.",
      type: t.NonNull(t.List(t.NonNull(GraphQLPastRecordingType))),
      resolve: (session, _, { sessionRecordings }) =>
        sessionRecordings
          .list()
          .filter((recording) => session.recordingIds.includes(recording.id)),
    }),
  ],
});

export const queryFields = [
  t.field({
    name: "currentSession",
    description: "The session being prepared or played (DM only).",
    type: t.NonNull(GraphQLSessionType),
    resolve: (_, __, context) =>
      RT.run(
        asDm(({ settings }) => getCurrentSession(settings)),
        context
      ),
  }),
  t.field({
    name: "pastSessions",
    description: "Closed sessions, most recent first (DM only).",
    type: t.NonNull(t.List(t.NonNull(GraphQLPastSessionType))),
    resolve: (_, __, context) =>
      RT.run(
        asDm(({ settings }) => settings.get("pastSessions")),
        context
      ),
  }),
];

export const mutationFields = [
  t.field({
    name: "sessionUpdate",
    type: t.NonNull(GraphQLSessionType),
    args: {
      input: t.arg(
        t.NonNullInput(
          t.inputObjectType({
            name: "SessionUpdateInput",
            fields: () => ({
              title: { type: t.String },
              notes: { type: t.String },
            }),
          })
        )
      ),
    },
    resolve: (_, { input }, context) =>
      RT.run(
        asDm(
          ({ settings }) =>
            updateCurrentSession(settings, {
              title: input.title ?? undefined,
              notes: input.notes ?? undefined,
            }),
          ["Query.currentSession"]
        ),
        context
      ),
  }),
  t.field({
    name: "sessionClose",
    description: "Archive the session and open a new, empty one.",
    type: t.NonNull(GraphQLPastSessionType),
    args: {
      input: t.arg(
        t.NonNullInput(
          t.inputObjectType({
            name: "SessionCloseInput",
            fields: () => ({ title: { type: t.NonNullInput(t.String) } }),
          })
        )
      ),
    },
    resolve: (_, { input }, context) =>
      RT.run(
        asDm(
          (deps) =>
            closeCurrentSession(deps, {
              title: input.title,
              recordings: deps.sessionRecordings.list(),
            }),
          ["Query.currentSession", "Query.pastSessions", "Query.sessionScenes"]
        ),
        context
      ),
  }),
  t.field({
    name: "pastSessionDelete",
    type: t.NonNull(t.Boolean),
    args: {
      input: t.arg(
        t.NonNullInput(
          t.inputObjectType({
            name: "PastSessionDeleteInput",
            fields: () => ({ id: { type: t.NonNullInput(t.ID) } }),
          })
        )
      ),
    },
    resolve: (_, { input }, context) =>
      RT.run(
        asDm(
          ({ settings }) => {
            deletePastSession(settings, input.id);
            return true;
          },
          ["Query.pastSessions"]
        ),
        context
      ),
  }),
];
