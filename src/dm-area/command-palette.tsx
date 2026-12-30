import * as React from "react";
import { createPortal } from "react-dom";
import styled from "@emotion/styled/macro";
import graphql from "babel-plugin-relay/macro";
import { useFragment, useQuery } from "relay-hooks";
import { getTableKey } from "../table";
import * as Icon from "../feather-icons";
import { ds } from "../design-system";
import { floatingSurface, Kbd } from "../ui";
import { ErrorBoundary } from "../error-boundary";
import { getFactionMeta } from "./combat/combat-faction";
import { useSelectToken } from "../shared-token-state";
import { useErrorToast } from "../hooks/use-error-toast";
import { useIntegrations } from "../hooks/use-integrations";
import { useSplashShareImageAction } from "../hooks/use-splash-share-image-action";
import { FetchContext } from "./fetch-context";
import { getLibraryTokenType } from "./library/library-character-drag-type";
import { usePlaceToken } from "./library/use-place-token";
import { PanelError } from "./panel-boundary";
import { isVideoPath } from "./library/is-video-path";
import { isWikiSearch, useWiki } from "./wiki/use-wiki";
import { getWikiHeading } from "./wiki/wiki-parts";
import type { WikiSearch } from "./wiki/wiki-panel";
import { commandPalette_CharactersQuery } from "./__generated__/commandPalette_CharactersQuery.graphql";
import { commandPalette_MapFragment$key } from "./__generated__/commandPalette_MapFragment.graphql";
import { commandPalette_MapsQuery } from "./__generated__/commandPalette_MapsQuery.graphql";

/** Événement global pour ouvrir la palette depuis n'importe où dans l'app. */
export const OPEN_COMMAND_PALETTE_EVENT = "navis:open-command-palette";

export const openCommandPalette = (): void => {
  window.dispatchEvent(new CustomEvent(OPEN_COMMAND_PALETTE_EVENT));
};

export type PaletteCommand = {
  id: string;
  title: string;
  /** Section sous laquelle la commande est rangée. */
  group: string;
  icon: React.ReactElement;
  /** Mots supplémentaires reconnus par la recherche. */
  keywords?: string;
  /** À droite : ce que fait le choix, quand le titre ne le dit pas. */
  detail?: string;
  shortcut?: ReadonlyArray<string>;
  danger?: boolean;
  /** Trop nombreuses pour la liste de départ : il faut les chercher. */
  isSearchOnly?: boolean;
  run: () => void;
};

const MapsQuery = graphql`
  query commandPalette_MapsQuery($needle: String) {
    maps(first: 6, titleNeedle: $needle) {
      edges {
        node {
          id
          title
        }
      }
    }
  }
`;

const CharactersQuery = graphql`
  query commandPalette_CharactersQuery {
    libraryCharacters {
      id
      name
      faction
      color
      tokenImage {
        id
        url
      }
    }
  }
`;

const PaletteMapFragment = graphql`
  fragment commandPalette_MapFragment on Map {
    id
    tokens {
      id
      label
      x
      y
      color
      imageUrl
      tokenImage {
        id
        url
      }
    }
  }
`;

type LibraryImage = { id: string; title: string; path: string };

/** Images de la bibliothèque dont le nom correspond. */
const useImageSearch = (query: string | null): ReadonlyArray<LibraryImage> => {
  const localFetch = React.useContext(FetchContext);
  const [images, setImages] = React.useState<ReadonlyArray<LibraryImage>>([]);
  React.useEffect(() => {
    setImages([]);
    if (query === null) return;
    let isCurrent = true;
    const params = new URLSearchParams({ offset: "0", search: query });
    localFetch(`/images?${params}`)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((body) => {
        if (!isCurrent) return;
        // les joueurs ne verraient qu'une image cassée
        setImages(
          (body.data.list as Array<LibraryImage>).filter(
            (image) => !isVideoPath(image.path)
          )
        );
      })
      .catch(console.error);
    return () => {
      isCurrent = false;
    };
  }, [localFetch, query]);
  return images;
};

/** Au-delà, mieux vaut préciser sa recherche que faire défiler. */
const MAX_PER_GROUP = 6;

