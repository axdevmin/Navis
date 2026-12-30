/**
 * @jest-environment node
 */
import * as http from "http";
import * as os from "os";
import * as path from "path";
import type { AddressInfo } from "net";
import * as fs from "fs-extra";
import { io as connect, Socket } from "socket.io-client";
import { bootstrapServer } from "../server";

const ADMIN = "motdepasse-admin";
const HASH = "a".repeat(64);

let root: string;
let data: string;
let server: Awaited<ReturnType<typeof bootstrapServer>>;
let url: string;
let sockets: Array<Socket> = [];

const start = async (env: Record<string, unknown> = {}) => {
  server = await bootstrapServer({
    DATA_DIRECTORY: data,
    PUBLIC_PATH: path.join(root, "public"),
    PUBLIC_URL: "",
    PORT: 0,
    HOST: "127.0.0.1",
    DM_PASSWORD: "mj-boussole",
    PC_PASSWORD: "joueurs-boussole",
    ADMIN_PASSWORD: ADMIN,
    NEXTCLOUD: null,
    OUTLINE: null,
    OUTLINE_MIROIR: false,
    SAUVEGARDE_AUTO: false,
    VERSION: {} as any,
    ...env,
  } as any);
  await new Promise<void>((resolve) =>
    server.httpServer.listen(0, "127.0.0.1", resolve)
  );
  const { port } = server.httpServer.address() as AddressInfo;
  url = `http://127.0.0.1:${port}`;
};

const stop = async () => {
  sockets.forEach((socket) => socket.close());
  sockets = [];
  await server.close();
  server.httpServer.close();
};

type Reply = {
  status: number;
  body: any;
  text: string;
  location?: string;
  headers: http.IncomingHttpHeaders;
};

const send = (
  method: string,
  pathname: string,
  options: {
    token?: string | null;
    body?: object;
    raw?: string;
    contentType?: string;
    from?: string;
  } = {}
): Promise<Reply> =>
  new Promise((resolve, reject) => {
    const content =
      options.raw ?? (options.body && JSON.stringify(options.body));
    const req = http.request(
      `${url}${pathname}`,
      {
        method,
        headers: {
          Connection: "close",
          ...(options.from ? { "X-Forwarded-For": options.from } : {}),
          ...(options.token
            ? { Authorization: `Bearer ${options.token}` }
            : {}),
          ...(content
            ? {
                "Content-Type":
                  options.contentType ??
                  (options.raw
                    ? "application/octet-stream"
                    : "application/json"),
                "Content-Length": Buffer.byteLength(content),
              }
            : {}),
        },
      },
      (res) => {
        let text = "";
        res.on("data", (chunk) => (text += chunk));
        res.on("end", () => {
          let body = null;
          try {
            body = JSON.parse(text);
          } catch {}
          resolve({
            status: res.statusCode!,
            body,
            text,
            location: res.headers.location,
            headers: res.headers,
          });
        });
      }
    );
    req.on("error", reject);
    req.end(content);
  });

const logIn = async (table: string, password: string): Promise<string> =>
  (await send("POST", `/table-${table}/api/auth`, { body: { password } })).body
    .data.token;

const logInAdmin = async (): Promise<string> =>
  (await send("POST", "/api/admin/auth", { body: { password: ADMIN } })).body
    .data.token;

const createTable = async (details: Record<string, unknown> = {}) =>
  (
    await send("POST", "/api/admin/tables", {
      token: await logInAdmin(),
      body: {
        name: "La Marche du Givre",
        dmPassword: "mj-givre",
        pcPassword: "joueurs-givre",
        ...details,
      },
    })
  ).body.data;

/** Un écran connecté, ou `null` si la table le refuse. */
const join = (
  table: string,
  token: string | null,
  desiredRole = "admin"
): Promise<Socket | null> =>
  new Promise((resolve) => {
    const socket = connect(url, {
      path: "/api/socket.io",
      forceNew: true,
      transports: ["websocket"],
    });
    sockets.push(socket);
    socket.on("connect", () =>
      socket.emit("authenticate", { table, token, desiredRole })
    );
    socket.on("authenticated", () => resolve(socket));
    socket.on("unauthorized", () => resolve(null));
  });

let requestId = 0;
const query = (
  socket: Socket,
  operation: string,
  variables = {}
): Promise<any> =>
  new Promise((resolve) => {
    const id = requestId++;
    const listener = (result: any) => {
      if (result.id !== id) return;
      socket.off("@graphql/result", listener);
      resolve(result);
    };
    socket.on("@graphql/result", listener);
    socket.emit("@graphql/execute", { id, operation, variables });
  });

const createMap = async (socket: Socket, title: string): Promise<string> => {
  const upload = await query(
    socket,
    `mutation ($input: MapImageRequestUploadInput!) {
      mapImageRequestUpload(input: $input) { id uploadUrl }
    }`,
    { input: { sha256: "x", extension: "png" } }
  );
  const { id, uploadUrl } = upload.data.mapImageRequestUpload;
  expect((await send("PUT", uploadUrl, { raw: title })).status).toBe(200);
  const created = await query(
    socket,
    `mutation ($input: MapCreateInput!) {
      mapCreate(input: $input) {
        ... on MapCreateSuccess { createdMap { id } }
        ... on MapCreateError { reason }
      }
    }`,
    { input: { title, mapImageUploadId: id } }
  );
  return created.data.mapCreate.createdMap.id;
};

