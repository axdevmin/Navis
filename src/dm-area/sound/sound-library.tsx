import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useMutation } from "relay-hooks";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import { controlBase } from "../../ui";
import * as Icon from "../../feather-icons";
import { Input } from "../../input";
import { ToggleRow } from "../../token-inspector";
import { buildApiUrl } from "../../public-url";
import { uploadFile } from "../../upload-file";
import { useAccessToken } from "../../hooks/use-access-token";
import { useConfirmationDialog } from "../../hooks/use-confirmation-dialog";
import { useErrorToast } from "../../hooks/use-error-toast";
import { useGetIsMounted } from "../../hooks/use-get-is-mounted";
import { usePersistedState } from "../../hooks/use-persisted-state";
import { videoError, useVideoSlot } from "../../sound/local-sound";
import { parseYouTubeLink } from "../../../server/youtube-links";
import { getServerMessage } from "../../server-message";
import { formatDuration } from "./format-duration";
import {
  canStop,
  EffectProgress,
  EffectRun,
  EffectRuns,
} from "./effect-progress";
import { FoldSection } from "./fold-section";
import { Hint, Segment, Segments } from "./sound-ui";
import { useSoundChange } from "./use-sound-change";
import { soundBar_Query } from "./__generated__/soundBar_Query.graphql";
import { soundLibrary_AddMutation } from "./__generated__/soundLibrary_AddMutation.graphql";
import {
  soundLibrary_UpdateMutation,
  SoundUpdateInput,
} from "./__generated__/soundLibrary_UpdateMutation.graphql";
import { soundLibrary_RefreshMutation } from "./__generated__/soundLibrary_RefreshMutation.graphql";
import { soundLibrary_DeleteMutation } from "./__generated__/soundLibrary_DeleteMutation.graphql";

const AddMutation = graphql`
  mutation soundLibrary_AddMutation($input: SoundAddYouTubeInput!) {
    soundAddYouTube(input: $input) {
      id
    }
  }
`;

const UpdateMutation = graphql`
  mutation soundLibrary_UpdateMutation($input: SoundUpdateInput!) {
    soundUpdate(input: $input) {
      id
    }
  }
`;

const DeleteMutation = graphql`
  mutation soundLibrary_DeleteMutation($input: SoundDeleteInput!) {
    soundDelete(input: $input)
  }
`;

const RefreshMutation = graphql`
  mutation soundLibrary_RefreshMutation($input: SoundRefreshTracksInput!) {
    soundRefreshTracks(input: $input) {
      id
    }
  }
`;

type State = soundBar_Query["response"]["soundState"];
type Item = soundBar_Query["response"]["soundLibrary"][number];
type Change = ReturnType<typeof useSoundChange>;
type Usage = "music" | "ambience" | "effect";

const AUDIO_ACCEPT = "audio/*,.mp3,.m4a,.aac,.ogg,.oga,.opus,.wav,.flac,.webm";
const MAX_FILE_MEGABYTES = 60;

/** La vidéo, pour le MJ seul : muette, et rabattue si elle gêne. */
export const MutedVideo = (props: { status: string; output: string }) => {
  const [isOpen, setIsOpen] = usePersistedState<boolean>("dmSoundVideo", {
    encode: String,
    decode: (value) => value === "true",
  });
  const error = videoError.use();
  const setSlot = useVideoSlot();
  return (
    <VideoDrawer>
      <VideoToggle
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
      >
        {isOpen ? (
          <Icon.ChevronDown boxSize="14px" />
        ) : (
          <Icon.ChevronUp boxSize="14px" />
        )}
        Vidéo YouTube
        <small>
          {props.status === "error" && props.output === "dm"
            ? "donne le son"
            : "muette, visible de vous seul"}
        </small>
      </VideoToggle>
      {isOpen ? (
        <>
          <VideoSlot ref={setSlot} />
          {error ? <Alert role="alert">{error}</Alert> : null}
        </>
      ) : null}
    </VideoDrawer>
  );
};

const FILTERS = [
  { id: "map", label: "Cette carte" },
  { id: "favorite", label: "Favoris" },
  { id: "all", label: "Tout" },
] as const;
type Filter = typeof FILTERS[number]["id"];

