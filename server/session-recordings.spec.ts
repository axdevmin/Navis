/**
 * @jest-environment node
 */
import * as http from "http";
import * as os from "os";
import * as path from "path";
import type { AddressInfo } from "net";
import * as fs from "fs-extra";
import { NextcloudClient } from "./nextcloud";
import { SessionRecordings } from "./session-recordings";
import { createResourceTaskProcessor } from "./util";

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

/** Faux Nextcloud en mémoire : juste assez de WebDAV pour la publication. */
const createFakeNextcloud = async () => {
  const files = new Map<string, Buffer>();
  const directories = new Set<string>(["DnD"]);
  const log: Array<string> = [];
  const state = { failOn: null as null | string };
  const toPath = (url: string) =>
    decodeURIComponent(new URL(url, "http://x").pathname).replace(
      "/remote.php/dav/files/axel/",
      ""
    );

  const server = http.createServer((req, res) => {
    const target = toPath(req.url!);
    const chunks: Array<Buffer> = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      const reply = (status: number) => {
        log.push(`${req.method} ${target} ${status}`);
        res.statusCode = status;
        res.end();
      };
      if (state.failOn === req.method) return reply(507);
      switch (req.method) {
        case "PROPFIND":
          return reply(directories.has(target) ? 207 : 404);
        case "MKCOL":
          if (directories.has(target)) return reply(405);
          directories.add(target);
          return reply(201);
        case "PUT":
          files.set(target, Buffer.concat(chunks as any));
          return reply(201);
        case "DELETE":
          return reply(404);
        case "MOVE": {
          const destination = toPath(req.headers.destination as string);
          if (directories.has(destination)) return reply(412);
          for (const [name, content] of Array.from(files)) {
            if (name.startsWith(`${target}/`)) {
              files.delete(name);
              files.set(name.replace(target, destination), content);
            }
          }
          directories.add(destination);
          return reply(201);
        }
        default:
          return reply(400);
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    client: new NextcloudClient({
      url: `http://127.0.0.1:${port}`,
      user: "axel",
      password: "test",
    }),
    files,
    directories,
    log,
    state,
    close: () => server.close(),
  };
};

describe("SessionRecordings", () => {
  let dataDirectory: string;
  let nextcloud: ReturnType<typeof createFakeNextcloud> extends Promise<infer T>
    ? T
    : never;

  const createStore = (client: NextcloudClient | null = nextcloud.client) =>
    new SessionRecordings({
      dataDirectory,
      processTask: createResourceTaskProcessor(),
      nextcloud: client,
    });

  const settle = async (store: SessionRecordings, id: string) => {
    for (let i = 0; i < 200 && store.get(id).status === "publishing"; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    return store.get(id);
  };

  beforeEach(async () => {
    dataDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "navis-rec-"));
    nextcloud = await createFakeNextcloud();
  });
  afterEach(async () => {
    nextcloud.close();
    await fs.remove(dataDirectory);
  });

  it("écrit les morceaux dans l'ordre, ignore les renvois et refuse les trous", async () => {
    const store = createStore();
    const { id } = await store.create("2026-12-25");
    await store.addPart(id, "webm");
    await store.appendChunk(id, 0, 0, Buffer.from("un"), 10);
    await store.appendChunk(id, 0, 0, Buffer.from("un"), 10);
    await expect(
      store.appendChunk(id, 0, 2, Buffer.from("trois"), 30)
    ).rejects.toMatchObject({ code: "ERR_CHUNK_GAP" });
    await store.appendChunk(id, 0, 1, Buffer.from("deux"), 20);

    const content = await fs.readFile(
      path.join(dataDirectory, "session-recordings", id, "partie-01.webm"),
      "utf-8"
    );
    expect(content).toEqual("undeux");
    expect(store.get(id).durationSeconds).toEqual(20);
  });

  it("retrouve un enregistrement après un redémarrage et le poursuit", async () => {
    const { id } = await createStore().create("2026-12-25");
    const first = createStore();
    await first.addPart(id, "webm");
    await first.appendChunk(id, 0, 0, Buffer.from("avant"), 10);

    const second = createStore();
    expect(await second.addPart(id, "webm")).toEqual({ part: 1 });
    expect(second.get(id).parts).toHaveLength(2);
  });

  it("dépose tout à l'écart puis déplace le dossier en une fois", async () => {
    const store = createStore();
    const { id } = await store.create("2026-12-25");
    for (const [part, content] of ["heure 1", "heure 2"].entries()) {
      await store.addPart(id, "webm");
      await store.appendChunk(id, part, 0, Buffer.from(content), 3600);
    }
    await store.addCapture(id, JPEG, { caption: "Fin", offsetSeconds: 90 });
    await store.addCapture(id, JPEG, { caption: "Début", offsetSeconds: 5 });
    await store.publish(id);

    expect(await settle(store, id)).toMatchObject({
      status: "published",
      publishedAs: "DnD/A traiter/2026-12-25",
    });
    const root = "DnD/A traiter/2026-12-25";
    expect(Array.from(nextcloud.files.keys()).sort()).toEqual([
      `${root}/Enregistrement (1).webm`,
      `${root}/Enregistrement.webm`,
      `${root}/captures/capture-01.jpg`,
      `${root}/captures/capture-02.jpg`,
      `${root}/captures/captures.json`,
    ]);
    expect(
      JSON.parse(
        nextcloud.files.get(`${root}/captures/captures.json`)!.toString()
      )
    ).toEqual([
      { fichier: "capture-01.jpg", legende: "Début", instant_s: 5 },
      { fichier: "capture-02.jpg", legende: "Fin", instant_s: 90 },
    ]);
    // rien n'est jamais écrit directement dans le dossier surveillé
    expect(
      nextcloud.log.filter((line) => line.startsWith("PUT DnD/A traiter"))
    ).toEqual([]);
    expect(nextcloud.log[nextcloud.log.length - 1]).toMatch(/^MOVE/);
  });

  it("ne reprend pas le nom d'une séance déjà traitée le même jour", async () => {
    nextcloud.directories.add("DnD/Traitees/2026-12-25");
    const store = createStore();
    const { id } = await store.create("2026-12-25");
    await store.addPart(id, "webm");
    await store.appendChunk(id, 0, 0, Buffer.from("son"), 10);
    await store.publish(id);
    expect((await settle(store, id)).publishedAs).toEqual(
      "DnD/A traiter/2026-12-25-2"
    );
  });

  it("garde l'enregistrement et permet de réessayer si l'envoi échoue", async () => {
    const store = createStore();
    const { id } = await store.create("2026-12-25");
    await store.addPart(id, "webm");
    await store.appendChunk(id, 0, 0, Buffer.from("son"), 10);

    nextcloud.state.failOn = "PUT";
    await store.publish(id);
    const failed = await settle(store, id);
    expect(failed.status).toEqual("error");
    expect(failed.error).toMatch(/place/);

    nextcloud.state.failOn = null;
    await store.publish(id);
    expect((await settle(store, id)).status).toEqual("published");
  });

  it("refuse de publier sans son ou sans Nextcloud", async () => {
    const store = createStore();
    const { id } = await store.create("2026-12-25");
    await expect(store.publish(id)).rejects.toMatchObject({
      code: "ERR_EMPTY_RECORDING",
    });
    await expect(createStore(null).publish(id)).rejects.toMatchObject({
      code: "ERR_NEXTCLOUD_NOT_CONFIGURED",
    });
  });
});