const listMaps = async (socket: Socket) =>
  (
    await query(socket, `{ maps(first: 10) { edges { node { id title } } } }`)
  ).data.maps.edges.map((edge: any) => edge.node.title);

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "navis-tables-"));
  data = path.join(root, "data");
  await fs.outputFile(path.join(root, "public/index.html"), "<p>Navis</p>");
  await fs.outputFile(path.join(root, "public/images/icons/favicon.ico"), "");
  jest.spyOn(console, "log").mockImplementation(() => undefined);
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  await start();
});

afterEach(async () => {
  await stop();
  jest.restoreAllMocks();
  await fs.remove(root);
});

describe("La Boussole, d'avant les tables", () => {
  it("garde ses données en place et ses mots de passe", async () => {
    const dm = await logIn("boussole", "mj-boussole");
    const pc = await logIn("boussole", "joueurs-boussole");
    const roleOf = async (token: string | null) =>
      (await send("GET", "/table-boussole/api/auth", { token })).body.data.role;
    expect(await roleOf(dm)).toBe("DM");
    expect(await roleOf(pc)).toBe("PC");
    expect(await roleOf(null)).toBeNull();
    expect(await roleOf("mj-boussole")).toBeNull();
    // la version précédente de Navis les retrouverait
    expect(await fs.readdir(data)).toEqual(
      expect.arrayContaining(["db.sqlite", "maps", "settings.json"])
    );
  });

  it("reprend la date de la dernière séance", async () => {
    const getLastPlayedAt = async () =>
      (await send("GET", "/api/tables")).body.data[0].lastPlayedAt;
    expect(await getLastPlayedAt()).toBeNull();
    await stop();
    await fs.remove(path.join(data, "tables.json"));
    const settings = path.join(data, "settings.json");
    await fs.writeJson(settings, {
      ...(await fs.readJson(settings)),
      pastSessions: [{ endedAt: 1767000000000 }, { endedAt: 1766000000000 }],
    });
    await start();
    expect(await getLastPlayedAt()).toBe(1767000000000);
  });

  it("n'écrit aucun mot de passe ni clé en clair", async () => {
    await stop();
    await fs.remove(path.join(data, "tables.json"));
    await start({
      OUTLINE: { url: "https://wiki.test", token: "cle-outline-secrete" },
      NEXTCLOUD: {
        url: "https://nuage.test",
        user: "a",
        password: "nuage-mdp",
      },
    });
    const file = await fs.readFile(path.join(data, "tables.json"), "utf8");
    for (const secret of [
      "mj-boussole",
      "joueurs-boussole",
      "cle-outline-secrete",
      "nuage-mdp",
    ]) {
      expect(file).not.toContain(secret);
    }
    const { body, text } = await send(
      "GET",
      "/table-boussole/api/table/settings",
      {
        token: await logIn("boussole", "mj-boussole"),
      }
    );
    expect(text).not.toContain("cle-outline-secrete");
    expect(text).not.toContain("nuage-mdp");
    expect(body.data.outline).toMatchObject({
      hasToken: true,
      tokenHint: "rete",
    });
    expect(body.data.nextcloud).toMatchObject({ directory: "DnD" });
  });

  it("ses anciennes adresses y mènent, réglages compris", async () => {
    expect((await send("GET", "/mj")).location).toBe("/table-boussole/mj");
    expect((await send("GET", "/?map_only&perf=low")).location).toBe(
      "/table-boussole?map_only&perf=low"
    );
    expect((await send("GET", "/")).status).toBe(200);
  });

  it("n'accepte pas l'ancien mot de passe après un redémarrage", async () => {
    const token = await logIn("boussole", "mj-boussole");
    await send("PUT", "/table-boussole/api/table/settings/passwords/dm", {
      token,
      body: { password: "nouveau-mj" },
    });
    await stop();
    await start();
    expect(
      (
        await send("POST", "/table-boussole/api/auth", {
          body: { password: "mj-boussole" },
        })
      ).status
    ).toBe(401);
    expect(await logIn("boussole", "nouveau-mj")).toBeTruthy();
  });
});

