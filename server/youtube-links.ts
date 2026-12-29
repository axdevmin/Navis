export type YouTubeLink = {
  videoId: string | null;
  playlistId: string | null;
};

const VIDEO_ID = /^[\w-]{11}$/;
const PLAYLIST_ID = /^[\w-]{12,64}$/;
/** « Mix » fabriqués pour chaque visiteur, et listes privées : illisibles ailleurs. */
const PERSONAL_LIST = /^(RD|WL$|LL$|LM$)/;

const HOSTS = [
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "www.youtube-nocookie.com",
];

/** Ce que désigne une adresse copiée depuis YouTube ; null : rien de lisible. */
export const parseYouTubeLink = (text: string): YouTubeLink | null => {
  let url: URL;
  try {
    const trimmed = text.trim();
    url = new URL(
      /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
    );
  } catch {
    return null;
  }
  const [, first = "", second = ""] = url.pathname.split("/");
  let videoId: string | null = null;
  if (url.hostname === "youtu.be") videoId = first;
  else if (!HOSTS.includes(url.hostname)) return null;
  else if (first === "watch") videoId = url.searchParams.get("v");
  else if (["embed", "live", "shorts", "v"].includes(first)) videoId = second;

  const list = url.searchParams.get("list");
  const link = {
    videoId: videoId && VIDEO_ID.test(videoId) ? videoId : null,
    playlistId:
      list && PLAYLIST_ID.test(list) && !PERSONAL_LIST.test(list) ? list : null,
  };
  return link.videoId || link.playlistId ? link : null;
};
