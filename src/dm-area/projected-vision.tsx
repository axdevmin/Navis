import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useLiveQuery } from "../hooks/use-live-query";
import { loadImage } from "../util";
import { useFetch } from "./fetch-context";
import { SYNC_MODE_KEY, syncModeModel } from "./players-status";
import {
  findVisionMoves,
  getVisionPositions,
  revealVisionMoves,
  VisionMap,
  VisionMove,
  VisionPositions,
} from "./vision-memory";
import { projectedVisionQuery } from "./__generated__/projectedVisionQuery.graphql";

const ProjectedVisionQuery = graphql`
  query projectedVisionQuery @live {
    activeMap {
      id
      resetRevision
      mediaType
      mapImageUrl
      grid {
        columnWidth
      }
      tokens {
        id
        label
        x
        y
        visionRadius
        visionMemory
      }
      rooms {
        points
        blocksVision
      }
    }
  }
`;

type ProjectedMap = NonNullable<projectedVisionQuery["response"]["activeMap"]>;

const RETRY_MS = 2000;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const loadVideoWidth = (src: string) =>
  new Promise<number>((resolve, reject) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.onloadedmetadata = () => {
      resolve(video.videoWidth);
      video.removeAttribute("src");
      video.load();
    };
    video.onerror = () => reject(new Error("La vidéo ne se charge pas."));
    video.src = src;
  });

/** Largeur d'origine de la carte : les positions y sont comptées. */
const loadMapWidth = async (map: ProjectedMap) =>
  map.mediaType === "video"
    ? loadVideoWidth(map.mapImageUrl)
    : (await loadImage(map.mapImageUrl).promise).naturalWidth;

type Fetch = typeof window.fetch;

type PendingMoves = { map: ProjectedMap; moves: Array<VisionMove> };

/** Le brouillard enregistré ; `null` si la carte n'en a pas. */
const loadFog = async (fetch: Fetch, mapId: string) => {
  for (const name of ["fog", "fog-live"]) {
    const response = await fetch(`/map/${mapId}/${name}`, {
      cache: "no-store",
    });
    if (response.ok) return createImageBitmap(await response.blob());
    if (response.status !== 404) throw new Error("Brouillard injoignable.");
  }
  return null;
};

const reveal = async (
  fetch: Fetch,
  map: ProjectedMap,
  moves: ReadonlyArray<VisionMove>,
  mapWidth: number
) => {
  const fog = await loadFog(fetch, map.id);
  // sans brouillard, les joueurs voient déjà tout
  if (fog === null) return;
  const canvas = document.createElement("canvas");
  canvas.width = fog.width;
  canvas.height = fog.height;
  canvas.getContext("2d")!.drawImage(fog, 0, 0);
  fog.close();
  revealVisionMoves(canvas, map as VisionMap, moves, canvas.width / mapWidth);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve)
  );
  if (blob === null) return;
  const body = new FormData();
  body.append("image", new File([blob], "fog.png", { type: "image/png" }));
  const syncMode = syncModeModel.decode(
    window.localStorage.getItem(SYNC_MODE_KEY)
  );
  const response = await fetch(
    syncMode === "direct"
      ? `/map/${map.id}/send?onlyIfProjected`
      : `/map/${map.id}/fog`,
    { method: "POST", body }
  );
  if (!response.ok) throw new Error("Le brouillard n'est pas enregistré.");
};

/**
 * Pendant que le MJ travaille sur une autre carte, les joueurs avancent sur
 * celle qui est projetée : leur vision continue d'y effacer le brouillard.
 * N'existe que pendant ce temps : la carte ouverte s'en occupe seule.
 */
export const ProjectedVision = (props: { mapId: string }) => {
  const fetch = useFetch();
  const response = useLiveQuery<projectedVisionQuery>(ProjectedVisionQuery);
  const map = response.data?.activeMap ?? null;

  const seenRef = React.useRef<{
    key: string;
    positions: VisionPositions;
  } | null>(null);
  const pendingRef = React.useRef<PendingMoves | null>(null);
  const isWorkingRef = React.useRef(false);
  const isMountedRef = React.useRef(true);
  React.useEffect(
    () => () => {
      isMountedRef.current = false;
    },
    []
  );
  const mapWidthRef = React.useRef<{ url: string; width: number } | null>(null);

  const getPending = () => pendingRef.current;
  const work = async () => {
    if (isWorkingRef.current) return;
    isWorkingRef.current = true;
    while (pendingRef.current !== null && isMountedRef.current) {
      const { map, moves } = pendingRef.current;
      pendingRef.current = null;
      try {
        if (mapWidthRef.current?.url !== map.mapImageUrl) {
          mapWidthRef.current = {
            url: map.mapImageUrl,
            width: await loadMapWidth(map),
          };
        }
        await reveal(fetch, map, moves, mapWidthRef.current.width);
      } catch (err) {
        console.error(err);
        // les déplacements arrivés entre-temps s'ajoutent à ceux-ci
        const next = getPending();
        if (next === null || next.map.id === map.id) {
          pendingRef.current = {
            map: next?.map ?? map,
            moves: [...moves, ...(next?.moves ?? [])],
          };
        }
        await wait(RETRY_MS);
      }
    }
    isWorkingRef.current = false;
  };

  React.useEffect(() => {
    if (map === null) {
      seenRef.current = null;
      return;
    }
    // une autre requête vient d'annoncer la carte projetée : le reste arrive
    if (!map.tokens || !map.rooms || !map.mapImageUrl) return;
    const previous = seenRef.current;
    // une remise à zéro ramène les tokens en arrière : ce n'est pas un trajet
    const key = `${map.id}:${map.resetRevision}`;
    seenRef.current = { key, positions: getVisionPositions(map.tokens) };
    if (previous === null || previous.key !== key) return;
    if (map.id !== props.mapId || map.mediaType === "video_url") return;
    const moves = findVisionMoves(previous.positions, map.tokens);
    if (moves.length === 0) return;
    const pending = pendingRef.current;
    pendingRef.current = {
      map,
      moves: [...(pending?.map.id === map.id ? pending.moves : []), ...moves],
    };
    void work();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  return null;
};
