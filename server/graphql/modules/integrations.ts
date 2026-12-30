import { pipe } from "fp-ts/lib/function";
import * as RT from "fp-ts/lib/ReaderTask";
import { t, GraphQLContextType } from "../factory";
import * as auth from "../../auth";

/** Les services reliés à la table, relus à chaque question. */
export type Integrations = {
  readonly hasWiki: boolean;
  readonly hasCloud: boolean;
};

const GraphQLTableIntegrationsType = t.objectType<Integrations>({
  name: "TableIntegrations",
  description:
    "Ce que les services reliés permettent : un écran cache ce qui ne marcherait pas.",
  fields: () => [
    t.field({ name: "hasWiki", type: t.NonNull(t.Boolean) }),
    t.field({ name: "hasCloud", type: t.NonNull(t.Boolean) }),
  ],
});

export const queryFields = [
  t.field({
    name: "tableIntegrations",
    type: t.NonNull(GraphQLTableIntegrationsType),
    resolve: (_, __, context) =>
      RT.run(
        pipe(
          auth.requireAuth(),
          RT.chainW(() =>
            RT.asks(({ integrations }: GraphQLContextType) => integrations)
          )
        ),
        context
      ),
  }),
];