/** Ajouter une musique, la retrouver, la lancer. */
export const MusicLibrary = (props: {
  mapId: string;
  items: ReadonlyArray<Item>;
  music: State["music"];
  change: Change;
}) => {
  const { items, mapId, change } = props;
  const [filter, setFilter] = usePersistedState<Filter>("dmMusicFilter", {
    encode: String,
    decode: (value) => FILTERS.find(({ id }) => id === value)?.id ?? "all",
  });
  const shown = items.filter((item) =>
    filter === "map"
      ? item.mapIds.includes(mapId)
      : filter === "favorite"
      ? item.isFavorite
      : true
  );
  return (
    <>
      {/* ajoutée pendant qu'un filtre est posé, elle semblerait perdue */}
      <AddYouTube onAdded={() => setFilter("all")} />
      <Filters role="group" aria-label="Filtrer les musiques">
        {FILTERS.map(({ id, label }) => (
          <FilterButton
            key={id}
            type="button"
            aria-pressed={filter === id}
            onClick={() => setFilter(id)}
          >
            {label}
          </FilterButton>
        ))}
        <ImportButton usage="music" onAdded={() => setFilter("all")} />
      </Filters>
      {shown.length === 0 ? (
        <Hint>
          {items.length === 0
            ? "Copiez le lien d'une vidéo ou d'une playlist YouTube, puis collez-le ci-dessus."
            : filter === "map"
            ? "Aucune musique liée à cette carte. Dans « Tout », le bouton en forme de maillon en lie une."
            : "Aucun favori. L'étoile d'une musique la range ici."}
        </Hint>
      ) : (
        <List>
          {shown.map((item) => {
            const isCurrent = props.music?.itemId === item.id;
            const isPlaying = isCurrent && props.music?.isPlaying === true;
            return (
              <SoundRow
                key={item.id}
                item={item}
                mapId={mapId}
                isOn={isCurrent}
                icon={
                  isPlaying ? (
                    <Icon.Pause boxSize="14px" />
                  ) : (
                    <Icon.Play boxSize="14px" />
                  )
                }
                actionLabel={isPlaying ? "Mettre en pause" : "Jouer"}
                onPress={() =>
                  change(
                    isCurrent ? { isPlaying: !isPlaying } : { play: item.id }
                  )
                }
                currentVideoId={isCurrent ? props.music!.videoId : null}
                onPlayTrack={(track) => change({ play: item.id, track })}
              />
            );
          })}
        </List>
      )}
    </>
  );
};

const AddYouTube = (props: { onAdded: () => void }) => {
  const [add, { loading }] = useMutation<soundLibrary_AddMutation>(AddMutation);
  const [link, setLink] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const parsed = parseYouTubeLink(link);
  const hasBoth = parsed?.videoId != null && parsed.playlistId != null;

  const submit = async (isVideoOnly: boolean) => {
    if (loading) return;
    if (!parsed) {
      setError("Collez l'adresse d'une vidéo ou d'une playlist YouTube.");
      return;
    }
    setError(null);
    try {
      await add({ variables: { input: { link, isVideoOnly } } });
      setLink("");
      props.onAdded();
    } catch (err) {
      console.error(err);
      setError(getServerMessage(err, "Cette musique n'a pas pu être ajoutée."));
    }
  };

  return (
    <AddForm
      onSubmit={(ev) => {
        ev.preventDefault();
        submit(false);
      }}
    >
      <Input
        value={link}
        placeholder="Coller un lien YouTube"
        aria-label="Lien d'une vidéo ou d'une playlist YouTube"
        aria-invalid={error !== null}
        onChange={(ev) => {
          setLink(ev.target.value);
          setError(null);
        }}
      />
      {link.trim() === "" ? (
        <TextLink
          href="https://www.youtube.com/results?search_query=rpg+ambience"
          target="_blank"
          rel="noopener noreferrer"
        >
          <Icon.ExternalLink boxSize="14px" />
          YouTube
        </TextLink>
      ) : hasBoth ? null : (
        <AddButton type="submit" disabled={loading}>
          {loading ? "Ajout…" : "Ajouter"}
        </AddButton>
      )}
      {hasBoth ? (
        <Choice>
          <AddButton type="submit" disabled={loading}>
            Toute la playlist
          </AddButton>
          <AddButton
            type="button"
            disabled={loading}
            onClick={() => submit(true)}
          >
            Cette vidéo seule
          </AddButton>
        </Choice>
      ) : null}
      {error ? <Alert role="alert">{error}</Alert> : null}
    </AddForm>
  );
};