/** Minuscules sans accents, pour que « meteo » trouve « Météo ». */
const normalize = (value: string): string =>
  value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const matches = (haystack: string, needle: string): boolean => {
  const normalizedHaystack = normalize(haystack);
  return normalize(needle)
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => normalizedHaystack.includes(word));
};

const useDebouncedValue = <T,>(value: T, delay: number): T => {
  const [debounced, setDebounced] = React.useState(value);
  React.useEffect(() => {
    const timeout = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timeout);
  }, [value, delay]);
  return debounced;
};

/** Ce que le MJ a fait en dernier par la recherche, pour le refaire vite. */
const MAX_RECENT = 4;
const RECENT_PREFIX = "recent:";
const RECENT_KEY = "dmRecentCommands";
const readRecentIds = (): ReadonlyArray<string> => {
  try {
    const ids = JSON.parse(
      window.localStorage.getItem(getTableKey(RECENT_KEY)) ?? "[]"
    );
    return Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : [];
  } catch (err) {
    return [];
  }
};

type Props = {
  commands: ReadonlyArray<PaletteCommand>;
  map: commandPalette_MapFragment$key;
  getDropPoint: () => [number, number];
  onLoadMap: (mapId: string) => void;
  onOpenWikiPage: (pageId: string) => void;
  /** Un token de la carte a été choisi, ou vient d'y être posé. */
  onShowMap: (point?: [number, number]) => void;
  close: () => void;
};

/**
 * La recherche de Navis : ce que le MJ a sur sa carte, dans sa bibliothèque,
 * dans le wiki, ses cartes, ses images, ses sons et tout ce qu'il peut faire.
 */
export const CommandPalette = (props: Props): React.ReactElement => (
  <ErrorBoundary
    fallback={(retry) =>
      createPortal(
        <Backdrop onMouseDown={props.close}>
          <Window
            role="dialog"
            aria-label="Chercher dans Navis"
            onMouseDown={(ev) => ev.stopPropagation()}
          >
            <PanelError retry={retry} close={props.close} />
          </Window>
        </Backdrop>,
        document.getElementById("modal")!
      )
    }
  >
    <Palette {...props} />
  </ErrorBoundary>
);

