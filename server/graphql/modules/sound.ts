import { pipe } from "fp-ts/lib/function";
import * as RT from "fp-ts/lib/ReaderTask";
import { t, GraphQLContextType } from "../factory";
import * as auth from "../../auth";
import { invalidateResourcesRT } from "../../live-query-store";
import {
  MIXER_CHANNELS,
  MixerChannel,
  SOUND_OUTPUTS,
  SoundItem,
  SoundKind,
  SoundOutput,
  Sounds,
  SoundUsage,
  PlayedEffect,
} from "../../sounds";
import { AMBIENCE_VOLUME, SoundMood } from "../../sound-moods";
import type { Track } from "../../youtube-audio";

const asDm = <T>(
  run: (context: GraphQLContextType) => T | Promise<T>,
  invalidated: Array<string> = []
) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<GraphQLContextType>()),
    RT.chainW(
      (context): RT.ReaderTask<GraphQLContextType, T> =>
        () =>
        async () =>
          run(context)
    ),
    RT.chainW((result) =>
      pipe(
        invalidateResourcesRT(invalidated),
        RT.map(() => result)
      )
    )
  );

const enumOf = <T extends string>(name: string, values: ReadonlyArray<T>) =>
  t.enumType<T>({
    name,
    values: values.map((value) => ({ name: value, value })),
  });

const GraphQLSoundKindEnum = enumOf<SoundKind>("SoundKind", [
  "video",
  "playlist",
  "file",
]);
const GraphQLSoundUsageEnum = enumOf<SoundUsage>("SoundUsage", [
  "music",
  "ambience",
  "effect",
]);
const GraphQLSoundOutputEnum = enumOf<SoundOutput>(
  "SoundOutput",
  SOUND_OUTPUTS
);
const GraphQLMixerChannelEnum = enumOf<MixerChannel>(
  "MixerChannel",
  MIXER_CHANNELS
);

const GraphQLSoundTrackType = t.objectType<Track>({
  name: "SoundTrack",
  description: "Un titre d'une playlist YouTube.",
  fields: () => [
    t.field({
      name: "videoId",
      type: t.NonNull(t.String),
      resolve: ({ id }) => id,
    }),
    t.field({ name: "title", type: t.NonNull(t.String) }),
    t.field({
      name: "duration",
      description: "Secondes ; 0 si YouTube ne l'a pas dit.",
      type: t.NonNull(t.Float),
    }),
  ],
});

const GraphQLSoundItemType = t.objectType<SoundItem>({
  name: "SoundItem",
  description: "Un son que le MJ a ajouté : YouTube ou fichier.",
  fields: () => [
    t.field({ name: "id", type: t.NonNull(t.ID) }),
    t.field({ name: "kind", type: t.NonNull(GraphQLSoundKindEnum) }),
    t.field({ name: "usage", type: t.NonNull(GraphQLSoundUsageEnum) }),
    t.field({ name: "title", type: t.NonNull(t.String) }),
    t.field({ name: "source", type: t.NonNull(t.String) }),
    t.field({ name: "isFavorite", type: t.NonNull(t.Boolean) }),
    t.field({ name: "isCombat", type: t.NonNull(t.Boolean) }),
    t.field({ name: "mapIds", type: t.NonNull(t.List(t.NonNull(t.ID))) }),
    t.field({
      name: "tracks",
      type: t.NonNull(t.List(t.NonNull(GraphQLSoundTrackType))),
      resolve: (item, _, { sounds }) =>
        item.tracks ? sounds.getTracks(item) : [],
    }),
  ],
});

type PlayingMusic = NonNullable<ReturnType<Sounds["getPlaying"]>> & {
  /** Le MJ peut les cacher : un joueur lirait « Trahison du roi » trop tôt. */
  isTitleShown: boolean;
  isDm: boolean;
};

const GraphQLMusicStatusEnum = enumOf<"loading" | "ready" | "error">(
  "PlayingMusicStatus",
  ["loading", "ready", "error"]
);