const ImportButton = (props: { usage: Usage; onAdded?: () => void }) => {
  const accessToken = useAccessToken();
  const showError = useErrorToast();
  const getIsMounted = useGetIsMounted();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [progress, setProgress] = React.useState<string | null>(null);

  const send = async (files: Array<File>) => {
    for (const [index, file] of files.entries()) {
      const count = files.length > 1 ? ` ${index + 1}/${files.length}` : "";
      setProgress(`Envoi${count}…`);
      const dot = file.name.lastIndexOf(".");
      const query = new URLSearchParams({
        title: dot > 0 ? file.name.slice(0, dot) : file.name,
        extension: file.name.slice(dot + 1),
        usage: props.usage,
      });
      if (file.size > MAX_FILE_MEGABYTES * 1024 * 1024) {
        showError(
          `« ${file.name} » dépasse ${MAX_FILE_MEGABYTES} Mo : il n'a pas été importé.`
        )(new Error("too large"));
        continue;
      }
      const duration = await readDuration(file);
      if (duration !== null) query.set("duration", String(duration));
      const result = await uploadFile({
        url: buildApiUrl(`/sounds?${query}`),
        method: "POST",
        body: file,
        headers: {
          "Content-Type": "application/octet-stream",
          Authorization: accessToken ? `Bearer ${accessToken}` : null,
        },
        onProgress: ({ fraction }) => {
          if (fraction !== null && getIsMounted()) {
            setProgress(`Envoi${count} ${Math.round(fraction * 100)} %`);
          }
        },
      }).done;
      if (result.type === "error") {
        showError(`« ${file.name} » n'a pas pu être importé.`)(result);
      }
    }
    if (!getIsMounted()) return;
    setProgress(null);
    props.onAdded?.();
  };

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        hidden
        multiple
        accept={AUDIO_ACCEPT}
        onChange={(ev) => {
          const files = Array.from(ev.target.files ?? []);
          // le même fichier peut être choisi deux fois de suite
          ev.target.value = "";
          if (files.length > 0) send(files);
        }}
      />
      <ImportTrigger
        type="button"
        disabled={progress !== null}
        title="Ajouter un fichier audio de cet ordinateur"
        onClick={() => inputRef.current?.click()}
      >
        <Icon.Plus boxSize="14px" />
        {progress ?? "Fichier"}
      </ImportTrigger>
    </>
  );
};

/** Les fichiers du MJ, sous les sons fournis. */
export const OwnSounds = (props: {
  usage: Usage;
  mapId: string;
  items: ReadonlyArray<Item>;
  isOn?: (id: string) => boolean;
  runs?: EffectRuns;
  onPress: (id: string) => void;
  onStop?: (id: string) => void;
}) => (
  <FoldSection
    id={`${props.usage}-own`}
    title="Mes sons"
    isOpenAtFirst
    content={props.items.map(({ title }) => title)}
    playing={props.items
      .filter(({ id }) => props.isOn?.(id) || props.runs?.has(id))
      .map(({ title }) => title)}
    action={<ImportButton usage={props.usage} />}
  >
    {props.items.length === 0 ? (
      <Hint>
        Vos propres fichiers audio apparaîtront ici : « Fichier » en ajoute.
      </Hint>
    ) : (
      <List>
        {[...props.items]
          .sort((a, b) => Number(b.isFavorite) - Number(a.isFavorite))
          .map((item) => {
            const isOn = props.isOn?.(item.id) === true;
            return (
              <SoundRow
                key={item.id}
                item={item}
                mapId={props.mapId}
                isOn={isOn}
                run={props.runs?.get(item.id)}
                icon={
                  isOn ? (
                    <Icon.Pause boxSize="14px" />
                  ) : (
                    <Icon.Play boxSize="14px" />
                  )
                }
                actionLabel={isOn ? "Arrêter" : "Jouer"}
                onPress={() => props.onPress(item.id)}
                onStop={() => props.onStop?.(item.id)}
              />
            );
          })}
      </List>
    )}
  </FoldSection>
);