const Palette = (props: Props): React.ReactElement => {
  const map = useFragment(PaletteMapFragment, props.map);
  const selectToken = useSelectToken();
  const showImage = useSplashShareImageAction();
  const showError = useErrorToast();
  const placeToken = usePlaceToken({
    mapId: map.id,
    getDropPoint: props.getDropPoint,
  });
  const library = useQuery<commandPalette_CharactersQuery>(
    CharactersQuery,
    {},
    { fetchPolicy: "store-and-network" }
  );
  const [query, setQuery] = React.useState("");
  // par identifiant : des résultats arrivent encore au-dessus, et Entrée doit
  // lancer la ligne choisie, pas celle qui a pris sa place
  const [selection, setSelection] = React.useState<{
    query: string;
    id: string | null;
  }>({ query: "", id: null });
  const [recentIds] = React.useState(readRecentIds);
  const listRef = React.useRef<HTMLDivElement | null>(null);

  const trimmedQuery = query.trim();
  const remoteQuery = useDebouncedValue(trimmedQuery, 180);
  const hasRemoteQuery = remoteQuery.length >= 2;

  const mapsResponse = useQuery<commandPalette_MapsQuery>(
    MapsQuery,
    { needle: remoteQuery },
    { skip: !hasRemoteQuery }
  );
  const { hasWiki } = useIntegrations();
  const wiki = useWiki<WikiSearch>(
    hasRemoteQuery && hasWiki
      ? `/search?query=${encodeURIComponent(remoteQuery)}`
      : null,
    { isValid: isWikiSearch }
  );
  const images = useImageSearch(hasRemoteQuery ? remoteQuery : null);
  // les résultats distants ne valent que pour la recherche en cours
  const isRemoteCurrent = hasRemoteQuery && trimmedQuery.length >= 2;

  const getEntries = (): Array<PaletteCommand> => {
    if (trimmedQuery === "") {
      const recent = recentIds
        .map((id) => props.commands.find((command) => command.id === id))
        .filter((command): command is PaletteCommand => command !== undefined)
        .map((command) => ({
          ...command,
          id: `${RECENT_PREFIX}${command.id}`,
          group: "Récents",
        }));
      return [
        ...recent,
        ...props.commands.filter((command) => !command.isSearchOnly),
      ];
    }
    const isNamed = (command: PaletteCommand) =>
      matches(command.title, trimmedQuery);
    const found = props.commands.filter((command) =>
      matches(
        `${command.title} ${command.group} ${command.keywords ?? ""}`,
        trimmedQuery
      )
    );
    const actions = found
      .filter((command) => !command.isSearchOnly)
      .map((command) => ({ ...command, group: "Actions" }));
    const sounds = found.filter((command) => command.isSearchOnly);
    const tokens = map.tokens
      .filter((token) => token.label && matches(token.label, trimmedQuery))
      .slice(0, MAX_PER_GROUP)
      .map(
        (token): PaletteCommand => ({
          id: `token:${token.id}`,
          title: token.label,
          group: "Sur la carte",
          icon: (
            <Portrait
              color={token.color}
              url={token.tokenImage?.url ?? token.imageUrl ?? null}
            />
          ),
          detail: "Choisir ce token",
          run: () => {
            props.onShowMap([token.x, token.y]);
            selectToken(token.id);
          },
        })
      );
    const characters = (library.data?.libraryCharacters ?? [])
      .filter((character) => matches(character.name, trimmedQuery))
      .slice(0, MAX_PER_GROUP)
      .map(
        (character): PaletteCommand => ({
          id: `character:${character.id}`,
          title: character.name,
          group: "Personnages",
          icon: (
            <Portrait
              color={character.color}
              url={character.tokenImage?.url ?? null}
              fallback={getFactionMeta(character.faction).emoji}
            />
          ),
          detail: "Poser sur la carte",
          run: () => {
            props.onShowMap();
            placeToken({
              label: character.name,
              color: character.color,
              imageUrl: character.tokenImage?.url ?? null,
              tokenType: getLibraryTokenType(character.faction),
            }).catch(showError("Le token n'a pas pu être posé sur la carte."));
          },
        })
      );
    const pages =
      isRemoteCurrent && wiki.status === "done"
        ? wiki.data.results.slice(0, MAX_PER_GROUP).map((page) => {
            const { main, sub } = getWikiHeading(page);
            return {
              id: `wiki:${page.id}`,
              title: sub ? `${main}, ${sub}` : main,
              group: "Wiki",
              icon: <Icon.Book boxSize="16px" />,
              detail: "Lire dans le carnet",
              run: () => props.onOpenWikiPage(page.id),
            };
          })
        : [];
    const maps = isRemoteCurrent
      ? (mapsResponse.data?.maps.edges ?? [])
          .filter((edge) => edge.node.id !== map.id)
          .map((edge) => ({
            id: `map:${edge.node.id}`,
            title: edge.node.title,
            group: "Cartes",
            icon: <Icon.Map boxSize="16px" />,
            detail: "Ouvrir la carte",
            run: () => props.onLoadMap(edge.node.id),
          }))
      : [];
    const pictures = isRemoteCurrent
      ? images.slice(0, MAX_PER_GROUP).map((image) => ({
          id: `image:${image.id}`,
          title: image.title,
          group: "Images",
          icon: <Icon.Image boxSize="16px" />,
          detail: "Montrer aux joueurs",
          run: () => {
            showImage(image.id).catch(
              showError("L'image n'a pas été montrée aux joueurs.")
            );
          },
        }))
      : [];
    return [
      ...actions.filter(isNamed),
      ...tokens,
      ...characters,
      ...pages,
      ...maps,
      ...pictures,
      ...sounds.filter(isNamed),
      ...sounds.filter((command) => !isNamed(command)),
      // un simple mot voisin passe après ce qui porte vraiment ce nom
      ...actions
        .filter((command) => !isNamed(command))
        .map((command) => ({ ...command, group: "Voir aussi" })),
    ];
  };
  const entries = getEntries();

  const select = (index: number) =>
    setSelection({ query: trimmedQuery, id: entries[index]?.id ?? null });
  const selectedIndex =
    selection.query === trimmedQuery
      ? entries.findIndex((entry) => entry.id === selection.id)
      : -1;
  const safeIndex = Math.max(0, selectedIndex);
  // la première ligne est choisie d'office : elle aussi, on la suit
  const firstId = entries[0]?.id ?? null;
  React.useEffect(() => {
    if (selectedIndex === -1 && firstId !== null) {
      setSelection({ query: trimmedQuery, id: firstId });
    }
  }, [selectedIndex, firstId, trimmedQuery]);

  React.useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${safeIndex}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [safeIndex]);

  const runEntry = (entry: PaletteCommand | undefined) => {
    if (!entry) return;
    const id = entry.id.startsWith(RECENT_PREFIX)
      ? entry.id.slice(RECENT_PREFIX.length)
      : entry.id;
    // les commandes seulement : un token ou une page n'existent pas partout
    if (!entry.danger && props.commands.some((command) => command.id === id)) {
      // tout de suite : la palette disparaît juste après
      window.localStorage.setItem(
        getTableKey(RECENT_KEY),
        JSON.stringify(
          [id, ...recentIds.filter((other) => other !== id)].slice(
            0,
            MAX_RECENT
          )
        )
      );
    }
    props.close();
    entry.run();
  };

  const isSearching =
    trimmedQuery !== remoteQuery ||
    (hasRemoteQuery &&
      ((!mapsResponse.data && !mapsResponse.error) ||
        (hasWiki && wiki.status === "loading")));

  let lastGroup: string | null = null;

  return createPortal(
    <Backdrop
      onMouseDown={(ev) => {
        if (ev.target === ev.currentTarget) props.close();
      }}
      onContextMenu={(ev) => ev.stopPropagation()}
    >
      <Window
        role="dialog"
        aria-label="Chercher dans Navis"
        onKeyDown={(ev) => {
          // la palette garde le clavier : pas de raccourci d'outil derrière
          ev.stopPropagation();
          if (ev.key === "Escape") {
            ev.preventDefault();
            props.close();
          } else if (ev.key === "ArrowDown") {
            ev.preventDefault();
            if (entries.length > 0) select((safeIndex + 1) % entries.length);
          } else if (ev.key === "ArrowUp") {
            ev.preventDefault();
            if (entries.length > 0) {
              select((safeIndex - 1 + entries.length) % entries.length);
            }
          } else if (ev.key === "Enter") {
            ev.preventDefault();
            runEntry(entries[safeIndex]);
          }
        }}
      >
        <SearchRow>
          <Icon.Search boxSize="16px" />
          <SearchInput
            autoFocus
            value={query}
            onChange={(ev) => setQuery(ev.target.value)}
            placeholder="Un PNJ, un lieu, un son, une carte, une action…"
            aria-label="Chercher dans Navis"
            spellCheck={false}
          />
        </SearchRow>
        <List ref={listRef} role="listbox">
          {entries.length === 0 ? (
            <Empty>
              {isSearching
                ? "Recherche…"
                : `Aucun résultat pour « ${trimmedQuery} ».`}
            </Empty>
          ) : (
            entries.map((entry, index) => {
              const header =
                entry.group !== lastGroup ? (
                  <GroupTitle>{entry.group}</GroupTitle>
                ) : null;
              lastGroup = entry.group;
              return (
                <React.Fragment key={entry.id}>
                  {header}
                  <Row
                    role="option"
                    aria-selected={index === safeIndex}
                    data-index={index}
                    isActive={index === safeIndex}
                    danger={entry.danger}
                    onMouseMove={() => {
                      if (index !== safeIndex) select(index);
                    }}
                    onClick={() => runEntry(entry)}
                  >
                    <RowIcon>{entry.icon}</RowIcon>
                    <RowTitle>{entry.title}</RowTitle>
                    {entry.detail ? (
                      <RowDetail>{entry.detail}</RowDetail>
                    ) : null}
                    {entry.shortcut ? <Kbd keys={entry.shortcut} /> : null}
                  </Row>
                </React.Fragment>
              );
            })
          )}
          {isRemoteCurrent && wiki.status === "error" ? (
            <Notice role="status">
              Le wiki n'a pas répondu : {wiki.message}
            </Notice>
          ) : null}
        </List>
        <Footer>
          <FooterHint>
            <Kbd keys={["↑", "↓"]} /> Naviguer
          </FooterHint>
          <FooterHint>
            <Kbd keys={["↵"]} /> Choisir
          </FooterHint>
          <FooterHint>
            <Kbd keys={["esc"]} /> Fermer
          </FooterHint>
        </Footer>
      </Window>
    </Backdrop>,
    document.getElementById("modal")!
  );
};

