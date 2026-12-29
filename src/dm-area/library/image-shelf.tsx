import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import { controlBase } from "../../ui";
import * as Icon from "../../feather-icons";
import * as Button from "../../button";
import { Modal, ModalDialogSize } from "../../modal";
import { Input } from "../../input";
import { ProgressBar } from "../../progress-bar";
import { ImageLightBoxModal } from "../../image-lightbox-modal";
import { buildApiUrl } from "../../public-url";
import { uploadFile } from "../../upload-file";
import { useSelectFileDialog } from "../../hooks/use-select-file-dialog";
import { useAccessToken } from "../../hooks/use-access-token";
import { useGetIsMounted } from "../../hooks/use-get-is-mounted";
import { useShareImageAction } from "../../hooks/use-share-image-action";
import { useSplashShareImageAction } from "../../hooks/use-splash-share-image-action";
import { FetchContext } from "../fetch-context";
import { useErrorToast } from "../../hooks/use-error-toast";
import { isVideoPath } from "./is-video-path";
import {
  AddButton,
  IconButton,
  LibraryTools,
  Shelf,
  ShelfError,
  ShelfGrid,
  ShelfList,
  ShelfMessage,
} from "./library-ui";

/** Une image vient d'être importée depuis un autre endroit de l'écran. */
export const LIBRARY_IMAGES_CHANGED_EVENT = "navis:library-images-changed";

type LibraryImage = {
  id: string;
  path: string;
  title: string;
  folder: string | null;
};

type Page = { list: Array<LibraryImage>; folders: Array<string> };

/** Taille de page du serveur (voir `file-storage.js`). */
const PAGE_SIZE = 20;
const SEARCH_DELAY_MS = 200;