const KIND_LABELS: Record<string, string> = {
  playlist: "Playlist",
  video: "YouTube",
  file: "Fichier",
};

const SoundRow = (props: {
  item: Item;
  mapId: string;
  isOn: boolean;
  /** Un bruitage qui n'a pas fini. */
  run?: EffectRun;
  icon: React.ReactNode;
  actionLabel: string;
  onPress: () => Promise<unknown> | void;
  onStop?: () => void;
  /** Le titre qui joue, si c'est cette playlist. */
  currentVideoId?: string | null;
  onPlayTrack?: (videoId: string) => void;
}) => {
  const { item, mapId } = props;
  const [update] = useMutation<soundLibrary_UpdateMutation>(UpdateMutation);
  const [remove] = useMutation<soundLibrary_DeleteMutation>(DeleteMutation);
  const showError = useErrorToast();
  const [dialog, confirm] = useConfirmationDialog();
  const [isOpen, setIsOpen] = React.useState(false);
  const [areTracksShown, setAreTracksShown] = React.useState(false);
  const [isStarting, setIsStarting] = React.useState(false);
  const getIsMounted = useGetIsMounted();
  const [refresh, { loading: isRefreshing }] =
    useMutation<soundLibrary_RefreshMutation>(RefreshMutation);
  const isPlaylist = item.kind === "playlist";
  const refreshTracks = () => {
    refresh({ variables: { input: { id: item.id } } }).catch((error) =>
      showError(getServerMessage(error, "Les titres n'ont pas pu être lus."))(
        error
      )
    );
  };
  const isLinked = item.mapIds.includes(mapId);
  const isMusic = item.usage === "music";
  const save = (patch: Omit<SoundUpdateInput, "id">) =>
    update({ variables: { input: { id: item.id, ...patch } } }).catch(
      showError("Ce changement n'a pas été enregistré.")
    );

  return (
    <li>
      {dialog}
      <Row isOn={props.isOn}>
        <RowMain
          type="button"
          aria-label={`${props.actionLabel} : ${item.title}`}
          aria-busy={isStarting}
          onClick={async () => {
            // la première fois, YouTube met un instant à donner les titres
            setIsStarting(true);
            await props.onPress();
            if (getIsMounted()) setIsStarting(false);
          }}
        >
          {props.run ? (
            <EffectProgress key={props.run.number} run={props.run} />
          ) : null}
          {props.icon}
          <span>
            <strong>{item.title}</strong>
            {isMusic ? (
              <small>
                {KIND_LABELS[item.kind]}
                {item.tracks.length > 1
                  ? ` · ${item.tracks.length} titres`
                  : ""}
                {item.isCombat ? " · combat" : ""}
              </small>
            ) : null}
          </span>
        </RowMain>
        {props.run && canStop(props.run) ? (
          <RowButton
            type="button"
            title="Arrêter"
            aria-label={`Arrêter : ${item.title}`}
            onClick={props.onStop}
          >
            <Icon.X boxSize="16px" />
          </RowButton>
        ) : null}
        {isPlaylist ? (
          <RowButton
            type="button"
            aria-expanded={areTracksShown}
            aria-label={`Titres de la playlist : ${item.title}`}
            title={areTracksShown ? "Masquer les titres" : "Voir les titres"}
            onClick={() => {
              if (!areTracksShown && item.tracks.length === 0) refreshTracks();
              setAreTracksShown(!areTracksShown);
            }}
          >
            <Icon.List boxSize="15px" />
          </RowButton>
        ) : null}
        {isMusic ? (
          <RowButton
            type="button"
            aria-pressed={isLinked}
            aria-label={`Lier à cette carte : ${item.title}`}
            title={isLinked ? "Délier de cette carte" : "Lier à cette carte"}
            onClick={() => save({ map: { id: mapId, isLinked: !isLinked } })}
          >
            <Icon.Link boxSize="15px" />
          </RowButton>
        ) : null}
        <RowButton
          type="button"
          aria-pressed={item.isFavorite}
          aria-label={`Favori : ${item.title}`}
          title={item.isFavorite ? "Retirer des favoris" : "Mettre en favori"}
          onClick={() => save({ isFavorite: !item.isFavorite })}
        >
          <Icon.Star
            boxSize="15px"
            fill={item.isFavorite ? "currentColor" : "none"}
          />
        </RowButton>
        <RowButton
          type="button"
          aria-expanded={isOpen}
          aria-label={`Réglages : ${item.title}`}
          title="Réglages"
          onClick={() => setIsOpen((value) => !value)}
        >
          <Icon.MoreHorizontal boxSize="15px" />
        </RowButton>
      </Row>
      {areTracksShown ? (
        item.tracks.length > 0 ? (
          <Tracks aria-label={`Titres de ${item.title}`}>
            {item.tracks.map((track, index) => (
              <li key={`${index} ${track.videoId}`}>
                <button
                  type="button"
                  aria-current={track.videoId === props.currentVideoId}
                  title={track.title}
                  onClick={() => props.onPlayTrack?.(track.videoId)}
                >
                  <span>{index + 1}</span>
                  <strong>{track.title}</strong>
                  {track.duration > 0 ? (
                    <span>{formatDuration(track.duration)}</span>
                  ) : null}
                </button>
              </li>
            ))}
          </Tracks>
        ) : (
          <TracksHint>
            {isRefreshing
              ? "Lecture des titres sur YouTube…"
              : "Titres inconnus pour l'instant."}
          </TracksHint>
        )
      ) : null}
      {isOpen ? (
        <RowTray>
          <Input
            aria-label="Nom"
            defaultValue={item.title}
            maxLength={200}
            onKeyDown={(ev) => {
              if (ev.key === "Enter") ev.currentTarget.blur();
            }}
            onBlur={(ev) => {
              const title = ev.target.value.trim();
              if (title === "") ev.target.value = item.title;
              else if (title !== item.title) save({ title });
            }}
          />
          {isMusic ? (
            <ToggleRow
              label="Proposer quand un combat commence"
              checked={item.isCombat}
              onChange={(isCombat) => save({ isCombat })}
            />
          ) : null}
          {item.kind === "file" ? (
            <Segments role="radiogroup" aria-label="Utiliser comme">
              {(
                [
                  ["music", "Musique"],
                  ["ambience", "Ambiance"],
                  ["effect", "Bruitage"],
                ] as const
              ).map(([usage, label]) => (
                <Segment
                  key={usage}
                  type="button"
                  role="radio"
                  aria-checked={item.usage === usage}
                  onClick={() => save({ usage })}
                >
                  {label}
                </Segment>
              ))}
            </Segments>
          ) : null}
          {isPlaylist ? (
            <TrayButton
              type="button"
              disabled={isRefreshing}
              onClick={refreshTracks}
            >
              <Icon.RotateCW boxSize="14px" />
              {isRefreshing ? "Lecture des titres…" : "Actualiser les titres"}
            </TrayButton>
          ) : null}
          <Remove
            type="button"
            onClick={() =>
              confirm({
                header: "Supprimer ce son",
                body: `« ${item.title} » sera retiré de Navis${
                  item.kind === "file" ? ", fichier compris" : ""
                }.`,
                confirmButtonText: "Supprimer",
                onConfirm: () => {
                  remove({ variables: { input: { id: item.id } } }).catch(
                    showError("Ce son n'a pas pu être supprimé.")
                  );
                },
              })
            }
          >
            <Icon.Trash boxSize="14px" />
            Supprimer
          </Remove>
        </RowTray>
      ) : null}
    </li>
  );
};

