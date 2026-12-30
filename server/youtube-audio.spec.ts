import * as fs from "fs-extra";
import * as os from "os";
import * as path from "path";
import { explainFailure, Run, YouTubeAudio } from "./youtube-audio";

const FIRST = "aaaaaaaaaaa";
const SECOND = "bbbbbbbbbbb";
let directory: string;

beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), "navis-youtube-"));
});
afterEach(() => fs.remove(directory));

const valueOf = (args: Array<string>, name: string) =>
  args[args.indexOf(name) + 1];

/** yt-dlp qui réussit : dépose un fichier de dix octets. */
const succeed: Run = async (args, { onLine }) => {
  const id = args[args.length - 1].slice(-11);
  onLine?.("navis-progress: 40.0%");
  await fs.writeFile(
    path.join(valueOf(args, "--paths"), `${id}.m4a`),
    "0123456789"
  );
  return { code: 0, stdout: "", stderr: "" };
};

const create = (run: Run, maxCacheBytes?: number) =>
  new YouTubeAudio({ dataDirectory: directory, run, maxCacheBytes });

/** Attend que cette piste ne soit plus en chargement. */
const settled = (youTube: YouTubeAudio, id: string) =>
  new Promise<void>((resolve) => {
    const stop = youTube.listen({
      onChange: () => {
        if (youTube.getStatus(id).type === "loading") return;
        stop();
        resolve();
      },
    });
  });

test("une piste est récupérée une seule fois, puis servie du disque", async () => {
  const run = jest.fn(succeed);
  const youTube = create(run);
  const done = settled(youTube, FIRST);
  youTube.prepare(FIRST);
  youTube.prepare(FIRST);
  expect(youTube.getStatus(FIRST).type).toBe("loading");
  expect(youTube.getFilePath(FIRST)).toBeNull();
  await done;
  expect(youTube.getStatus(FIRST)).toEqual({ type: "ready" });
  expect(await fs.pathExists(youTube.getFilePath(FIRST)!)).toBe(true);
  // après un redémarrage aussi
  const reopened = create(run);
  reopened.prepare(FIRST);
  expect(run).toHaveBeenCalledTimes(1);
});

test("la place manque : la plus ancienne part, jamais celle qui joue", async () => {
  const youTube = create(succeed, 15);
  let done = settled(youTube, FIRST);
  youTube.prepare(FIRST);
  await done;
  youTube.listen({ getKept: () => [FIRST] });
  done = settled(youTube, SECOND);
  youTube.prepare(SECOND);
  await done;
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(youTube.getFilePath(FIRST)).not.toBeNull();
  expect(youTube.getFilePath(SECOND)).toBeNull();
});

test("yt-dlp absent, ou direct écarté : le MJ sait pourquoi", async () => {
  const missing = create(async () => {
    throw Object.assign(new Error("spawn"), { code: "ENOENT" });
  });
  let done = settled(missing, FIRST);
  missing.prepare(FIRST);
  await done;
  expect(missing.getStatus(FIRST)).toMatchObject({
    message: expect.stringContaining("installé"),
    isTrackFault: false,
  });
  const live = create(async () => ({ code: 0, stdout: "", stderr: "" }));
  done = settled(live, FIRST);
  live.prepare(FIRST);
  await done;
  expect(live.getStatus(FIRST)).toMatchObject({
    message: expect.stringContaining("direct"),
    // la vidéo, elle, se lit : la playlist n'a pas à passer à la suivante
    isTrackFault: false,
  });
});

test("les titres d'une playlist, sans les vidéos retirées", async () => {
  const youTube = create(async () => ({
    code: 0,
    stderr: "",
    stdout: JSON.stringify({
      entries: [
        { id: FIRST, title: "Route", duration: 61.5 },
        { id: SECOND, title: "[Deleted video]" },
        { id: "../../etc", title: "x" },
        { id: "ccccccccccc", title: "Donjon", duration: null },
      ],
    }),
  }));
  expect(await youTube.listTracks("playlist", "PL")).toEqual([
    { id: FIRST, title: "Route", duration: 61.5 },
    { id: "ccccccccccc", title: "Donjon", duration: 0 },
  ]);
});

test.each([
  ["Sign in to confirm you\u2019re not a bot", false],
  ["ERROR: [youtube] x: Video unavailable", true],
  ["ERROR: [youtube] x: Private video. Sign in", true],
  ["n'importe quoi", false],
])("« %s » concerne la vidéo : %s", (stderr, isTrackFault) => {
  expect(explainFailure(stderr).isTrackFault).toBe(isTrackFault);
});
