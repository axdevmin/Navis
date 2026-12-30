import { buildGraphQLSchema } from "gqtx";
import { GraphQLLiveDirective } from "@n1ru4l/graphql-live-query";
import { t } from "./factory";
import { specifiedDirectives } from "graphql";
import * as RelaySpecModule from "./modules/relay-spec";
import * as DiceRollerChatModule from "./modules/dice-roller-chat";
import * as UserModule from "./modules/user";
import * as NotesModule from "./modules/notes";
import * as TokenImageModule from "./modules/token-image";
import * as MapModule from "./modules/map";
import * as SessionModule from "./modules/session";
import * as SoundModule from "./modules/sound";
import * as IntegrationsModule from "./modules/integrations";
import * as LibraryCharacterModule from "./modules/library-character";
import { pipe } from "fp-ts/lib/function";
import * as E from "fp-ts/lib/Either";
import * as RT from "fp-ts/lib/ReaderTask";

export type { GraphQLContextType, PubSubConfig } from "./factory";

const nodeField = t.field({
  name: "node",
  type: RelaySpecModule.GraphQLNodeInterface,
  args: {
    id: t.arg(t.NonNullInput(t.ID)),
  },
  resolve: (_, args, context) =>
    RT.run(
      pipe(
        RelaySpecModule.decodeId(args.id),
        E.fold(
          () => RT.of(null),
          ([version, type, id]) => {
            if (version !== RelaySpecModule.API_VERSION) return RT.of(null);
            switch (type) {
              case NotesModule.NOTE_URI:
                return NotesModule.resolveNote(id) as any;
              case TokenImageModule.TOKEN_IMAGE_URI:
                return TokenImageModule.resolveTokenImage(id) as any;
            }

            return RT.of(null);
          }
        )
      ),
      context
    ),
});

const Query = t.queryType({
  fields: () => [
    ...DiceRollerChatModule.queryFields,
    ...UserModule.queryFields,
    ...NotesModule.queryFields,
    ...TokenImageModule.queryFields,
    ...MapModule.queryFields,
    ...SessionModule.queryFields,
    ...SoundModule.queryFields,
    ...IntegrationsModule.queryFields,
    ...LibraryCharacterModule.queryFields,
    nodeField,
  ],
});

const Subscription = t.subscriptionType({
  fields: () => [
    ...UserModule.subscriptionFields,
    ...DiceRollerChatModule.subscriptionFields,
    ...NotesModule.subscriptionFields,
    ...TokenImageModule.subscriptionsFields,
    ...MapModule.subscriptionFields,
  ],
});

const Mutation = t.mutationType({
  fields: () => [
    ...UserModule.mutationFields,
    ...DiceRollerChatModule.mutationFields,
    ...NotesModule.mutationFields,
    ...TokenImageModule.mutationFields,
    ...MapModule.mutationFields,
    ...SessionModule.mutationFields,
    ...SoundModule.mutationFields,
    ...LibraryCharacterModule.mutationFields,
  ],
});

export const schema = buildGraphQLSchema({
  query: Query,
  subscription: Subscription,
  mutation: Mutation,
  types: [...DiceRollerChatModule.objectTypesNotDirectlyExposedOnFields],
  directives: [...specifiedDirectives, GraphQLLiveDirective],
});
