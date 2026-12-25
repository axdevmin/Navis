import once from "lodash/once";
import flatMap from "lodash/flatMap";
import * as os from "os";
import { bootstrapServer } from "./server";
import { getEnv } from "./env";
import { recoverInterruptedRestore, RestoreSwap } from "./backups";
import type { Socket } from "net";

const env = getEnv(process.env);

const getPublicInterfaces = () => {
  const ifaces = os.networkInterfaces();
  const publicInterfaces: Array<string> = [];
  for (const iface of flatMap(Object.values(ifaces))) {
    if (iface == null || iface.family !== "IPv4") {
      continue;
    }
    publicInterfaces.push(`http://${iface.address}:${env.PORT}`);
  }
  return publicInterfaces;
};

const getListeningAddresses = () => {
  if (env.HOST === "0.0.0.0") {
    return getPublicInterfaces();
  }
  return [`http://${env.HOST}:${env.PORT}`];
};

const logAddresses = () => {
  let versionString;
  if (env.VERSION.status === "release") {
    versionString = env.VERSION.appVersion;
  } else if (env.VERSION.status === "development") {
    versionString = `${env.VERSION.commit}\nThis development version is ${env.VERSION.commitsAhead} commits ahead of ${env.VERSION.tag}!\n`;
  } else {
    versionString = `${env.VERSION.appVersion}\nI couldn't verify the git commit of this version, but I think it's based on ${env.VERSION.appVersion}.\n`;
  }

  console.log(`\nStarting navis@${versionString}

Configuration:
- HOST: ${env.HOST}
- PORT: ${env.PORT}
- PUBLIC_URL: ${env.PUBLIC_URL || "<none>"}

Navis is reachable via the following addresses:
`);

  const addresses = getListeningAddresses();

  addresses.forEach((address) => {
    console.log(`- ${address}`);
  });

  console.log(`
Player Section: ${addresses[0]}
DM Section: ${addresses[0]}/mj

Ces adresses servent le dernier build (dossier build/).
En développement (npm run dev), ouvrez plutôt http://localhost:4000`);

  console.log(`\n-------------------\n`);
};

type Instance = { stop: () => Promise<void> };
let instance: Instance | null = null;

const start = async () => {
  const { httpServer, close } = await bootstrapServer(env, { restart });

  const connections = new Set<Socket>();
  httpServer.on("connection", (connection) => {
    connections.add(connection);
    connection.on("close", () => {
      connections.delete(connection);
    });
  });

  await new Promise<void>((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(env.PORT, env.HOST, () => {
      httpServer.off("error", reject);
      resolve();
    });
  });

  instance = {
    stop: async () => {
      instance = null;
      const closed = close();
      for (const connection of connections) {
        connection.destroy();
      }
      await closed;
    },
  };
};

/** Restauration : si les données remises ne démarrent pas, on revient en arrière. */
const restart = async (swap: RestoreSwap) => {
  console.log("Restauration d'une sauvegarde…");
  try {
    await instance?.stop();
    try {
      await swap.apply();
      await start();
    } catch (err) {
      console.error("Restauration annulée :", err);
      await (instance as Instance | null)?.stop();
      await swap.rollback();
      await start();
      return;
    }
    await swap.commit();
    console.log("Restauration terminée.");
  } catch (err) {
    // Docker relance Navis, qui remet alors les données d'avant
    console.error(err);
    process.exit(1);
  }
};

// au seul lancement du programme : pendant une restauration, ces mêmes
// fichiers mis de côté sont normaux
recoverInterruptedRestore(env.DATA_DIRECTORY);

start().then(
  () => {
    logAddresses();
    const shutdownHandler = once(() => {
      console.log("Shutting down");
      instance?.stop().catch((err) => {
        console.error(err);
        process.exitCode = 1;
      });
    });
    process.on("SIGINT", shutdownHandler);
  },
  (err) => {
    console.error(err);
    process.exit(1);
  }
);