const GraphQLMusicType = t.objectType<PlayingMusic>({
  name: "PlayingMusic",
  fields: () => [
    t.field({
      name: "itemId",
      type: t.NonNull(t.ID),
      resolve: ({ item }) => item.id,
    }),
    t.field({
      name: "kind",
      type: t.NonNull(GraphQLSoundKindEnum),
      resolve: ({ item }) => item.kind,
    }),
    t.field({
      name: "videoId",
      description: "Vidéo YouTube ; null pour un fichier.",
      type: t.String,
      resolve: ({ track }) => track?.id ?? null,
    }),
    t.field({
      name: "title",
      description: "Null si le MJ cache les titres aux joueurs.",
      type: t.String,
      resolve: ({ item, isTitleShown }) => (isTitleShown ? item.title : null),
    }),
    t.field({
      name: "trackTitle",
      description: "Le titre en cours, quand la musique est une playlist.",
      type: t.String,
      resolve: ({ item, track, isTitleShown }) =>
        isTitleShown && item.kind === "playlist" ? track?.title ?? null : null,
    }),
    t.field({
      name: "duration",
      description: "Secondes ; 0 quand elle est inconnue.",
      type: t.NonNull(t.Float),
      resolve: ({ item, track }) => track?.duration ?? item.duration ?? 0,
    }),
    t.field({
      name: "isLooping",
      description: "Seule, la musique tourne en boucle ; sinon, on enchaîne.",
      type: t.NonNull(t.Boolean),
      resolve: ({ item }, _, { sounds }) => sounds.getTracks(item).length < 2,
    }),
    t.field({
      name: "status",
      description:
        "Où en est la piste sur le serveur. Sans elle, l'écran qui joue lit la vidéo.",
      type: t.NonNull(GraphQLMusicStatusEnum),
      resolve: ({ status }) =>
        status.type === "missing" ? "loading" : status.type,
    }),
    t.field({
      name: "progress",
      description: "De 0 à 1, pendant que le serveur récupère la piste.",
      type: t.NonNull(t.Float),
      resolve: ({ status }) =>
        status.type === "loading" ? status.progress : 0,
    }),
    t.field({
      name: "error",
      description: "Pour le MJ seulement.",
      type: t.String,
      resolve: ({ status, isDm }) =>
        isDm && status.type === "error" ? status.message : null,
    }),
    t.field({ name: "isPlaying", type: t.NonNull(t.Boolean) }),
    t.field({
      name: "position",
      description: "Secondes jouées au moment de la réponse.",
      type: t.NonNull(t.Float),
      resolve: (_, __, { sounds }) => sounds.getPosition(),
    }),
  ],
});

const GraphQLPlayedEffectType = t.objectType<PlayedEffect>({
  name: "PlayedEffect",
  fields: () => [
    t.field({ name: "number", type: t.NonNull(t.Int), resolve: (e) => e.id }),
    t.field({ name: "sound", type: t.NonNull(t.String) }),
    t.field({
      name: "isStopped",
      description: "Coupé par le MJ avant sa fin.",
      type: t.NonNull(t.Boolean),
      resolve: ({ isStopped }) => isStopped === true,
    }),
  ],
});

const GraphQLSoundNameType = t.objectType<{ sound: string; title: string }>({
  name: "SoundName",
  description: "Le nom d'une ambiance ou d'un effet ajouté par le MJ.",
  fields: () => [
    t.field({ name: "sound", type: t.NonNull(t.String) }),
    t.field({ name: "title", type: t.NonNull(t.String) }),
  ],
});

const GraphQLSoundVolumeType = t.objectType<{ sound: string; volume: number }>({
  name: "SoundVolume",
  fields: () => [
    t.field({ name: "sound", type: t.NonNull(t.String) }),
    t.field({ name: "volume", type: t.NonNull(t.Float) }),
  ],
});

const GraphQLMixerChannelStateType = t.objectType<{
  name: MixerChannel;
  volume: number;
  isMuted: boolean;
}>({
  name: "MixerChannelState",
  fields: () => [
    t.field({ name: "name", type: t.NonNull(GraphQLMixerChannelEnum) }),
    t.field({ name: "volume", type: t.NonNull(t.Float) }),
    t.field({ name: "isMuted", type: t.NonNull(t.Boolean) }),
  ],
});

/** L'état tel que cet écran a le droit de l'entendre. */
const getStateFor = (context: GraphQLContextType) => {
  const state = context.sounds.getState();
  // quand le son sort chez le MJ, les joueurs n'ont rien à recevoir
  const isDm = context.session.role === "admin";
  const isSilent = !isDm && state.output === "dm";
  const isTitleShown = isDm || state.isTitleShown;
  const playing = context.sounds.getPlaying();
  const heard = [
    ...state.ambiences,
    ...state.effects.map(({ sound }) => sound),
  ];
  return {
    ...state,
    music: !isSilent && playing ? { ...playing, isTitleShown, isDm } : null,
    names:
      isSilent || !isTitleShown
        ? []
        : context.sounds
            .list()
            .filter(({ id }) => heard.includes(id))
            .map(({ id, title }) => ({ sound: id, title })),
    ambiences: isSilent ? [] : state.ambiences,
    effects: isSilent ? [] : state.effects,
    isWeatherOn: !isSilent && state.isWeatherOn,
    mapAmbiences: isDm
      ? context.sounds.getMapAmbience(context.settings.get("currentMapId"))
          ?.ambiences ?? []
      : [],
  };
};