describe("Étanchéité", () => {
  let givre: string;
  let boussole: string;
  beforeEach(async () => {
    await createTable();
    givre = await logIn("marche-du-givre", "mj-givre");
    boussole = await logIn("boussole", "mj-boussole");
  });

  it("le mot de passe et le jeton d'une table n'ouvrent qu'elle", async () => {
    expect(
      (
        await send("POST", "/table-boussole/api/auth", {
          body: { password: "mj-givre" },
        })
      ).status
    ).toBe(401);
    for (const pathname of [
      "/api/map",
      "/api/images",
      "/api/backups",
      "/api/session-recordings",
      "/api/table/settings",
      "/api/outline/space",
      "/api/active-map",
    ]) {
      const statusOf = async (table: string, token: string) =>
        (await send("GET", `/table-${table}${pathname}`, { token })).status;
      expect([pathname, await statusOf("boussole", givre)]).toEqual([
        pathname,
        401,
      ]);
      expect([pathname, await statusOf("marche-du-givre", givre)]).toEqual([
        pathname,
        200,
      ]);
    }
    expect(await join("boussole", givre)).toBeNull();
    expect(await join("marche-du-givre", boussole)).toBeNull();
    expect(await join("inconnue", givre)).toBeNull();
  });

  it("une carte n'existe que dans sa table, même avec son identifiant", async () => {
    const mine = (await join("marche-du-givre", givre))!;
    const other = (await join("boussole", boussole))!;
    const mapId = await createMap(other, "Secret de La Boussole");
    await createMap(mine, "Col du givre");

    expect(await listMaps(other)).toEqual(["Secret de La Boussole"]);
    expect(await listMaps(mine)).toEqual(["Col du givre"]);

    const node = await query(
      mine,
      `query ($id: ID!) { map(id: $id) { title } }`,
      { id: mapId }
    );
    expect(JSON.stringify(node)).not.toContain("Secret");
    const remove = (socket: Socket, mapId: string) =>
      query(
        socket,
        `mutation ($input: MapDeleteInput!) { mapDelete(input: $input) }`,
        { input: { mapId } }
      );
    await remove(mine, mapId);
    expect(await listMaps(other)).toEqual(["Secret de La Boussole"]);
    // témoin : la même demande, dans la bonne table, supprime vraiment
    const doomed = await createMap(other, "À jeter");
    expect((await remove(other, doomed)).errors).toBeUndefined();
    expect(await listMaps(other)).toEqual(["Secret de La Boussole"]);

    // l'image, avec le jeton que la bonne table donne dans son adresse
    const image = (
      await query(other, `query ($id: ID!) { map(id: $id) { mapImageUrl } }`, {
        id: mapId,
      })
    ).data.map.mapImageUrl as string;
    expect(image).toMatch(/^\/table-boussole\/api\/map\//);
    expect(image).not.toContain("mj-boussole");
    expect((await send("GET", image)).text).toBe("Secret de La Boussole");
    expect(
      (await send("GET", image.replace("boussole", "marche-du-givre"))).status
    ).toBe(401);
  });

  it("le chat, les présents et la carte projetée ne sortent pas de la table", async () => {
    const mine = (await join("marche-du-givre", givre))!;
    const other = (await join("boussole", boussole))!;
    const logInAs = (socket: Socket, name: string) =>
      query(
        socket,
        `mutation ($input: LogInInput!) { logIn(input: $input) { user { id } } }`,
        // le même appareil peut jouer aux deux tables
        { input: { id: "meme-appareil", name } }
      );
    await logInAs(mine, "Noé");
    await logInAs(other, "Axel");
    const sent = await query(
      other,
      `mutation ($input: ChatMessageCreateInput!) {
        chatMessageCreate(input: $input) { __typename }
      }`,
      { input: { rawContent: "Le roi est un dragon" } }
    );
    expect(sent.errors).toBeUndefined();
    const mapId = await createMap(other, "Salle du trône");
    await send("POST", "/table-boussole/api/active-map", {
      token: boussole,
      body: { mapId },
    });
    const look = async (socket: Socket) => {
      const { data, errors } = await query(
        socket,
        `{
          users(first: 10) { edges { node { name } } }
          chat(first: 10) {
            edges { node { __typename ... on UserChatMessage { content } } }
          }
          activeMap { title }
        }`
      );
      expect(errors).toBeUndefined();
      return {
        users: data.users.edges.map((edge: any) => edge.node.name),
        said: data.chat.edges
          .map((edge: any) => edge.node.content)
          .filter(Boolean),
        activeMap: data.activeMap?.title ?? null,
      };
    };
    expect(await look(other)).toEqual({
      users: ["Axel"],
      said: ["Le roi est un dragon"],
      activeMap: "Salle du trône",
    });
    expect(await look(mine)).toEqual({
      users: ["Noé"],
      said: [],
      activeMap: null,
    });
  });

  it("les portraits se lisent dans leur table, et par leur ancienne adresse", async () => {
    const portrait = (directory: string) =>
      path.join(directory, "files/token-image", `${HASH}.png`);
    await fs.outputFile(portrait(data), "portrait");
    const at = (table: string) =>
      send("GET", `/table-${table}/files/token-image/${HASH}.png`);
    expect((await at("boussole")).text).toBe("portrait");
    expect((await at("marche-du-givre")).status).toBe(404);
    expect((await send("GET", `/files/token-image/${HASH}.png`)).text).toBe(
      "portrait"
    );
    // un fichier piégé, ouvert à part, n'exécute rien chez un autre MJ
    for (const pathname of [
      `/table-boussole/files/token-image/${HASH}.png`,
      `/files/token-image/${HASH}.png`,
      "/table-boussole/api/map",
    ]) {
      const { headers } = await send("GET", pathname);
      expect(headers["content-security-policy"]).toMatch(/^sandbox;/);
      expect(headers["x-content-type-options"]).toBe("nosniff");
    }
    // rien d'autre que ces images par l'ancienne adresse
    await fs.outputFile(path.join(data, "files/sounds/secret.mp3"), "son");
    expect((await send("GET", "/files/sounds/secret.mp3")).status).toBe(404);
    // ni les données des tables ou leurs secrets
    for (const pathname of [
      "/table-boussole/files/../tables.json",
      "/table-boussole/files/%2e%2e/tables.json",
      "/table-boussole/files/..%2fnavis-secret",
    ]) {
      expect((await send("GET", pathname)).text).not.toMatch(/scrypt|v1:/);
    }
  });

  it("une sauvegarde n'emporte ni les autres tables, ni les secrets", async () => {
    const { body } = await send("POST", "/table-boussole/api/backups", {
      token: boussole,
    });
    expect(body.error).toBeNull();
    const status = await send("GET", "/table-boussole/api/backups", {
      token: boussole,
    });
    const [{ name }] = status.body.data.backups;
    const names: Array<string> = [];
    await require("tar").list({
      file: path.join(data, "backups", name),
      onReadEntry: (entry: any) => names.push(entry.path),
    });
    expect(names.join("\n")).not.toMatch(/tables|navis-secret/);
    expect(
      (
        await send("GET", `/table-marche-du-givre/api/backups/${name}/file`, {
          token: givre,
        })
      ).status
    ).toBe(404);
  });

  it("restaurer une table laisse les autres ouvertes", async () => {
    const other = (await join("boussole", boussole))!;
    const mine = (await join("marche-du-givre", givre))!;
    const onDisconnect = jest.fn();
    other.on("disconnect", onDisconnect);
    const backup = (
      await send("POST", "/table-marche-du-givre/api/backups", { token: givre })
    ).body.data;
    const name = (
      await send("GET", "/table-marche-du-givre/api/backups", { token: givre })
    ).body.data.backups[0].name;
    expect(backup).toBeTruthy();
    await createMap(mine, "Carte de trop");
    // la page des joueurs revient d'elle-même, sans rien faire
    const isBack = new Promise<void>((resolve) =>
      mine.on("authenticated", () => resolve())
    );
    await send("POST", `/table-marche-du-givre/api/backups/${name}/restore`, {
      token: givre,
    });
    await isBack;
    expect(await listMaps(mine)).toEqual([]);
    expect(onDisconnect).not.toHaveBeenCalled();
  });

  it("un envoi en cours ne touche pas aux données restaurées", async () => {
    const mine = (await join("marche-du-givre", givre))!;
    const mapId = await createMap(mine, "Col du givre");
    const { name } = (
      await send("POST", "/table-marche-du-givre/api/backups", { token: givre })
    ).body.data;
    const { id } = server.registry.findBySlug("marche-du-givre")!;
    const settings = path.join(
      data,
      "tables",
      id,
      "maps",
      mapId,
      "settings.json"
    );
    const before = await fs.readFile(settings, "utf8");

    const boundary = "limite";
    const upload = http.request(
      `${url}/table-marche-du-givre/api/map/${mapId}/fog`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${givre}`,
          "Content-Type": `multipart/form-data; boundary=${boundary}`,
        },
      }
    );
    const outcome = new Promise((resolve) => {
      upload.on("response", ({ statusCode }) => resolve(statusCode));
      upload.on("error", () => resolve("coupé"));
    });
    upload.write(
      `--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="b.png"\r\n\r\nPNG`
    );
    const isBack = new Promise<void>((resolve) =>
      mine.on("authenticated", () => resolve())
    );
    await send("POST", `/table-marche-du-givre/api/backups/${name}/restore`, {
      token: givre,
    });
    await isBack;
    upload.end(`\r\n--${boundary}--\r\n`);
    expect(await outcome).toBe("coupé");
    expect(await fs.readFile(settings, "utf8")).toBe(before);
  });

  it("restaurer la sauvegarde d'une autre table ne partage pas son wiki", async () => {
    const state = path.join(data, "outline-space.json");
    await fs.writeJson(state, { version: 2, collectionId: "col1" });
    const { name } = (
      await send("POST", "/table-boussole/api/backups", { token: boussole })
    ).body.data;
    const { id } = server.registry.findBySlug("marche-du-givre")!;
    const directory = path.join(data, "tables", id);
    await fs.copy(
      path.join(data, "backups", name),
      path.join(directory, "backups", name)
    );
    const mine = (await join("marche-du-givre", givre))!;
    const isBack = new Promise<void>((resolve) =>
      mine.on("authenticated", () => resolve())
    );
    await send("POST", `/table-marche-du-givre/api/backups/${name}/restore`, {
      token: givre,
    });
    await isBack;
    expect(
      await fs.pathExists(path.join(directory, "outline-space.json"))
    ).toBe(false);
    expect(await fs.pathExists(state)).toBe(true);
  });
});

describe("Mots de passe", () => {
  it("un joueur n'atteint ni les réglages ni ce qui est au MJ", async () => {
    const pc = await logIn("boussole", "joueurs-boussole");
    for (const [method, pathname] of [
      ["GET", "/api/table/settings"],
      ["PUT", "/api/table/settings/passwords/dm"],
      ["PUT", "/api/table/settings/outline"],
      ["GET", "/api/backups"],
      ["GET", "/api/map"],
    ]) {
      const { status } = await send(method, `/table-boussole${pathname}`, {
        token: pc,
        ...(method === "PUT" ? { body: { password: "pirate" } } : {}),
      });
      expect([pathname, status]).toEqual([pathname, 401]);
    }
    // demander le rôle de MJ ne le donne pas
    const socket = (await join("boussole", pc, "admin"))!;
    const created = await query(
      socket,
      `mutation { mapImageRequestUpload(input: { sha256: "x", extension: "png" }) { id } }`
    );
    expect(created.errors).toBeTruthy();
  });

  it("le MJ change ceux de sa table ; les écrans concernés sont coupés", async () => {
    const dm = await logIn("boussole", "mj-boussole");
    const pc = await logIn("boussole", "joueurs-boussole");
    const player = (await join("boussole", pc, "user"))!;
    const master = (await join("boussole", dm))!;
    const isOut = new Promise((resolve) =>
      player.on("unauthorized", () => resolve(true))
    );
    const { body } = await send(
      "PUT",
      "/table-boussole/api/table/settings/passwords/pc",
      { token: dm, body: { password: "mot-neuf" } }
    );
    expect(body.data.pcPassword).toBe("mot-neuf");
    expect(await isOut).toBe(true);
    expect(master.connected).toBe(true);
    expect(await join("boussole", pc, "user")).toBeNull();
    expect(await logIn("boussole", "mot-neuf")).toBeTruthy();

    // changer le sien ne le met pas dehors : il reçoit un jeton neuf
    const changed = await send(
      "PUT",
      "/table-boussole/api/table/settings/passwords/dm",
      { token: dm, body: { password: "mj-tout-neuf" } }
    );
    const roleOf = async (token: string) =>
      (await send("GET", "/table-boussole/api/auth", { token })).body.data.role;
    expect(await roleOf(dm)).toBeNull();
    expect(await roleOf(changed.body.data.token)).toBe("DM");
  });

  it("refuse un mot de passe trop court, ou commun aux deux rôles", async () => {
    const token = await logIn("boussole", "mj-boussole");
    const change = (role: string, password: string) =>
      send("PUT", `/table-boussole/api/table/settings/passwords/${role}`, {
        token,
        body: { password },
      });
    expect((await change("pc", "court")).status).toBe(422);
    expect((await change("pc", "mj-boussole")).body.error.code).toBe(
      "ERR_SAME_PASSWORDS"
    );
    expect((await change("dm", "joueurs-boussole")).body.error.code).toBe(
      "ERR_SAME_PASSWORDS"
    );
  });

  it("l'administrateur change ceux de toutes les tables", async () => {
    const { id } = await createTable();
    const token = await logInAdmin();
    const { body } = await send("PUT", `/api/admin/tables/${id}/passwords/dm`, {
      token,
      body: { password: "remplacement" },
    });
    expect(body.error).toBeNull();
    // il gère les tables, sans recevoir de quoi se faire passer pour leur MJ
    expect(body.data.token).toBeUndefined();
    expect(await logIn("marche-du-givre", "remplacement")).toBeTruthy();
  });

  it("le jeton d'une image n'ouvre rien d'autre", async () => {
    const socket = (await join(
      "boussole",
      await logIn("boussole", "mj-boussole")
    ))!;
    const mapId = await createMap(socket, "Carte");
    const image = (
      await query(socket, `query ($id: ID!) { map(id: $id) { mapImageUrl } }`, {
        id: mapId,
      })
    ).data.map.mapImageUrl as string;
    const media = new URL(image, url).searchParams.get("authorization")!;
    expect(
      (await send("GET", `/table-boussole/api/map?authorization=${media}`))
        .status
    ).toBe(401);
    expect(
      (await send("GET", "/table-boussole/api/map", { token: media })).status
    ).toBe(401);
    expect(await join("boussole", media)).toBeNull();
  });

  it("les essais en rafale sont freinés, table par table", async () => {
    await createTable();
    const attempt = (table: string, password: string) =>
      send("POST", `/table-${table}/api/auth`, { body: { password } });
    const replies = await Promise.all(
      Array.from({ length: 20 }, (_, i) => attempt("boussole", `essai-${i}`))
    );
    expect(replies.filter(({ status }) => status === 401)).toHaveLength(15);
    expect(replies.filter(({ status }) => status === 429)).toHaveLength(5);
    expect((await attempt("boussole", "mj-boussole")).status).toBe(429);
    expect((await attempt("marche-du-givre", "mj-givre")).status).toBe(200);
  });

  it("freine aussi une table où les joueurs entrent sans mot de passe", async () => {
    await stop();
    await fs.remove(path.join(data, "tables.json"));
    await start({ PC_PASSWORD: null });
    const attempt = async (password: string) =>
      (await send("POST", "/table-boussole/api/auth", { body: { password } }))
        .status;
    expect(await attempt("")).toBe(200);
    expect((await send("GET", "/table-boussole/api/auth")).body.data.role).toBe(
      "PC"
    );
    for (let i = 0; i < 15; i++) expect(await attempt(`essai-${i}`)).toBe(401);
    expect(await attempt("mj-boussole")).toBe(429);
  });

  it("ne croit l'adresse annoncée que si elle vient du proxy", async () => {
    const attempt = async (i: number) =>
      (
        await send("POST", "/table-boussole/api/auth", {
          body: { password: `essai-${i}` },
          from: `198.51.100.${i}`,
        })
      ).status;
    for (let i = 0; i < 15; i++) await attempt(i);
    expect(await attempt(20)).toBe(429);
    await stop();
    await start({ PROXY_DE_CONFIANCE: ["127.0.0.1"] });
    for (let i = 0; i < 15; i++) await attempt(i);
    expect(await attempt(20)).toBe(401);
  });

  it("ignore les espaces autour d'un mot de passe", async () => {
    await createTable({
      dmPassword: " mj-givre ",
      pcPassword: "joueurs-givre ",
    });
    const token = await logIn("marche-du-givre", "mj-givre");
    expect(token).toBeTruthy();
    expect(await logIn("marche-du-givre", "joueurs-givre ")).toBeTruthy();
    await send(
      "PUT",
      "/table-marche-du-givre/api/table/settings/passwords/dm",
      {
        token,
        body: { password: "tout-neuf " },
      }
    );
    expect(await logIn("marche-du-givre", "tout-neuf")).toBeTruthy();
  });

  it("un changement que le disque refuse ne s'applique pas", async () => {
    const token = await logIn("boussole", "mj-boussole");
    // un dossier à la place du fichier provisoire : l'écriture échoue
    const blocker = path.join(data, "tables.json.tmp");
    await fs.mkdir(blocker);
    const settings = "/table-boussole/api/table/settings";
    for (const [method, pathname, body] of [
      ["PUT", `${settings}/passwords/dm`, { password: "mj-tout-neuf" }],
      ["PUT", `${settings}/passwords/pc`, { password: "pj-tout-neuf" }],
      ["PATCH", settings, { name: "Autre nom" }],
    ] as const) {
      const { status } = await send(method, pathname, { token, body });
      expect([pathname, status]).toEqual([pathname, 500]);
    }
    expect((await send("GET", settings, { token })).body.data).toMatchObject({
      name: "La Boussole",
      pcPassword: "joueurs-boussole",
    });
    expect(await logIn("boussole", "mj-boussole")).toBe(token);
    await fs.remove(blocker);
  });
});

describe("Une carte projetée", () => {
  const ACTIVE = `{ activeMap { id } }`;
  let token: string;
  let dm: Socket;
  let player: Socket;
  beforeEach(async () => {
    token = await logIn("boussole", "mj-boussole");
    dm = (await join("boussole", token))!;
    player = (await join(
      "boussole",
      await logIn("boussole", "joueurs-boussole"),
      "user"
    ))!;
  });

  const sendFog = (id: string, pathname: string, content: string) =>
    send("POST", `/table-boussole/api/map/${id}/${pathname}`, {
      token,
      contentType: "multipart/form-data; boundary=XX",
      raw: `--XX\r\nContent-Disposition: form-data; name="image"; filename="fog.png"\r\nContent-Type: image/png\r\n\r\n${content}\r\n--XX--\r\n`,
    });
  const readFog = (id: string, name: string) =>
    fs.readFile(path.join(data, "maps", id, name), "utf8");
  const getActiveId = async (socket: Socket) =>
    (await query(socket, ACTIVE)).data.activeMap?.id ?? null;

  it("supprimée, elle quitte l'écran des joueurs", async () => {
    const id = await createMap(dm, "Auberge");
    await sendFog(id, "send", "brouillard");
    expect(await getActiveId(player)).toBe(id);
    const { errors } = await query(
      dm,
      `mutation ($input: MapDeleteInput!) {
        mapDelete(input: $input)
      }`,
      { input: { mapId: id } }
    );
    expect(errors).toBeUndefined();
    expect(await getActiveId(player)).toBeNull();
    // et le reste : un redémarrage ne la cherche plus
    await stop();
    await start();
    const socket = (await join("boussole", token))!;
    expect(await getActiveId(socket)).toBeNull();
    expect(await listMaps(socket)).toEqual([]);
  });

  it("son brouillard, envoyé en retard, ne remplace pas la suivante", async () => {
    const first = await createMap(dm, "Auberge");
    const second = await createMap(dm, "Forêt");
    await sendFog(first, "send", "joueurs");
    await sendFog(first, "send?onlyIfProjected", "à jour");
    expect(await readFog(first, "fog.live.png")).toBe("à jour");

    await sendFog(second, "send", "forêt");
    const { status } = await sendFog(
      first,
      "send?onlyIfProjected",
      "en retard"
    );
    expect(status).toBe(200);
    expect(await getActiveId(player)).toBe(second);
    // le MJ retrouvera ce brouillard, les joueurs gardent le leur
    expect(await readFog(first, "fog.progress.png")).toBe("en retard");
    expect(await readFog(first, "fog.live.png")).toBe("à jour");
  });

  it("un joueur ne peut pas en rendre une illisible", async () => {
    const id = await createMap(dm, "Auberge");
    const added = await query(
      dm,
      `mutation ($input: MapTokenAddManyInput!) {
        mapTokenAddMany(input: $input)
      }`,
      {
        input: {
          mapId: id,
          tokens: [
            {
              x: 10,
              y: 20,
              radius: 25,
              rotation: 0,
              color: "red",
              label: "Élya",
              isVisibleForPlayers: true,
              isMovableByPlayers: true,
              isLocked: false,
            },
          ],
        },
      }
    );
    expect(added.errors).toBeUndefined();
    const { body } = await send("GET", "/table-boussole/api/map", { token });
    const [{ id: tokenId }] = body.data.maps[0].tokens;
    const pc = await logIn("boussole", "joueurs-boussole");
    const move = (x: unknown) =>
      send("PATCH", `/table-boussole/api/map/${id}/token/${tokenId}`, {
        token: pc,
        body: { x, y: 30 },
      });
    for (const x of ["abc", null, { a: 1 }, [1]]) await move(x);
    const read = await query(player, `{ activeMap { id } }`);
    expect(read.errors).toBeUndefined();
    const maps = await send("GET", "/table-boussole/api/map", { token });
    expect(maps.body.data.maps[0].tokens[0]).toMatchObject({ x: 10, y: 30 });
    await move(12);
    const after = await send("GET", "/table-boussole/api/map", { token });
    expect(after.body.data.maps[0].tokens[0]).toMatchObject({ x: 12, y: 30 });
  });
});

describe("Administration", () => {
  it("reste fermée sans le bon mot de passe, ou s'il n'y en a pas", async () => {
    const dm = await logIn("boussole", "mj-boussole");
    for (const token of [null, dm, "admin.9999999999999.faux"]) {
      expect((await send("GET", "/api/admin/tables", { token })).status).toBe(
        401
      );
    }
    const token = await logInAdmin();
    expect((await send("GET", "/api/admin/tables", { token })).status).toBe(
      200
    );
    await stop();
    await start({ ADMIN_PASSWORD: null });
    expect((await send("GET", "/api/admin/tables", { token })).status).toBe(
      401
    );
    expect(
      (await send("POST", "/api/admin/auth", { body: { password: "" } })).status
    ).toBe(503);
  });

  it("l'accueil ne dit que ce qui est public", async () => {
    await createTable({ gameMaster: "Noé" });
    await createTable({ name: "Table secrète", isListed: false });
    const { body, text } = await send("GET", "/api/tables");
    expect(body.data.map((table: any) => table.name).sort()).toEqual([
      "La Boussole",
      "La Marche du Givre",
    ]);
    expect(text).not.toMatch(/password|joueurs-|outline|nextcloud/i);
    // masquée n'est pas fermée : son adresse suffit
    expect((await send("GET", "/table-secrete")).status).toBe(200);
  });

  it("changer l'adresse d'une table garde les liens déjà partagés", async () => {
    const { id } = await createTable();
    const token = await logInAdmin();
    await send("PATCH", `/api/admin/tables/${id}`, {
      token,
      body: { slug: "givre" },
    });
    expect((await send("GET", "/table-marche-du-givre/mj?a=1")).location).toBe(
      "/table-givre/mj?a=1"
    );
    expect(await logIn("marche-du-givre", "mj-givre")).toBeTruthy();
    const { status } = await send("POST", "/api/admin/tables", {
      token,
      body: {
        name: "Marche du givre",
        dmPassword: "autre-mj",
        pcPassword: "autre-joueurs",
      },
    });
    expect(status).toBe(409);
  });

  it("son MJ en règle le nom et l'adresse, mais ne peut pas la fermer", async () => {
    await createTable();
    const token = await logIn("marche-du-givre", "mj-givre");
    const patch = (body: Record<string, unknown>) =>
      send("PATCH", "/table-marche-du-givre/api/table/settings", {
        token,
        body,
      });
    const { status, body } = await patch({
      name: "Le Givre",
      gameMaster: "Noé",
      slug: "givre",
      isArchived: true,
    });
    expect(status).toBe(200);
    expect(body.data).toMatchObject({
      name: "Le Givre",
      gameMaster: "Noé",
      slug: "givre",
      isArchived: false,
    });
    expect((await send("GET", "/table-marche-du-givre/mj")).location).toBe(
      "/table-givre/mj"
    );
    // l'écran resté sur l'ancienne adresse continue d'enregistrer
    expect((await patch({ description: "Au nord" })).status).toBe(200);
    // celle d'une autre table reste prise
    expect((await patch({ slug: "boussole" })).status).toBe(409);
    expect(await logIn("boussole", "mj-boussole")).toBeTruthy();
  });

  it("archiver ferme la table et garde ses données", async () => {
    const { id } = await createTable();
    const givre = await logIn("marche-du-givre", "mj-givre");
    const socket = (await join("marche-du-givre", givre))!;
    await createMap(socket, "Col du givre");
    const token = await logInAdmin();
    const archive = (isArchived: boolean) =>
      send("PATCH", `/api/admin/tables/${id}`, { token, body: { isArchived } });
    expect((await archive(true)).body.data.status).toBe("closed");
    expect((await send("GET", "/table-marche-du-givre")).status).toBe(404);
    expect(await join("marche-du-givre", givre)).toBeNull();
    expect((await archive(false)).body.data.status).toBe("open");
    expect(await listMaps((await join("marche-du-givre", givre))!)).toEqual([
      "Col du givre",
    ]);
    // les anciennes adresses mènent à la première : elle reste ouverte
    const main = server.registry.getDefault().id;
    expect(
      (
        await send("PATCH", `/api/admin/tables/${main}`, {
          token,
          body: { isArchived: true },
        })
      ).status
    ).toBe(422);
  });

  it("une table abîmée n'empêche pas les autres de s'ouvrir", async () => {
    const { id } = await createTable();
    await stop();
    await fs.writeFile(path.join(data, "tables", id, "db.sqlite"), "abîmée");
    await start();
    expect((await send("GET", "/table-marche-du-givre/api/auth")).status).toBe(
      503
    );
    expect(await logIn("boussole", "mj-boussole")).toBeTruthy();
    const { body } = await send("GET", "/api/admin/tables", {
      token: await logInAdmin(),
    });
    expect(body.data.tables.map((table: any) => table.status)).toEqual([
      "open",
      "failed",
    ]);
  });
});

describe("Table dont les chiffres sont illisibles", () => {
  it("n'empêche pas d'administrer les autres", async () => {
    const { id } = await createTable();
    jest
      .spyOn(server.tables.getOpen(id)!, "getStats")
      .mockRejectedValue(new Error("SQLITE_CORRUPT"));
    const { status, body } = await send("GET", "/api/admin/tables", {
      token: await logInAdmin(),
    });
    expect(status).toBe(200);
    expect(body.data.tables.map((table: any) => table.stats)).toEqual([
      expect.objectContaining({ mapCount: 0 }),
      null,
    ]);
  });
});

describe("Boîte à idées", () => {
  it("tout le monde y ajoute, l'administrateur seul y efface", async () => {
    const add = (text: string) =>
      send("POST", "/api/ideas", { body: { text, author: "Noé" } });
    expect((await add("Une carte du monde")).body.data.text).toContain(
      "Noé : Une carte du monde"
    );
    const { text, version } = (await send("GET", "/api/ideas")).body.data;
    expect(await fs.readFile(path.join(data, "idees.txt"), "utf8")).toBe(text);

    const erase = (token: string | null) =>
      send("PUT", "/api/admin/ideas", { token, body: { text: "", version } });
    expect((await erase(null)).status).toBe(401);
    expect((await erase(await logIn("boussole", "mj-boussole"))).status).toBe(
      401
    );
    expect((await send("GET", "/api/ideas")).body.data.text).toBe(text);
    expect((await erase(await logInAdmin())).status).toBe(200);
    expect((await send("GET", "/api/ideas")).body.data.text).toBe("");
  });

  it("ne se remplit pas en rafale", async () => {
    const replies = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        send("POST", "/api/ideas", { body: { text: `idée ${i}` } })
      )
    );
    expect(replies.filter(({ status }) => status === 429)).toHaveLength(2);
  });
});

describe("Intégrations", () => {
  const settings = "/table-marche-du-givre/api/table/settings";
  let token: string;
  let id: string;
  beforeEach(async () => {
    id = (await createTable()).id;
    token = await logIn("marche-du-givre", "mj-givre");
  });

  it("un MJ ne peut pas faire appeler le réseau du serveur", async () => {
    for (const address of [
      url,
      "https://127.0.0.1",
      "https://localhost",
      "https://169.254.169.254",
      "https://[::1]",
      "https://[::ffff:10.0.0.1]",
      "https://10.0.0.5:9000",
    ]) {
      const { status, body } = await send("POST", `${settings}/outline/test`, {
        token,
        body: { url: address, token: "cle" },
      });
      expect([address, status >= 400, body.error.message]).toEqual([
        address,
        true,
        expect.stringMatching(/https:\/\/|joignable depuis Internet/),
      ]);
    }
  });

  it("changer l'adresse demande de ressaisir la clé", async () => {
    const save = (body: Record<string, unknown>) =>
      send("PUT", `${settings}/outline`, { token, body });
    expect(
      (
        await save({
          url: "https://wiki.exemple.fr/",
          token: "cle-tres-secrete",
        })
      ).body.data.outline
    ).toMatchObject({ url: "https://wiki.exemple.fr", tokenHint: "rete" });
    // sans clé : l'ancienne est gardée, si l'adresse n'a pas changé
    expect(
      (await save({ url: "https://wiki.exemple.fr", heroesFolder: "Givre" }))
        .body.data.outline
    ).toMatchObject({ hasToken: true, heroesFolder: "Givre" });
    expect((await save({ url: "https://pirate.exemple.fr" })).status).toBe(422);
    expect(
      (
        await send("POST", `${settings}/outline/test`, {
          token,
          body: { url: "https://pirate.exemple.fr" },
        })
      ).status
    ).toBe(422);
  });

  it("deux tables ne rangent pas leurs séances au même endroit", async () => {
    const main = server.registry.getDefault().id;
    const admin = await logInAdmin();
    const nuage = {
      url: "https://nuage.exemple.fr",
      user: "axel",
      password: "application",
    };
    await send("PUT", `/api/admin/tables/${main}/nextcloud`, {
      token: admin,
      body: { ...nuage, directory: "DnD" },
    });
    const save = (directory: string) =>
      send("PUT", `${settings}/nextcloud`, {
        token,
        body: { ...nuage, directory },
      });
    expect((await save("DnD")).status).toBe(422);
    expect((await save("/DnD/A traiter/Givre")).status).toBe(422);
    expect((await save("DnD/../DnD")).status).toBe(422);
    expect((await save("DnD/Givre")).body.data.nextcloud.directory).toBe(
      "DnD/Givre"
    );
    expect(server.registry.get(id).nextcloud!.backupsDirectory).toBe(
      "DnD/Givre/Sauvegardes"
    );
  });
});

test("les écrans savent ce qui est relié, et l'apprennent sans se recharger", async () => {
  const token = await logInAdmin();
  const { id, slug } = await createTable();
  const settings = `/api/admin/tables/${id}`;
  const player = (await join(slug, await logIn(slug, "joueurs-givre")))!;
  const operation = "{ tableIntegrations { hasWiki hasCloud } }";
  const read = async () =>
    (await query(player, operation)).data.tableIntegrations;
  expect(await read()).toEqual({ hasWiki: false, hasCloud: false });

  await query(player, `query Live @live ${operation}`);
  const updated = new Promise((resolve) =>
    player.once("@graphql/result", resolve)
  );
  const { status } = await send("PUT", `${settings}/outline`, {
    token,
    body: { url: "https://wiki.test", token: "cle" },
  });
  expect(status).toBe(200);
  expect(JSON.stringify(await updated)).toContain("hasWiki");
  expect(await read()).toEqual({ hasWiki: true, hasCloud: false });

  await send("DELETE", `${settings}/outline`, { token });
  expect(await read()).toEqual({ hasWiki: false, hasCloud: false });
});
