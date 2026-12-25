import * as React from "react";
import styled from "@emotion/styled/macro";
import * as Icon from "../../feather-icons";
import { Toolbar } from "../../toolbar";
import { ds } from "../../design-system";
import { controlBase, floatingSurface } from "../../ui";
import { buildApiUrl, buildUrl } from "../../public-url";
import { useShareTextAction } from "../../hooks/use-share-text-action";
import { WikiText } from "../../wiki-text";
import { FACTION_META } from "../combat/combat-faction";
import {
  LIBRARY_CHARACTER_DRAG_TYPE,
  LibraryCharacterDragPayload,
} from "../library/library-character-drag-type";
import { getWikiImages, getWikiParts, WikiPart } from "./wiki-parts";
import { useWiki, useWikiRequest } from "./use-wiki";
import { useAddWikiCharacter, WikiCharacter } from "./use-add-wiki-character";

/** Ouvre le panneau sur l'espace Navis (bouton du panneau Notes). */
export const OPEN_WIKI_SPACE_EVENT = "navis:open-wiki-space";

type SearchResult = {
  id: string;
  title: string;
  parentTitle: string | null;
  excerpt: string | null;
  images: WikiImage[];
  imageCount: number;
};

type WikiImage = { src: string; title: string };

/** Images à parcourir en grand, ouvertes sur l'une d'elles. */
type Gallery = { images: WikiImage[]; index: number };

type WikiDocument = {
  id: string;
  title: string;
  parentTitle: string | null;
  url: string;
  markdown: string;
  sessionImages: WikiImage[];
};

const SEARCH_DELAY_MS = 300;

/** Les résumés s'appellent tous « Resumes » : c'est la séance qui les nomme. */
const getHeading = (page: { title: string; parentTitle: string | null }) =>
  page.title === "Resumes" && page.parentTitle
    ? { main: page.parentTitle, sub: "Résumés" }
    : { main: page.title, sub: page.parentTitle };

/** Recherche du MJ dans le wiki, et projection d'un passage aux joueurs. */
export const WikiButton = (props: {
  mapId: string;
  getDropPoint: () => [number, number];
  isOpen: boolean;
  setIsOpen: (isOpen: boolean) => void;
}): React.ReactElement => {
  // gardés ici pour retrouver sa page en rouvrant le panneau
  const [query, setQuery] = React.useState("");
  const [tab, setTab] = React.useState<Tab>("summaries");
  const [history, setHistory] = React.useState<string[]>([]);

  const setIsOpenRef = React.useRef(props.setIsOpen);
  setIsOpenRef.current = props.setIsOpen;
  React.useEffect(() => {
    const listener = () => {
      setQuery("");
      setTab("space");
      setHistory([]);
      setIsOpenRef.current(true);
    };
    window.addEventListener(OPEN_WIKI_SPACE_EVENT, listener);
    return () => window.removeEventListener(OPEN_WIKI_SPACE_EVENT, listener);
  }, []);

  return (
    <Toolbar.Item isOpen={props.isOpen}>
      <Toolbar.Button
        onClick={() => props.setIsOpen(!props.isOpen)}
        title="Chercher dans le wiki, projeter un passage, ajouter un personnage"
      >
        <Icon.Book boxSize="16px" />
        <Icon.Label>Wiki</Icon.Label>
      </Toolbar.Button>
      {props.isOpen ? (
        <WikiPanel
          mapId={props.mapId}
          getDropPoint={props.getDropPoint}
          close={() => props.setIsOpen(false)}
          query={query}
          setQuery={setQuery}
          tab={tab}
          setTab={setTab}
          history={history}
          setHistory={setHistory}
        />
      ) : null}
    </Toolbar.Item>
  );
};

type Tab = "summaries" | "characters" | "space";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "summaries", label: "Séances" },
  { id: "characters", label: "Personnages" },
  { id: "space", label: "Espace Navis" },
];

type Board = ReturnType<typeof useAddWikiCharacter> & {
  characters: WikiCharacter[];
  /** Pourquoi la liste est vide, si ce n'est pas qu'il n'y a aucune fiche. */
  notice: string | null;
};