const GraphQLSoundStateType = t.objectType<ReturnType<typeof getStateFor>>({
  name: "SoundState",
  description: "Ce qui se joue à la table.",
  fields: () => [
    t.field({ name: "music", type: GraphQLMusicType }),
    t.field({ name: "musicRevision", type: t.NonNull(t.Int) }),
    t.field({
      name: "names",
      type: t.NonNull(t.List(t.NonNull(GraphQLSoundNameType))),
    }),
    t.field({ name: "isTitleShown", type: t.NonNull(t.Boolean) }),
    t.field({
      name: "ambiences",
      type: t.NonNull(t.List(t.NonNull(t.String))),
    }),
    t.field({
      name: "ambienceVolumes",
      description: "Celui de chaque ambiance en cours, de 0 à 1.",
      type: t.NonNull(t.List(t.NonNull(GraphQLSoundVolumeType))),
      resolve: ({ ambiences, ambienceVolumes }) =>
        ambiences.map((sound) => ({
          sound,
          volume: ambienceVolumes[sound] ?? AMBIENCE_VOLUME,
        })),
    }),
    t.field({
      name: "effects",
      type: t.NonNull(t.List(t.NonNull(GraphQLPlayedEffectType))),
    }),
    t.field({
      name: "mapAmbiences",
      description:
        "Celles de la carte projetée, même arrêtées (vide pour les joueurs).",
      type: t.NonNull(t.List(t.NonNull(t.String))),
    }),
    t.field({ name: "isWeatherOn", type: t.NonNull(t.Boolean) }),
    t.field({ name: "isDucking", type: t.NonNull(t.Boolean) }),
    t.field({ name: "output", type: t.NonNull(GraphQLSoundOutputEnum) }),
    t.field({
      name: "mixer",
      type: t.NonNull(t.List(t.NonNull(GraphQLMixerChannelStateType))),
      resolve: ({ mixer }) =>
        MIXER_CHANNELS.map((name) => ({ name, ...mixer[name] })),
    }),
  ],
});

const GraphQLSoundMoodType = t.objectType<SoundMood>({
  name: "SoundMood",
  description: "Une ambiance prête : plusieurs sons lancés d'un clic.",
  fields: () => [
    t.field({ name: "id", type: t.NonNull(t.ID) }),
    t.field({ name: "name", type: t.NonNull(t.String) }),
    t.field({
      name: "musicId",
      description: "Null : la musique en cours continue.",
      type: t.ID,
    }),
    t.field({
      name: "ambiences",
      type: t.NonNull(t.List(t.NonNull(t.String))),
    }),
  ],
});

export const queryFields = [
  t.field({
    name: "soundMoods",
    description: "Les ambiances prêtes du MJ (MJ seulement).",
    type: t.NonNull(t.List(t.NonNull(GraphQLSoundMoodType))),
    resolve: (_, __, context) =>
      RT.run(
        asDm(({ sounds }) => sounds.listMoods()),
        context
      ),
  }),
  t.field({
    name: "soundState",
    type: t.NonNull(GraphQLSoundStateType),
    resolve: (_, __, context) =>
      RT.run(
        pipe(
          auth.requireAuth(),
          RT.chainW(() => RT.asks(getStateFor))
        ),
        context
      ),
  }),
  t.field({
    name: "soundLibrary",
    description: "Les sons du MJ, le dernier ajouté d'abord (MJ seulement).",
    type: t.NonNull(t.List(t.NonNull(GraphQLSoundItemType))),
    resolve: (_, __, context) =>
      RT.run(
        asDm(({ sounds }) => sounds.list()),
        context
      ),
  }),
];

const GraphQLSoundAmbienceInput = t.inputObjectType({
  name: "SoundAmbienceInput",
  fields: () => ({
    sound: { type: t.NonNullInput(t.String) },
    isOn: { type: t.NonNullInput(t.Boolean) },
  }),
});

const GraphQLSoundVolumeInput = t.inputObjectType({
  name: "SoundVolumeInput",
  fields: () => ({
    sound: { type: t.NonNullInput(t.String) },
    volume: { type: t.NonNullInput(t.Float) },
  }),
});

