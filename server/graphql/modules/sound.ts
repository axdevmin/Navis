import { pipe } from "fp-ts/lib/function";
import * as RT from "fp-ts/lib/ReaderTask";
import { t, GraphQLContextType } from "..";
import * as auth from "../../auth";
import { invalidateResourcesRT } from "../../live-query-store";
import {
  MIXER_CHANNELS,
  MixerChannel,
  SOUND_OUTPUTS,
  SoundItem,
  SoundKind,
  SoundOutput,
  SoundUsage,
} from "../../sounds";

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
  ],
});

const GraphQLMusicType = t.objectType<{
  item: SoundItem;
  isPlaying: boolean;
}>({
  name: "PlayingMusic",
  description:
    "Sans titre : un joueur lirait « Trahison du roi » avant l'heure.",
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
      name: "source",
      type: t.NonNull(t.String),
      resolve: ({ item }) => item.source,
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

const GraphQLPlayedEffectType = t.objectType<{ id: number; sound: string }>({
  name: "PlayedEffect",
  fields: () => [
    t.field({ name: "number", type: t.NonNull(t.Int), resolve: (e) => e.id }),
    t.field({ name: "sound", type: t.NonNull(t.String) }),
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
  const isSilent = context.session.role !== "admin" && state.output === "dm";
  const item = state.music ? context.sounds.get(state.music.itemId) : null;
  return {
    ...state,
    music:
      !isSilent && item && state.music
        ? { item, isPlaying: state.music.isPlaying }
        : null,
    ambiences: isSilent ? [] : state.ambiences,
    effects: isSilent ? [] : state.effects,
    isWeatherOn: !isSilent && state.isWeatherOn,
  };
};

const GraphQLSoundStateType = t.objectType<ReturnType<typeof getStateFor>>({
  name: "SoundState",
  description: "Ce qui se joue à la table.",
  fields: () => [
    t.field({ name: "music", type: GraphQLMusicType }),
    t.field({ name: "musicRevision", type: t.NonNull(t.Int) }),
    t.field({ name: "skips", type: t.NonNull(t.Int) }),
    t.field({
      name: "ambiences",
      type: t.NonNull(t.List(t.NonNull(t.String))),
    }),
    t.field({
      name: "effects",
      type: t.NonNull(t.List(t.NonNull(GraphQLPlayedEffectType))),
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

export const queryFields = [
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
              isPlaying: { type: t.Boolean },
              stop: { type: t.Boolean },
              skip: { type: t.Int },
              ambience: { type: GraphQLSoundAmbienceInput },
              effect: { type: t.String },
              silence: { type: t.Boolean },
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
          ({ sounds }) => {
            sounds.change({
              play: input.play ?? undefined,
              isPlaying: input.isPlaying ?? undefined,
              stop: input.stop ?? undefined,
              skip: input.skip ?? undefined,
              ambience: input.ambience ?? undefined,
              effect: input.effect ?? undefined,
              silence: input.silence ?? undefined,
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
            return true;
          },
          ["Query.soundState"]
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
          ["Query.soundLibrary", "Query.soundState"]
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
          ["Query.soundLibrary", "Query.soundState"]
        ),
        context
      ),
  }),
];