const WikiPanel = (props: {
  mapId: string;
  getDropPoint: () => [number, number];
  close: () => void;
  query: string;
  setQuery: (query: string) => void;
  tab: Tab;
  setTab: (tab: Tab) => void;
  history: string[];
  setHistory: React.Dispatch<React.SetStateAction<string[]>>;
}) => {
  const { history, setHistory } = props;
  const [gallery, setGallery] = React.useState<Gallery | null>(null);
  const characters = useWiki<WikiCharacter[]>("/characters");
  const board: Board = {
    ...useAddWikiCharacter({
      mapId: props.mapId,
      getDropPoint: props.getDropPoint,
    }),
    characters: characters.status === "done" ? characters.data : [],
    notice:
      characters.status === "loading"
        ? "Chargement…"
        : characters.status === "error"
        ? characters.message
        : null,
  };

  return (
    <>
      <Panel
        // le cadrage du portrait s'ouvre au même endroit : on lui laisse la place
        style={board.cropperNode ? { display: "none" } : undefined}
        onKeyDown={(ev) => {
          // la saisie ne doit déclencher aucun raccourci de la carte
          ev.stopPropagation();
          if (ev.key !== "Escape") return;
          if (gallery) setGallery(null);
          else props.close();
        }}
      >
        {history.length === 0 ? (
          <Search
            mapId={props.mapId}
            query={props.query}
            setQuery={props.setQuery}
            tab={props.tab}
            setTab={props.setTab}
            board={board}
            onOpen={(id) => setHistory([id])}
            onOpenImages={setGallery}
            close={props.close}
          />
        ) : (
          <Page
            key={history[history.length - 1]}
            id={history[history.length - 1]}
            board={board}
            onOpen={(id) => setHistory((ids) => [...ids, id])}
            onOpenImages={setGallery}
            onBack={() => setHistory((ids) => ids.slice(0, -1))}
            close={props.close}
          />
        )}
        {gallery ? (
          <GalleryView gallery={gallery} setGallery={setGallery} />
        ) : null}
      </Panel>
      {board.cropperNode}
    </>
  );
};

const AddButton = (props: { board: Board; character: WikiCharacter }) => (
  <ProjectButton
    onClick={(ev) => {
      ev.stopPropagation();
      props.board.add(props.character).catch(console.error);
    }}
    disabled={props.board.pendingId !== null}
    title={`Poser ${props.character.name} sur la carte, caché aux joueurs`}
    aria-label={`Ajouter ${props.character.name}`}
  >
    <Icon.Plus boxSize="14px" />
    {props.board.pendingId === props.character.id ? "Ajout…" : "Ajouter"}
  </ProjectButton>
);

const Characters = (props: { board: Board; onOpen: (id: string) => void }) => {
  const { board } = props;
  if (board.notice !== null) return <Hint role="status">{board.notice}</Hint>;
  const groups = Array.from(new Set(board.characters.map((c) => c.group)));
  if (groups.length === 0) {
    return (
      <Hint>
        Aucune fiche trouvée dans la collection « Personnages » du wiki.
      </Hint>
    );
  }
  return (
    <>
      <Hint>Cliquez sur « Ajouter », ou glissez un nom sur la carte.</Hint>
      {groups.map((group) => (
        <React.Fragment key={group}>
          <ListTitle>{group}</ListTitle>
          {board.characters
            .filter((character) => character.group === group)
            .map((character) => {
              const portrait = board.getPortrait(character);
              const { color } = FACTION_META[character.faction];
              return (
                <CharacterRow
                  key={character.id}
                  draggable
                  onDragStart={(ev) => {
                    const payload: LibraryCharacterDragPayload = {
                      label: character.name,
                      faction: character.faction,
                      color,
                      imageUrl: portrait?.url ?? null,
                    };
                    ev.dataTransfer.setData(
                      LIBRARY_CHARACTER_DRAG_TYPE,
                      JSON.stringify(payload)
                    );
                    ev.dataTransfer.effectAllowed = "copy";
                  }}
                >
                  <Avatar style={{ background: color }}>
                    {portrait ? (
                      <img src={buildUrl(portrait.url)} alt="" />
                    ) : (
                      character.name.charAt(0)
                    )}
                  </Avatar>
                  <CharacterName onClick={() => props.onOpen(character.id)}>
                    {character.name}
                    {character.isAlive ? null : <Muted> · mort</Muted>}
                  </CharacterName>
                  <AddButton board={board} character={character} />
                </CharacterRow>
              );
            })}
        </React.Fragment>
      ))}
    </>
  );
};

type SpaceStatus = {
  isAutomatic: boolean;
  isCreated: boolean;
  isRunning: boolean;
  done: number;
  total: number;
  pending: number;
  lastSyncAt: string | null;
  error: string | null;
  skippedImages: number;
  mapPageId: string | null;
};

