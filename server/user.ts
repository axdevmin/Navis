import { PubSub } from "@graphql-yoga/subscription";

export type UserRecord = {
  id: string;
  name: string;
  /** Le MJ discute aussi, mais ne compte pas parmi les joueurs. */
  isDungeonMaster: boolean;
  /**
   * Personnage joué. Un nom et non un token : le même personnage a un token
   * différent sur chaque carte.
   */
  characterName: string | null;
};

export type UserUpdate =
  | {
      type: "ADD";
      data: { userId: string };
    }
  | {
      type: "CHANGE";
      data: { userId: string };
    }
  | {
      type: "REMOVE";
      data: { userId: string };
    };

export type UserPubSubConfig = {
  userUpdate: [UserUpdate];
};

export const createUser = ({
  sendUserConnectedMessage,
  sendUserDisconnectedMessage,
  pubSub,
  onChange = () => undefined,
}: {
  sendUserConnectedMessage: ({ name }: { name: string }) => void;
  sendUserDisconnectedMessage: ({ name }: { name: string }) => void;
  pubSub: PubSub<UserPubSubConfig>;
  /** Appelé dès que la liste des présents change (requêtes en direct). */
  onChange?: () => void;
}) => {
  const users = new Map<string, UserRecord>();

  /** Écrans qui affichent seulement le plateau : ils ne sont pas à la table. */
  const boards = new Set<string>();

  const disconnectTimeouts = new Map<string, NodeJS.Timeout>();

  /**
   * Connexions ouvertes de chaque personne : deux onglets, ou un téléphone qui
   * change de réseau et dont l'ancienne connexion n'expire qu'après la nouvelle.
   */
  const connections = new Map<string, Set<string>>();

  const remove = (id: string) => {
    const user = users.get(id) || null;
    users.delete(id);
    pubSub.publish("userUpdate", { type: "REMOVE", data: { userId: id } });
    onChange();
    return user;
  };

  return {
    userConnects: ({
      id,
      name,
      isDungeonMaster = false,
      characterName = null,
      connectionId,
    }: {
      id: string;
      connectionId: string;
      name: string;
      isDungeonMaster?: boolean;
      characterName?: string | null;
    }) => {
      const isAlreadyHere = users.has(id);
      connections.set(id, (connections.get(id) ?? new Set()).add(connectionId));
      // Check whether user has disconnected previously
      let timeout = disconnectTimeouts.get(id);
      if (timeout !== undefined) {
        clearTimeout(timeout);
        disconnectTimeouts.delete(id);
      }

      const user = { id, name, isDungeonMaster, characterName };
      users.set(id, user);
      onChange();

      if (isAlreadyHere) {
        pubSub.publish("userUpdate", { type: "CHANGE", data: { userId: id } });
      } else {
        pubSub.publish("userUpdate", { type: "ADD", data: { userId: id } });
        sendUserConnectedMessage({ name: user.name });
      }
      return user;
    },
    update: ({
      id,
      name,
      characterName,
    }: {
      id: string;
      name?: string;
      characterName?: string | null;
    }) => {
      const user = users.get(id);
      if (!user) return;
      if (name !== undefined) user.name = name;
      if (characterName !== undefined) user.characterName = characterName;
      pubSub.publish("userUpdate", { type: "CHANGE", data: { userId: id } });
      onChange();
    },
    boardConnects: (id: string) => {
      boards.add(id);
      onChange();
    },
    boardDisconnects: (id: string) => {
      if (boards.delete(id)) onChange();
    },
    getBoardsCount: () => boards.size,
    userDisconnects: (id: string, connectionId: string) => {
      const open = connections.get(id);
      open?.delete(connectionId);
      if (open && open.size > 0) return;
      connections.delete(id);
      clearTimeout(disconnectTimeouts.get(id));
      // When a user disconnects we wait a few seconds before removing him from the list of online users.
      const timeout = setTimeout(() => {
        disconnectTimeouts.delete(id);
        const user = remove(id);
        if (user) {
          sendUserDisconnectedMessage({ name: user.name });
        }
      }, 10000).unref();
      disconnectTimeouts.set(id, timeout);
    },
    get: (id: string) => users.get(id) || null,
    getUsers: () => Array.from(users.values()),
    subscribe: {
      userUpdate: () => pubSub.subscribe("userUpdate"),
    },
  };
};
