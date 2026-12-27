import * as React from "react";
import { io } from "socket.io-client";
import { RelayEnvironmentProvider } from "relay-hooks";
import { buildApiUrl, getPublicHost } from "../public-url";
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
  password: string;
  children: React.ReactNode;
}): React.ReactElement | null => {
  const [environment, setEnvironment] = React.useState<ReturnType<
    typeof createEnvironment
  > | null>(null);

  React.useEffect(() => {
    const socket = io(getPublicHost(), {
      path: buildApiUrl("/socket.io"),
      forceNew: true,
    });
    const nextEnvironment = createEnvironment(socket);
    socket.on("connect", () => {
      socket.emit("authenticate", {
        password: props.password,
        desiredRole: "user",
      });
    });
    socket.on("authenticated", () => setEnvironment(nextEnvironment));
    return () => {
      socket.close();
    };
  }, [props.password]);

  if (!environment) return null;
  return (
    <RelayEnvironmentProvider environment={environment}>
      <IsDungeonMasterContext.Provider value={false}>
        {props.children}
      </IsDungeonMasterContext.Provider>
    </RelayEnvironmentProvider>
  );
};