export const ImageShelf = (props: {
  isWide: boolean;
  isBusyRef: React.MutableRefObject<boolean>;
}): React.ReactElement => {
  const localFetch = React.useContext(FetchContext);
  const accessToken = useAccessToken();
  const getIsMounted = useGetIsMounted();

  const [search, setSearch] = React.useState("");
  const [folder, setFolder] = React.useState<string | null>(null);
  const [images, setImages] = React.useState<Array<LibraryImage> | null>(null);
  const [folders, setFolders] = React.useState<Array<string>>([]);
  const [hasMore, setHasMore] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = React.useState<number | null>(
    null
  );
  const showErrorToast = useErrorToast();
  const { isBusyRef } = props;
  const isUploading = uploadProgress !== null;
  React.useEffect(() => {
    isBusyRef.current = isUploading;
    return () => {
      isBusyRef.current = false;
    };
  }, [isBusyRef, isUploading]);
  const [editedImage, setEditedImage] = React.useState<LibraryImage | null>(
    null
  );

  /** Seule la dernière demande compte : on tape plus vite que le réseau. */
  const requestRef = React.useRef(0);
  const load = React.useCallback(
    async (offset: number) => {
      const request = ++requestRef.current;
      const query = new URLSearchParams({ offset: String(offset), search });
      if (folder !== null) query.set("folder", folder);
      try {
        const response = await localFetch(`/images?${query}`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const page: Page = (await response.json()).data;
        if (requestRef.current !== request || !getIsMounted()) return;
        setImages((current) =>
          offset === 0 ? page.list : [...(current ?? []), ...page.list]
        );
        setFolders(page.folders);
        setHasMore(page.list.length === PAGE_SIZE);
        setError(null);
        // le dossier affiché vient de perdre sa dernière image
        if (folder !== null && !page.folders.includes(folder)) setFolder(null);
      } catch (err) {
        console.error(err);
        if (requestRef.current !== request || !getIsMounted()) return;
        setError("Les images n'ont pas pu être chargées.");
      }
    },
    [localFetch, search, folder, getIsMounted]
  );
  const reload = React.useCallback(() => load(0), [load]);

  React.useEffect(() => {
    const timer = window.setTimeout(
      reload,
      search === "" ? 0 : SEARCH_DELAY_MS
    );
    return () => window.clearTimeout(timer);
  }, [reload, search]);
  React.useEffect(() => {
    window.addEventListener(LIBRARY_IMAGES_CHANGED_EVENT, reload);
    return () =>
      window.removeEventListener(LIBRARY_IMAGES_CHANGED_EVENT, reload);
  }, [reload]);

  const update = async (
    id: string,
    changes: { title: string; folder: string }
  ) => {
    const response = await localFetch(`/images/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(changes),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  };

  const [fileInput, chooseFile] = useSelectFileDialog(async (file) => {
    setError(null);
    setUploadProgress(0);
    const body = new FormData();
    body.append("file", file);
    const result = await uploadFile({
      url: buildApiUrl("/images"),
      method: "POST",
      body,
      headers: { Authorization: accessToken ? `Bearer ${accessToken}` : null },
      onProgress: (progress) => {
        if (getIsMounted()) setUploadProgress(progress.fraction);
      },
    }).done;
    // la fenêtre a pu être fermée entre-temps : l'envoi se termine quand même
    const fail = (message: string, err: unknown) => {
      if (getIsMounted()) setError(message);
      else showErrorToast(message)(err);
    };
    if (getIsMounted()) setUploadProgress(null);
    if (result.type === "abort") return;
    if (result.type !== "success") {
      fail("Ce fichier n'a pas pu être importé.", result);
      return;
    }
    try {
      // importée depuis un dossier, l'image y reste
      const { item } = JSON.parse(result.responseText).data;
      if (folder !== null) {
        await update(item.id, { title: item.title, folder });
      }
    } catch (err) {
      console.error(err);
      fail(`L'image est importée, mais hors du dossier « ${folder} ».`, err);
    }
    if (!getIsMounted()) return;
    // une recherche en cours cacherait l'image que l'on vient d'ajouter
    if (search === "") reload();
    else setSearch("");
  });

  const isFiltering = search.trim() !== "" || folder !== null;

  return (
    <Shelf>
      <LibraryTools
        search={search}
        setSearch={setSearch}
        placeholder="Chercher une image"
        addButton={
          <AddButton
            type="button"
            onClick={chooseFile}
            disabled={uploadProgress !== null}
          >
            <Icon.Plus boxSize="16px" />
            Importer
          </AddButton>
        }
        filters={[
          { id: null, label: "Toutes" },
          ...folders.map((name) => ({ id: name, label: name })),
        ]}
        filter={folder}
        setFilter={setFolder}
      />
      {error ? <ShelfError role="alert">{error}</ShelfError> : null}
      {uploadProgress !== null ? (
        <Progress>
          <ProgressBar value={uploadProgress} label="Envoi du fichier…" />
        </Progress>
      ) : null}
      <ShelfList>
        {images === null ? null : images.length === 0 ? (
          <ShelfMessage>
            {isFiltering
              ? "Aucune image ne correspond."
              : "Importez des images, GIF ou vidéos : portraits, lieux, indices… Vous les montrerez aux joueurs d'un clic."}
          </ShelfMessage>
        ) : (
          <ShelfGrid minWidth={props.isWide ? 180 : 136}>
            {images.map((image) => (
              <ImageCard
                key={image.id}
                image={image}
                edit={() => setEditedImage(image)}
              />
            ))}
          </ShelfGrid>
        )}
        {images !== null && hasMore ? (
          <MoreButton type="button" onClick={() => load(images.length)}>
            Afficher la suite
          </MoreButton>
        ) : null}
      </ShelfList>
      {editedImage ? (
        <EditImageModal
          image={editedImage}
          folders={folders}
          close={() => setEditedImage(null)}
          save={async (changes) => {
            await update(editedImage.id, changes);
            await reload();
          }}
          remove={async () => {
            const response = await localFetch(`/images/${editedImage.id}`, {
              method: "DELETE",
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            await reload();
          }}
        />
      ) : null}
      {fileInput}
    </Shelf>
  );
};

const ImageCard = (props: { image: LibraryImage; edit: () => void }) => {
  const { image } = props;
  const [isEnlarged, setIsEnlarged] = React.useState(false);
  const shareInChat = useShareImageAction();
  const showToPlayers = useSplashShareImageAction();
  const isVideo = isVideoPath(image.path);
  const url = buildApiUrl(`/images/${image.id}`);
  const close = () => setIsEnlarged(false);

  return (
    <Card>
      <Picture
        type="button"
        title={`Agrandir ${image.title}`}
        onClick={() => setIsEnlarged(true)}
      >
        {isVideo ? (
          <>
            <video src={url} muted preload="metadata" />
            <VideoBadge>
              <Icon.Play boxSize="12px" /> Vidéo
            </VideoBadge>
          </>
        ) : (
          <img src={url} alt="" loading="lazy" draggable={false} />
        )}
      </Picture>
      <CardTitle title={image.title}>{image.title}</CardTitle>
      <CardActions>
        {isVideo ? null : (
          <ShowButton
            type="button"
            title="Montrer aux joueurs, en plein écran"
            aria-label={`Montrer ${image.title} aux joueurs`}
            onClick={() => showToPlayers(image.id)}
          >
            Montrer
          </ShowButton>
        )}
        <SmallIconButton
          type="button"
          title="Partager dans le chat"
          aria-label={`Partager ${image.title} dans le chat`}
          onClick={() => shareInChat(image.id)}
        >
          <Icon.MessageCircle boxSize="14px" />
        </SmallIconButton>
        <SmallIconButton
          type="button"
          title="Renommer, ranger ou supprimer"
          aria-label={`Modifier ${image.title}`}
          onClick={props.edit}
        >
          <Icon.Edit boxSize="14px" />
        </SmallIconButton>
      </CardActions>
      {!isEnlarged ? null : isVideo ? (
        <Modal onClickOutside={close} onPressEscape={close}>
          <LightBoxVideo
            src={url}
            controls
            autoPlay
            onClick={(ev) => ev.stopPropagation()}
          />
        </Modal>
      ) : (
        <ImageLightBoxModal src={url} close={close} />
      )}
    </Card>
  );
};

const EditImageModal = (props: {
  image: LibraryImage;
  folders: ReadonlyArray<string>;
  close: () => void;
  save: (changes: { title: string; folder: string }) => Promise<void>;
  remove: () => Promise<void>;
}) => {
  const [title, setTitle] = React.useState(props.image.title);
  const [folder, setFolder] = React.useState(props.image.folder ?? "");
  const [isConfirmingDelete, setIsConfirmingDelete] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const foldersId = "library-image-folders";

  const run = async (action: () => Promise<void>) => {
    try {
      await action();
      props.close();
    } catch (err) {
      console.error(err);
      setError("La modification n'a pas été enregistrée.");
    }
  };

  return (
    <Modal onClickOutside={props.close} onPressEscape={props.close}>
      <Modal.Dialog
        size={ModalDialogSize.SMALL}
        onSubmit={(ev) => {
          ev.preventDefault();
          // un titre vide rendrait l'image introuvable
          run(() =>
            props.save({ title: title.trim() || props.image.title, folder })
          );
        }}
      >
        <Modal.Header>
          <Modal.Heading3>Modifier l'image</Modal.Heading3>
        </Modal.Header>
        <Modal.Body>
          <Field>
            Titre
            <Input
              autoFocus
              value={title}
              onChange={(ev) => setTitle(ev.target.value)}
            />
          </Field>
          <Field>
            Dossier
            <Input
              list={foldersId}
              maxLength={60}
              placeholder="Aucun"
              value={folder}
              onChange={(ev) => setFolder(ev.target.value)}
            />
          </Field>
          <datalist id={foldersId}>
            {props.folders.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <Hint>
            Choisissez un dossier existant ou tapez un nouveau nom : Lieux,
            Portraits, Indices…
          </Hint>
          {error ? <Hint role="alert">{error}</Hint> : null}
        </Modal.Body>
        <Modal.Footer>
          <Modal.Actions>
            <Modal.ActionGroup left>
              <Button.Tertiary
                type="button"
                danger
                onClick={() => {
                  if (isConfirmingDelete) run(props.remove);
                  else setIsConfirmingDelete(true);
                }}
              >
                <Icon.Trash boxSize="18px" />
                <span>
                  {isConfirmingDelete
                    ? "Supprimer définitivement"
                    : "Supprimer"}
                </span>
              </Button.Tertiary>
            </Modal.ActionGroup>
            <Modal.ActionGroup>
              <div>
                <Button.Tertiary type="button" onClick={props.close}>
                  <span>Annuler</span>
                </Button.Tertiary>
              </div>
              <div>
                <Button.Primary type="submit">
                  <span>Enregistrer</span>
                </Button.Primary>
              </div>
            </Modal.ActionGroup>
          </Modal.Actions>
        </Modal.Footer>
      </Modal.Dialog>
    </Modal>
  );
};

const Progress = styled.div`
  margin: 0 12px 8px;
`;

const Card = styled.div`
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
  border-radius: ${ds.radii.md};
  background: rgba(255, 255, 255, 0.04);
`;

const Picture = styled.button`
  position: relative;
  display: block;
  width: 100%;
  aspect-ratio: 4 / 3;
  padding: 0;
  border: none;
  background: #000;
  cursor: zoom-in;

  img,
  video {
    /* une image en hauteur ne doit pas étirer la vignette */
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
`;

const VideoBadge = styled.span`
  position: absolute;
  bottom: 4px;
  left: 4px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 6px;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.7);
  color: #fff;
  font-size: 11px;
`;

const LightBoxVideo = styled.video`
  max-width: 90vw;
  max-height: 90vh;
`;

const CardTitle = styled.div`
  overflow: hidden;
  padding: 7px 8px 2px;
  color: ${ds.colors.textPrimary};
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const CardActions = styled.div`
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 2px 4px 4px;
`;

const ShowButton = styled.button`
  ${controlBase}
  height: 28px;
  margin-right: auto;
  padding: 0 6px;
  color: ${ds.colors.accent};
  font-size: 12px;

  &:hover {
    background: ${ds.colors.accentMuted};
    color: ${ds.colors.accent};
  }
`;

const SmallIconButton = styled(IconButton)`
  width: 28px;
  height: 28px;

  &:first-of-type {
    margin-left: auto;
  }
`;

const MoreButton = styled.button`
  ${controlBase}
  justify-content: center;
  width: 100%;
  margin-top: 8px;
`;

const Field = styled.label`
  display: grid;
  gap: 6px;
  margin-bottom: 14px;
  color: ${ds.colors.textSecondary};
  font-size: 13px;
`;

const Hint = styled.p`
  margin: 0;
  color: ${ds.colors.textSecondary};
  font-size: 12px;
  line-height: 1.5;
`;