/** La vidéo vient se poser ici (voir \`YouTubeWindow\`). */
const VideoSlot = styled.div`
  width: 320px;
  max-width: 100%;
  height: 200px;
  border-radius: ${ds.radii.md};
  background: #000;
`;

const VideoDrawer = styled.div`
  margin-top: 8px;
`;

const VideoToggle = styled.button`
  ${controlBase}
  margin: 0 -10px;

  > small {
    font-size: 12px;
    font-weight: 400;
  }

  &[aria-expanded="true"] {
    margin-bottom: 6px;
  }
`;

const Alert = styled.p`
  flex-basis: 100%;
  margin: 0;
  color: ${ds.colors.danger};
  font-size: 12px;
  line-height: 1.5;
`;

const AddForm = styled.form`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;

  > input {
    flex: 1;
    width: 0;
    min-width: 140px;
  }
`;

const Choice = styled.div`
  display: flex;
  flex-basis: 100%;
  gap: 6px;

  > button {
    flex: 1;
    justify-content: center;
  }
`;

const AddButton = styled.button`
  ${controlBase}
  height: 35px;
  background: ${ds.colors.accent};
  color: ${ds.colors.onAccent};

  &:hover:not(:disabled) {
    background: ${ds.colors.accentHover};
    color: ${ds.colors.onAccent};
  }
`;