const GraphQLSoundMoodInput = t.inputObjectType({
  name: "SoundMoodInput",
  fields: () => ({
    id: { type: t.NonNullInput(t.ID) },
    isOn: { type: t.NonNullInput(t.Boolean) },
  }),
});

const GraphQLSoundChannelInput = t.inputObjectType({
  name: "SoundChannelInput",
  fields: () => ({
    name: { type: t.NonNullInput(GraphQLMixerChannelEnum) },
    volume: { type: t.Float },
    isMuted: { type: t.Boolean },
  }),
});

const GraphQLSoundMapInput = t.inputObjectType({
  name: "SoundMapInput",
  fields: () => ({
    id: { type: t.NonNullInput(t.ID) },
    isLinked: { type: t.NonNullInput(t.Boolean) },
  }),
});

export const mutationFields = [
  t.field({
    name: "soundChange",
    description: "Agir sur ce qui se joue : seuls les champs donnés changent.",
    type: t.NonNull(t.Boolean),
    args: {
      input: t.arg(
        t.NonNullInput(
          t.inputObjectType({
            name: "SoundChangeInput",
            fields: () => ({
              play: { type: t.ID },
              track: { type: t.ID },
              seek: { type: t.Float },
              isTitleShown: { type: t.Boolean },
              isPlaying: { type: t.Boolean },
              stop: { type: t.Boolean },
              skip: { type: t.Int },
              ambience: { type: GraphQLSoundAmbienceInput },
              ambienceVolume: { type: GraphQLSoundVolumeInput },
              mood: { type: GraphQLSoundMoodInput },
              effect: { type: t.String },
              stopEffect: { type: t.String },
              silence: { type: t.Boolean },
              resumeMap: { type: t.Boolean },
              isWeatherOn: { type: t.Boolean },
              isDucking: { type: t.Boolean },
              output: { type: GraphQLSoundOutputEnum },
              channel: { type: GraphQLSoundChannelInput },
            }),
          })
        )
      ),
    },
    resolve: (_, { input }, context) =>
      RT.run(
        asDm(
          async ({ sounds }) => {
            if (input.play) await sounds.loadTracks(input.play);
            let moodError: unknown = null;
            if (input.mood?.isOn) {
              await sounds.loadMoodTracks(input.mood.id).catch((error) => {
                moodError = error;
              });
            }
            sounds.change({
              play: input.play ?? undefined,
              track: input.track ?? undefined,
              seek: input.seek ?? undefined,
              isTitleShown: input.isTitleShown ?? undefined,
              isPlaying: input.isPlaying ?? undefined,
              stop: input.stop ?? undefined,
              skip: input.skip ?? undefined,
              ambience: input.ambience ?? undefined,
              ambienceVolume: input.ambienceVolume ?? undefined,
              mood: input.mood ?? undefined,
              effect: input.effect ?? undefined,
              stopEffect: input.stopEffect ?? undefined,
              silence: input.silence ?? undefined,
              resumeMap: input.resumeMap ?? undefined,
              isWeatherOn: input.isWeatherOn ?? undefined,
              isDucking: input.isDucking ?? undefined,
              output: input.output ?? undefined,
              channel: input.channel
                ? {
                    name: input.channel.name,
                    volume: input.channel.volume ?? undefined,
                    isMuted: input.channel.isMuted ?? undefined,
                  }
                : undefined,
            });
            if (moodError) {
              // ses ambiances jouent déjà : les écrans doivent le savoir
              sounds.onChange("Query.soundState");
              throw moodError;
            }
            return true;
          },
          ["Query.soundState"]
        ),
        context
      ),
  }),
  t.field({
    name: "soundTrackDurationSet",
    description: "La durée de la vidéo en cours, quand le serveur l'ignore.",
    type: t.NonNull(t.Boolean),
    args: {
      input: t.arg(
        t.NonNullInput(
          t.inputObjectType({
            name: "SoundTrackDurationSetInput",
            fields: () => ({
              videoId: { type: t.NonNullInput(t.ID) },
              duration: { type: t.NonNullInput(t.Float) },
            }),
          })
        )
      ),
    },
    resolve: (_, { input }, context) =>
      RT.run(
        asDm(
          ({ sounds }) => {
            sounds.setTrackDuration(input.videoId, input.duration);
            return true;
          },
          ["Query.soundState", "Query.soundLibrary"]
        ),
        context
      ),
  }),
  t.field({
    name: "soundAddYouTube",
    type: t.NonNull(GraphQLSoundItemType),
    args: {
      input: t.arg(
        t.NonNullInput(
          t.inputObjectType({
            name: "SoundAddYouTubeInput",
            fields: () => ({
              link: { type: t.NonNullInput(t.String) },
              /** Quand le lien désigne une vidéo dans une playlist. */
              isVideoOnly: { type: t.Boolean },
            }),
          })
        )
      ),
    },
    resolve: (_, { input }, context) =>
      RT.run(
        asDm(
          ({ sounds }) =>
            sounds.addYouTube(
              input.link,
              input.isVideoOnly ? "video" : "playlist"
            ),
          ["Query.soundLibrary"]
        ),
        context
      ),
  }),
  t.field({
    name: "soundRefreshTracks",
    description: "Redemander à YouTube les titres d'une playlist.",
    type: t.NonNull(GraphQLSoundItemType),
    args: {
      input: t.arg(
        t.NonNullInput(
          t.inputObjectType({
            name: "SoundRefreshTracksInput",
            fields: () => ({ id: { type: t.NonNullInput(t.ID) } }),
          })
        )
      ),
    },
    resolve: (_, { input }, context) =>
      RT.run(
        asDm(({ sounds }) => sounds.refreshTracks(input.id)),
        context
      ),
  }),
  t.field({
    name: "soundUpdate",
    type: t.NonNull(GraphQLSoundItemType),
    args: {
      input: t.arg(
        t.NonNullInput(
          t.inputObjectType({
            name: "SoundUpdateInput",
            fields: () => ({
              id: { type: t.NonNullInput(t.ID) },
              title: { type: t.String },
              usage: { type: GraphQLSoundUsageEnum },
              isFavorite: { type: t.Boolean },
              isCombat: { type: t.Boolean },
              map: { type: GraphQLSoundMapInput },
            }),
          })
        )
      ),
    },
    resolve: (_, { input }, context) =>
      RT.run(
        asDm(
          ({ sounds }) =>
            sounds.update(input.id, {
              title: input.title ?? undefined,
              usage: input.usage ?? undefined,
              isFavorite: input.isFavorite ?? undefined,
              isCombat: input.isCombat ?? undefined,
              map: input.map ?? undefined,
            }),
          ["Query.soundLibrary", "Query.soundState", "Query.soundMoods"]
        ),
        context
      ),
  }),
  t.field({
    name: "soundDelete",
    type: t.NonNull(t.Boolean),
    args: {
      input: t.arg(
        t.NonNullInput(
          t.inputObjectType({
            name: "SoundDeleteInput",
            fields: () => ({ id: { type: t.NonNullInput(t.ID) } }),
          })
        )
      ),
    },
    resolve: (_, { input }, context) =>
      RT.run(
        asDm(
          async ({ sounds }) => {
            await sounds.delete(input.id);
            return true;
          },
          ["Query.soundLibrary", "Query.soundState", "Query.soundMoods"]
        ),
        context
      ),
  }),
  t.field({
    name: "soundMoodSave",
    description:
      "Sans id, garde ce qui joue ; avec, renomme ou remplace par ce qui joue.",
    type: t.NonNull(GraphQLSoundMoodType),
    args: {
      input: t.arg(
        t.NonNullInput(
          t.inputObjectType({
            name: "SoundMoodSaveInput",
            fields: () => ({
              id: { type: t.ID },
              name: { type: t.String },
              isReplaced: { type: t.Boolean },
            }),
          })
        )
      ),
    },
    resolve: (_, { input }, context) =>
      RT.run(
        asDm(
          ({ sounds }) =>
            sounds.saveMood({
              id: input.id ?? undefined,
              name: input.name ?? undefined,
              isReplaced: input.isReplaced ?? undefined,
            }),
          ["Query.soundMoods"]
        ),
        context
      ),
  }),
  t.field({
    name: "soundMoodDelete",
    type: t.NonNull(t.Boolean),
    args: {
      input: t.arg(
        t.NonNullInput(
          t.inputObjectType({
            name: "SoundMoodDeleteInput",
            fields: () => ({ id: { type: t.NonNullInput(t.ID) } }),
          })
        )
      ),
    },
    resolve: (_, { input }, context) =>
      RT.run(
        asDm(
          ({ sounds }) => {
            sounds.deleteMood(input.id);
            return true;
          },
          ["Query.soundMoods"]
        ),
        context
      ),
  }),
];
