import * as React from "react";
import { io } from "socket.io-client";
import { RelayEnvironmentProvider } from "relay-hooks";
import { getPublicHost, getSocketPath, getTableSlug } from "../public-url";
import { createEnvironment } from "../relay-environment";
import { IsDungeonMasterContext } from "../is-dungeon-master-context";

/**
 * Donne à ses enfants les données que reçoit un joueur.
 *
 * Réutiliser celles du MJ montrerait les pions cachés : c'est le serveur qui
 * les retire, selon le rôle de la connexion. Cette connexion ne s'annonce pas,
 * elle n'est donc comptée ni parmi les joueurs ni parmi les plateaux.
 */
export const PlayerConnection = (props: {
  token: string;
  children: React.ReactNode;
}): React.ReactElement | null => {
  const [environment, setEnvironment] = React.useState<ReturnType<
    typeof createEnvironment
  > | null>(null);

  React.useEffect(() => {
    const socket = io(getPublicHost(), {
      path: getSocketPath(),
      forceNew: true,
    });
    const nextEnvironment = createEnvironment(socket);
    socket.on("connect", () => {
      socket.emit("authenticate", {
        table: getTableSlug(),
        token: props.token,
        desiredRole: "user",
      });
    });
    socket.on("authenticated", () => setEnvironment(nextEnvironment));
    return () => {
      socket.close();
    };
  }, [props.token]);

  if (!environment) return null;
  return (
    <RelayEnvironmentProvider environment={environment}>
      <IsDungeonMasterContext.Provider value={false}>
        {props.children}
      </IsDungeonMasterContext.Provider>
    </RelayEnvironmentProvider>
  );
};
