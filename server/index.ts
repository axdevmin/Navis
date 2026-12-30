import once from "lodash/once";
import flatMap from "lodash/flatMap";
import * as os from "os";
import { bootstrapServer } from "./server";
import { getEnv } from "./env";
import type { TableRegistry } from "./tables/registry";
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

const logAddresses = (registry: TableRegistry) => {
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
Accueil : ${addresses[0]}
Administration : ${addresses[0]}/admin${
    env.ADMIN_PASSWORD ? "" : " (fermée : ADMIN_PASSWORD n'est pas défini)"
  }
${registry
  .list()
  .filter(({ isArchived }) => !isArchived)
  .map(
    ({ name, slug, access }) =>
      `${name} : ${addresses[0]}/table-${slug}, MJ : /table-${slug}/mj${
        access.dm.hash ? "" : " (sans mot de passe : ouverte à tous)"
      }`
  )
  .join("\n")}

Ces adresses servent le dernier build (dossier build/).
En développement (npm run dev), ouvrez plutôt http://localhost:4000`);

  console.log(`\n-------------------\n`);
};

/** Docker attend dix secondes, puis coupe tout : mieux vaut finir avant. */
const MAX_SHUTDOWN_MS = 8000;

const start = async () => {
  const { httpServer, close, registry } = await bootstrapServer(env);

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

  return {
    registry,
    stop: async () => {
      const closed = close();
      for (const connection of connections) {
        connection.destroy();
      }
      await closed;
    },
  };
};

start().then(
  ({ registry, stop }) => {
    logAddresses(registry);
    const shutdownHandler = once(() => {
      console.log("Navis s'arrête…");
      setTimeout(() => {
        console.error("Arrêt forcé : une tâche ne se termine pas.");
        process.exit(1);
      }, MAX_SHUTDOWN_MS).unref();
      stop().then(
        () => process.exit(0),
        (err) => {
          console.error(err);
          process.exit(1);
        }
      );
    });
    process.on("SIGINT", shutdownHandler);
    // `docker stop`, et donc chaque mise en ligne
    process.on("SIGTERM", shutdownHandler);
  },
  (err) => {
    console.error(err);
    process.exit(1);
  }
);