const Space = (props: { mapId: string; onOpen: (id: string) => void }) => {
  const request = useWikiRequest();
  const [revision, setRevision] = React.useState(0);
  const [startError, setStartError] = React.useState<string | null>(null);
  const state = useWiki<SpaceStatus>(
    `/space?map=${encodeURIComponent(props.mapId)}`,
    { revision }
  );
  const status = state.status === "done" ? state.data : null;

  React.useEffect(() => {
    if (!status?.isRunning) return;
    const timer = setTimeout(() => setRevision((value) => value + 1), 1000);
    return () => clearTimeout(timer);
  }, [status]);

  if (state.status === "loading") return <Hint>Chargement…</Hint>;
  if (state.status === "error")
    return <Hint role="alert">{state.message}</Hint>;

  const { data } = state;
  const error = startError ?? data.error;
  const start = async () => {
    setStartError(null);
    try {
      await request("/space", { method: "POST" });
    } catch (err) {
      setStartError((err as Error).message);
    }
    setRevision((value) => value + 1);
  };

  return (
    <>
      {data.mapPageId ? (
        <Result onClick={() => props.onOpen(data.mapPageId!)}>
          <ResultTitle>Page de cette carte</ResultTitle>
          <Excerpt>Son image, ses notes et ses tokens, dans Outline.</Excerpt>
        </Result>
      ) : null}
      <Hint>
        {data.isCreated
          ? data.pending === 0
            ? "L'espace Navis d'Outline est à jour."
            : `${data.pending} élément${
                data.pending > 1 ? "s" : ""
              } de Navis à recopier.`
          : "Crée une collection « Navis » dans Outline, copie lisible de vos données : une page par carte (image, notes, tokens), une par personnage de la bibliothèque, et les galeries de tokens et d'images. Vous seul la verrez, tant que vous ne la partagez pas."}
        {data.lastSyncAt
          ? ` Dernière copie le ${new Date(data.lastSyncAt).toLocaleString(
              "fr-FR",
              { dateStyle: "long", timeStyle: "short" }
            )}.`
          : null}
      </Hint>
      {data.isRunning ? (
        <Hint role="status">
          Mise à jour… {data.done} sur {data.total}
        </Hint>
      ) : data.isCreated && data.pending === 0 ? null : (
        <SpaceButton onClick={start}>
          {data.isCreated ? "Mettre à jour maintenant" : "Créer l'espace Navis"}
        </SpaceButton>
      )}
      {error && !data.isRunning ? <Hint role="alert">{error}</Hint> : null}
      {data.skippedImages > 0 && !data.isRunning ? (
        <Hint>
          {data.skippedImages} image(s) laissée(s) de côté : vidéo, fichier
          absent ou de plus de 20 Mo.
        </Hint>
      ) : null}
      {data.isCreated ? (
        <Hint>
          {data.isAutomatic
            ? "Navis recopie seul les changements, toutes les cinq minutes."
            : "La copie automatique n'est pas activée sur ce serveur."}{" "}
          Vos textes vont dans la sous-page « Mes notes » de chaque carte :
          Navis n'y touche jamais, mais réécrit le reste.
        </Hint>
      ) : null}
    </>
  );
};

const Close = ({ onClick }: { onClick: () => void }) => (
  <IconButton onClick={onClick} aria-label="Fermer le wiki">
    <Icon.X boxSize="14px" />
  </IconButton>
);

const OutlineLink = (props: { href: string; title: string }) => (
  <OutlineAnchor
    href={props.href}
    title={props.title}
    aria-label={props.title}
    target="_blank"
    rel="noopener noreferrer"
  >
    <Icon.ExternalLink boxSize="14px" />
  </OutlineAnchor>
);

/** Rangée de vignettes à agrandir. */
const ImageStrip = (props: {
  images: WikiImage[];
  name: string;
  onOpen: (index: number) => void;
  hiddenCount: number;
  onOpenHidden: () => void;
}) => (
  <Thumbnails>
    {props.images.map((image, index) => (
      <Thumbnail
        key={image.src}
        title={image.title || "Agrandir ou projeter"}
        aria-label={`Agrandir l'image ${index + 1} de ${props.name}`}
        onClick={() => props.onOpen(index)}
      >
        <img src={buildApiUrl(image.src)} alt="" loading="lazy" />
      </Thumbnail>
    ))}
    {props.hiddenCount > 0 ? (
      <MoreImages onClick={props.onOpenHidden}>+{props.hiddenCount}</MoreImages>
    ) : null}
  </Thumbnails>
);