const Portrait = (props: {
  color: string;
  url: string | null;
  fallback?: React.ReactNode;
}) => (
  <PortraitFrame style={{ background: props.color }}>
    {props.url ? <img src={props.url} alt="" /> : props.fallback}
  </PortraitFrame>
);

const PortraitFrame = styled.span`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  margin: 0 -4px;
  overflow: hidden;
  border-radius: 50%;
  font-size: 12px;

  > img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
`;

const Backdrop = styled.div`
  position: fixed;
  inset: 0;
  z-index: 300;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding: 14vh 16px 16px;
  background: rgba(0, 0, 0, 0.35);
`;

const Window = styled.div`
  ${floatingSurface}
  background: rgba(20, 20, 22, 0.96);
  width: 100%;
  max-width: 620px;
  max-height: min(520px, 72vh);
  display: flex;
  flex-direction: column;
  overflow: hidden;
`;

const SearchRow = styled.label`
  display: flex;
  align-items: center;
  gap: 12px;
  height: 52px;
  padding: 0 16px;
  border-bottom: 1px solid ${ds.colors.border};
  color: ${ds.colors.textMuted};
  flex-shrink: 0;
`;

const SearchInput = styled.input`
  flex: 1;
  min-width: 0;
  height: 100%;
  border: none;
  outline: none !important;
  background: transparent;
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 15px;
  letter-spacing: -0.01em;

  &::placeholder {
    color: ${ds.colors.textMuted};
  }
`;