const TextLink = styled.a`
  ${controlBase}
  height: 35px;
  background: ${ds.colors.hover};
  text-decoration: none;
`;

const Filters = styled.div`
  display: flex;
  gap: 4px;
  margin: 10px 0 8px;
`;

const FilterButton = styled.button`
  ${controlBase}
  height: 28px;
  padding: 0 9px;

  &[aria-pressed="true"] {
    background: ${ds.colors.selected};
    color: ${ds.colors.textPrimary};
  }
`;

const ImportTrigger = styled.button`
  ${controlBase}
  height: 28px;
  margin-left: auto;
  padding: 0 8px;
  gap: 5px;
`;

const List = styled.ul`
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0 -6px;
  padding: 0;
  list-style: none;
`;

/** La durée d'un fichier, lue par ce navigateur ; null s'il ne sait pas. */
const readDuration = (file: File): Promise<number | null> =>
  new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const element = new Audio();
    const finish = (duration: number | null) => {
      window.clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(duration);
    };
    const timer = window.setTimeout(() => finish(null), 4000);
    element.onloadedmetadata = () =>
      finish(Number.isFinite(element.duration) ? element.duration : null);
    element.onerror = () => finish(null);
    element.preload = "metadata";
    element.src = url;
  });

const Row = styled.div<{ isOn: boolean }>`
  display: flex;
  align-items: center;
  border-radius: ${ds.radii.md};
  background: ${(p) => (p.isOn ? ds.colors.accentMuted : "transparent")};

  &:hover {
    background: ${(p) => (p.isOn ? ds.colors.accentMuted : ds.colors.hover)};
  }
`;

const RowMain = styled.button`
  position: relative;
  display: flex;
  flex: 1;
  align-items: center;
  gap: 10px;
  min-width: 0;
  min-height: 44px;
  padding: 4px 6px 4px 10px;
  border: none;
  border-radius: inherit;
  background: none;
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 13px;
  text-align: left;
  overflow: hidden;
  cursor: pointer;

  > svg,
  > span {
    /* au-dessus de la progression */
    position: relative;
  }

  &[aria-busy="true"] {
    opacity: 0.6;
  }

  > svg {
    flex-shrink: 0;
    color: ${ds.colors.textSecondary};
  }

  > span {
    min-width: 0;
  }

  strong,
  small {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  strong {
    font-weight: 500;
  }

  small {
    color: ${ds.colors.textSecondary};
    font-size: 12px;
  }
`;

const RowButton = styled.button`
  ${controlBase}
  flex-shrink: 0;
  justify-content: center;
  width: 30px;
  padding: 0;
  color: ${ds.colors.textMuted};

  &[aria-pressed="true"] {
    color: ${ds.colors.accent};
  }
`;

const RowTray = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 6px 10px 14px;
`;

const TracksHint = styled(Hint)`
  padding: 4px 10px 12px;
`;

const Tracks = styled.ol`
  max-height: 264px;
  margin: 2px 0 8px;
  padding: 0;
  overflow-y: auto;
  list-style: none;

  button {
    ${controlBase}
    width: 100%;
    padding: 0 10px;
    text-align: left;
  }

  span {
    flex-shrink: 0;
    min-width: 20px;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  strong {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    color: ${ds.colors.textPrimary};
    font-weight: 400;
    text-overflow: ellipsis;
  }

  [aria-current="true"],
  [aria-current="true"] strong {
    color: ${ds.colors.accent};
  }
`;

const TrayButton = styled.button`
  ${controlBase}
  align-self: flex-start;
`;

const Remove = styled.button`
  ${controlBase}
  align-self: flex-start;
  color: ${ds.colors.danger};

  &:hover {
    background: ${ds.colors.dangerMuted};
    color: ${ds.colors.danger};
  }
`;