const PAGE_IMAGES = 12;

const Search = (props: {
  mapId: string;
  query: string;
  setQuery: (query: string) => void;
  tab: Tab;
  setTab: (tab: Tab) => void;
  board: Board;
  onOpen: (id: string) => void;
  onOpenImages: (gallery: Gallery) => void;
  close: () => void;
}) => {
  const query = props.query.trim();
  const state = useWiki<{
    isConfigured: boolean;
    address: string | null;
    results: SearchResult[];
  }>(`/search?query=${encodeURIComponent(query)}`, {
    delay: query === "" ? 0 : SEARCH_DELAY_MS,
  });
  const isConfigured = state.status !== "done" || state.data.isConfigured;

  return (
    <>
      <Header>
        <Icon.Search boxSize="16px" />
        <Input
          autoFocus
          value={props.query}
          onChange={(ev) => props.setQuery(ev.target.value)}
          placeholder="Chercher un PNJ, un lieu, une séance…"
          aria-label="Chercher dans le wiki"
          spellCheck={false}
        />
        {state.status === "done" && state.data.address ? (
          <OutlineLink href={state.data.address} title="Ouvrir Outline" />
        ) : null}
        <Close onClick={props.close} />
      </Header>
      {query === "" && isConfigured ? (
        <Tabs role="tablist">
          {TABS.map((tab) => (
            <TabButton
              key={tab.id}
              role="tab"
              aria-selected={tab.id === props.tab}
              onClick={() => props.setTab(tab.id)}
            >
              {tab.label}
            </TabButton>
          ))}
        </Tabs>
      ) : null}
      <Body>
        {query === "" && isConfigured && props.tab === "characters" ? (
          <Characters board={props.board} onOpen={props.onOpen} />
        ) : query === "" && isConfigured && props.tab === "space" ? (
          <Space mapId={props.mapId} onOpen={props.onOpen} />
        ) : state.status === "loading" ? (
          <Hint>Recherche…</Hint>
        ) : state.status === "error" ? (
          <Hint role="alert">{state.message}</Hint>
        ) : !state.data.isConfigured ? (
          <Hint>
            Le wiki n'est pas relié à Navis. Ajoutez OUTLINE_URL et
            OUTLINE_CLE_API à la configuration du serveur.
          </Hint>
        ) : state.data.results.length === 0 ? (
          <Hint>
            {query === ""
              ? "Aucun résumé de séance pour l'instant."
              : `Rien dans le wiki pour « ${query} ».`}
          </Hint>
        ) : (
          <>
            {state.data.results.map((result) => {
              const { main, sub } = getHeading(result);
              return (
                <div key={result.id}>
                  <Result onClick={() => props.onOpen(result.id)}>
                    <ResultTitle>
                      {main}
                      {sub ? <Muted> · {sub}</Muted> : null}
                    </ResultTitle>
                    {result.excerpt ? (
                      <Excerpt>{result.excerpt}</Excerpt>
                    ) : null}
                  </Result>
                  {result.images.length > 0 ? (
                    <ImageStrip
                      images={result.images}
                      name={main}
                      onOpen={(index) =>
                        props.onOpenImages({ images: result.images, index })
                      }
                      hiddenCount={result.imageCount - result.images.length}
                      onOpenHidden={() => props.onOpen(result.id)}
                    />
                  ) : null}
                </div>
              );
            })}
          </>
        )}
      </Body>
    </>
  );
};