const List = styled.div`
  flex: 1;
  overflow-y: auto;
  padding: 6px;
`;

const GroupTitle = styled.div`
  padding: 10px 10px 6px;
  font-size: 12px;
  font-weight: 500;
  color: ${ds.colors.textMuted};
`;

const Row = styled.button<{ isActive: boolean; danger?: boolean }>`
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: 36px;
  padding: 0 10px;
  border: none;
  border-radius: ${ds.radii.md};
  background: ${(p) => (p.isActive ? ds.colors.selected : "transparent")};
  color: ${(p) => (p.danger ? ds.colors.danger : ds.colors.textPrimary)};
  font-family: ${ds.font.sans};
  font-size: 13px;
  font-weight: 500;
  letter-spacing: -0.005em;
  text-align: left;
  cursor: pointer;
`;

const RowIcon = styled.span`
  display: flex;
  flex-shrink: 0;
  color: ${ds.colors.textSecondary};

  ${Row}[aria-selected="true"] & {
    color: inherit;
  }
`;

const RowTitle = styled.span`
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const RowDetail = styled.span`
  flex-shrink: 0;
  font-size: 12px;
  font-weight: 400;
  color: ${ds.colors.textSecondary};
`;

const Empty = styled.div`
  padding: 28px 16px;
  text-align: center;
  font-size: 13px;
  color: ${ds.colors.textMuted};
`;

const Notice = styled.div`
  padding: 10px;
  font-size: 12px;
  color: ${ds.colors.textSecondary};
`;

const Footer = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 16px;
  padding: 8px 12px;
  border-top: 1px solid ${ds.colors.border};
  background: rgba(255, 255, 255, 0.02);
  flex-shrink: 0;
`;

const FooterHint = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: ${ds.colors.textMuted};
`;
