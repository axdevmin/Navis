//
// Utility functions for persisting the user data in the local storage
//
import * as t from "io-ts";
import * as E from "fp-ts/lib/Either";
import { pipe } from "fp-ts/lib/pipeable";
import { flow } from "fp-ts/lib/function";
import { PathReporter } from "io-ts/lib/PathReporter";
import { getPagePath } from "../public-url";
import { getTableKey } from "../table";

const UserRecord = t.intersection(
  [
    t.type({ id: t.string, name: t.string }),
    // personnage joué ; absent des sessions d'avant ce choix
    t.partial({ characterName: t.union([t.string, t.null]) }),
  ],
  "UserRecord"
);

/**
 * Le MJ et un joueur ouverts dans le même navigateur sont deux personnes : le
 * même identifiant ferait passer l'un pour l'autre.
 */
const getStorageKey = () =>
  getTableKey(/\/mj$/.test(getPagePath()) ? "user.dm" : "user");

export type UserRecordType = t.TypeOf<typeof UserRecord>;

const readUserFromLocalStorage = (): E.Either<Error, string | null> =>
  E.tryCatch(() => window.localStorage.getItem(getStorageKey()), E.toError);

const mapNullUserToError = (input: string | null): E.Either<Error, string> =>
  input === null
    ? E.left(new Error("No user in local storage."))
    : E.right(input);

const formatDecodeError = (errors: t.Errors) => {
  const lines = PathReporter.report(E.left(errors));
  return new Error(
    "Invalid schema. \n" + lines.map((line) => `- ${line}`).join("\n")
  );
};

export const getUser = (): UserRecordType | null =>
  pipe(
    readUserFromLocalStorage(),
    E.chain(mapNullUserToError),
    E.chain((value) => E.parseJSON(value, E.toError)),
    E.chain(flow(UserRecord.decode, E.mapLeft(formatDecodeError))),
    E.fold(
      () => null,
      (value) => value
    )
  );

export const saveUser = (user: UserRecordType) => {
  localStorage.setItem(getStorageKey(), JSON.stringify(user));
};

/** Identifiant neuf ; `crypto.randomUUID` manque hors HTTPS (réseau local). */
export const createUserId = (): string =>
  Array.from({ length: 4 }, () =>
    Math.floor(Math.random() * 0x100000000)
      .toString(16)
      .padStart(8, "0")
  ).join("");