const Page = (props: {
  id: string;
  board: Board;
  onOpen: (id: string) => void;
  onOpenImages: (gallery: Gallery) => void;
  onBack: () => void;
  close: () => void;
}) => {
  const state = useWiki<WikiDocument>(
    `/documents/${encodeURIComponent(props.id)}`
  );
  const { onOpenImages: openImages } = props;
  const shareText = useShareTextAction();
  const page = state.status === "done" ? state.data : null;
  const parts = React.useMemo(
    () => (page ? getWikiParts(page.markdown) : []),
    [page]
  );
  const heading = page ? getHeading(page) : null;
  const character = props.board.characters.find(({ id }) => id === page?.id);

  const openImage = React.useCallback(
    (src: string) => {
      const images = getWikiImages(page?.markdown ?? "");
      const index = images.findIndex((image) => image.src === src);
      openImages(
        index === -1
          ? { images: [{ src, title: "" }], index: 0 }
          : { images, index }
      );
    },
    [page, openImages]
  );

  const project = (part: WikiPart) =>
    shareText({
      title: part.title ?? heading?.main ?? "",
      content: part.projected,
    });

  return (
    <>
      <Header>
        <IconButton onClick={props.onBack} aria-label="Retour">
          <Icon.ChevronLeft boxSize="16px" />
        </IconButton>
        <HeaderTitle>
          {heading?.main ?? "Chargement…"}
          {heading?.sub ? <Muted> · {heading.sub}</Muted> : null}
        </HeaderTitle>
        {character ? (
          <AddButton board={props.board} character={character} />
        ) : null}
        {page ? (
          <OutlineLink href={page.url} title="Ouvrir cette page dans Outline" />
        ) : null}
        <Close onClick={props.close} />
      </Header>
      <Body>
        {page && page.sessionImages.length > 0 ? (
          <>
            <ListTitle>Images de la séance</ListTitle>
            <ImageStrip
              images={page.sessionImages.slice(0, PAGE_IMAGES)}
              name="la séance"
              onOpen={(index) =>
                openImages({ images: page.sessionImages, index })
              }
              hiddenCount={page.sessionImages.length - PAGE_IMAGES}
              onOpenHidden={() =>
                openImages({ images: page.sessionImages, index: PAGE_IMAGES })
              }
            />
          </>
        ) : null}
        {state.status === "loading" ? (
          <Hint>Chargement…</Hint>
        ) : state.status === "error" ? (
          <Hint role="alert">{state.message}</Hint>
        ) : parts.length === 0 ? (
          <Hint>Cette page est vide.</Hint>
        ) : (
          parts.map((part, index) => (
            <Part key={index}>
              <PartHeader>
                <PartTitle isSection={part.isSection}>{part.title}</PartTitle>
                {part.projected !== "" ? (
                  <ProjectButton
                    onClick={() => project(part)}
                    title="Montrer seulement ce passage aux joueurs"
                  >
                    <Icon.Send boxSize="14px" />
                    Projeter
                  </ProjectButton>
                ) : null}
              </PartHeader>
              {part.markdown !== "" ? (
                <WikiText
                  markdown={part.markdown}
                  onOpenPage={props.onOpen}
                  onOpenImage={openImage}
                />
              ) : null}
            </Part>
          ))
        )}
      </Body>
    </>
  );
};

const Panel = styled.div`
  ${floatingSurface}
  background: ${ds.colors.surface};
  position: absolute;
  bottom: calc(100% + 12px);
  right: -6px;
  width: 460px;
  max-width: calc(100vw - 24px);
  height: min(620px, calc(100vh - 160px));
  display: flex;
  flex-direction: column;
  z-index: 100;
  text-align: left;
`;

const Header = styled.div`
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 8px 8px 12px;
  border-bottom: 1px solid ${ds.colors.border};

  > svg {
    flex-shrink: 0;
    color: ${ds.colors.textMuted};
  }
`;

const HeaderTitle = styled.div`
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  font-weight: 600;
`;

const Muted = styled.span`
  font-weight: 400;
  color: ${ds.colors.textMuted};
`;

const Input = styled.input`
  flex: 1;
  min-width: 0;
  height: 28px;
  border: none;
  outline: none !important;
  background: transparent;
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 14px;

  &::placeholder {
    color: ${ds.colors.textMuted};
  }
`;

const IconButton = styled.button`
  ${controlBase}
  flex-shrink: 0;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
`;

const OutlineAnchor = styled.a`
  ${controlBase}
  flex-shrink: 0;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
`;

const Body = styled.div`
  flex: 1;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 6px;
  user-select: text;
`;

const GalleryView = (props: {
  gallery: Gallery;
  setGallery: (gallery: Gallery | null) => void;
}) => {
  const { images, index } = props.gallery;
  const image = images[index];
  const shareText = useShareTextAction();
  const move = (step: number) =>
    props.setGallery({
      images,
      index: (index + step + images.length) % images.length,
    });

  return (
    <GalleryContainer
      onKeyDown={(ev) => {
        if (ev.key === "ArrowLeft") move(-1);
        if (ev.key === "ArrowRight") move(1);
      }}
    >
      <Header>
        <IconButton
          autoFocus
          onClick={() => props.setGallery(null)}
          aria-label="Fermer l'image"
        >
          <Icon.ChevronLeft boxSize="16px" />
        </IconButton>
        <HeaderTitle>
          {image.title || "Image"}
          {images.length > 1 ? (
            <Muted>
              {" "}
              · {index + 1} sur {images.length}
            </Muted>
          ) : null}
        </HeaderTitle>
        <ProjectButton
          onClick={() => shareText({ title: "", content: `![](${image.src})` })}
          title="Montrer cette image aux joueurs, sans son nom"
        >
          <Icon.Send boxSize="14px" />
          Projeter
        </ProjectButton>
        {images.length > 1 ? (
          <>
            <IconButton onClick={() => move(-1)} aria-label="Image précédente">
              <Icon.ChevronLeft boxSize="16px" />
            </IconButton>
            <IconButton onClick={() => move(1)} aria-label="Image suivante">
              <Icon.ChevronRight boxSize="16px" />
            </IconButton>
          </>
        ) : null}
      </Header>
      <GalleryImage
        key={image.src}
        src={buildApiUrl(image.src)}
        alt={image.title}
      />
    </GalleryContainer>
  );
};

const GalleryContainer = styled.div`
  position: absolute;
  inset: 0;
  z-index: 1;
  display: flex;
  flex-direction: column;
  border-radius: inherit;
  background: ${ds.colors.surface};
`;

const GalleryImage = styled.img`
  flex: 1;
  min-height: 0;
  width: 100%;
  padding: 10px;
  object-fit: contain;
`;

const Thumbnails = styled.div`
  display: flex;
  gap: 6px;
  padding: 0 10px 10px;
  overflow-x: auto;
`;

const Thumbnail = styled.button`
  flex-shrink: 0;
  width: 72px;
  height: 52px;
  padding: 0;
  border: 1px solid ${ds.colors.border};
  border-radius: ${ds.radii.sm};
  background: ${ds.colors.hover};
  overflow: hidden;
  cursor: zoom-in;

  &:hover,
  &:focus-visible {
    border-color: ${ds.colors.accent};
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
`;

const MoreImages = styled.button`
  ${controlBase}
  flex-shrink: 0;
  height: 52px;
`;

const Tabs = styled.div`
  flex-shrink: 0;
  display: flex;
  gap: 2px;
  padding: 6px 6px 0;
`;

const TabButton = styled.button`
  ${controlBase}
  height: 28px;

  &[aria-selected="true"] {
    background: ${ds.colors.selected};
    color: ${ds.colors.textPrimary};
  }
`;

const CharacterRow = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 3px 6px 3px 10px;
  border-radius: ${ds.radii.md};
  cursor: grab;

  &:hover {
    background: ${ds.colors.hover};
  }
`;

const Avatar = styled.div`
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  overflow: hidden;
  color: #fff;
  font-size: 13px;
  font-weight: 600;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
`;

const CharacterName = styled.button`
  flex: 1;
  min-width: 0;
  padding: 6px 0;
  border: none;
  background: none;
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 13px;
  font-weight: 500;
  text-align: left;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
    text-underline-offset: 2px;
  }
`;

const SpaceButton = styled.button`
  ${controlBase}
  margin: 4px 10px;
  background: ${ds.colors.accent};
  color: ${ds.colors.onAccent};
  font-weight: 600;

  &:hover {
    background: ${ds.colors.accentHover};
    color: ${ds.colors.onAccent};
  }
`;

const Hint = styled.div`
  padding: 10px;
  font-size: 13px;
  line-height: 1.5;
  color: ${ds.colors.textMuted};
`;

const ListTitle = styled.div`
  padding: 6px 10px 4px;
  font-size: 12px;
  color: ${ds.colors.textMuted};
`;

const Result = styled.button`
  display: block;
  width: 100%;
  padding: 8px 10px;
  border: none;
  border-radius: ${ds.radii.md};
  background: transparent;
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 13px;
  text-align: left;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    background: ${ds.colors.hover};
  }
`;

const ResultTitle = styled.div`
  font-weight: 600;
`;

const Excerpt = styled.div`
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  margin-top: 2px;
  font-size: 12px;
  line-height: 1.45;
  color: ${ds.colors.textSecondary};
`;

const Part = styled.section`
  padding: 6px 10px 10px;
  font-size: 13px;
  color: ${ds.colors.textSecondary};
`;

const PartHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 4px;
`;

const PartTitle = styled.div<{ isSection: boolean }>`
  min-width: 0;
  color: ${ds.colors.textPrimary};
  font-size: ${(p) => (p.isSection ? "15px" : "13px")};
  font-weight: 600;
`;

const ProjectButton = styled.button`
  ${controlBase}
  flex-shrink: 0;
  height: 28px;
  gap: 6px;
  color: ${ds.colors.accent};

  &:hover {
    color: ${ds.colors.accentHover};
  }
`;
