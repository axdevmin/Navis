import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { ReactRelayContext, useMutation, useQuery } from "relay-hooks";
import { useLiveQuery } from "../hooks/use-live-query";
import styled from "@emotion/styled/macro";
import { ds } from "../design-system";
import { controlBase } from "../ui";
import * as Icon from "../feather-icons";
import * as Button from "../button";
import { Input } from "../input";
import { useErrorToast } from "../hooks/use-error-toast";
import { Modal } from "../modal";
import { IsDungeonMasterContext } from "../is-dungeon-master-context";
import { LazyLoadedMapView } from "../lazy-loaded-map-view";
import { PlayerPreviewContext } from "../player-preview-context";
import { MapNotesPanel } from "./map-notes";
import { Enlarged } from "./players-screen";
import { LaunchMap } from "./launch-map";
import { CloseSession } from "./session/close-session";
import { PastSessions } from "./session/past-sessions";
import { SessionNotes, useCurrentSession } from "./session/session-notes";
import { StartingPoint } from "./session/starting-point";
import {
  preparation_ScenesQuery,
  preparation_ScenesQueryResponse,
} from "./__generated__/preparation_ScenesQuery.graphql";
import { preparation_UpdateScenesMutation } from "./__generated__/preparation_UpdateScenesMutation.graphql";
import { preparation_MapsQuery } from "./__generated__/preparation_MapsQuery.graphql";
import { preparation_PreviewQuery } from "./__generated__/preparation_PreviewQuery.graphql";
import { getChecklist } from "./scene-checklist";
import { FolderFilters, useFolderFilter, useMapFolders } from "./map-folders";

const ScenesQuery = graphql`
  query preparation_ScenesQuery @live {
    sessionScenes {
      id
      title
      mapImageUrl
      mediaType
      hasFog
      grid {
        columnWidth
      }
      # au complet : la carte ouverte derrière dessine les mêmes pièces
      rooms {
        id
        name
        points
        hasWeather
        hasLight
        blocksVision
      }
      tokens {
        id
        label
        tokenType
        isVisibleForPlayers
      }
      combat {
        isActive
      }
      ...mapNotes_MapFragment
      ...startingPoint_MapFragment
    }
  }
`;

const UpdateScenesMutation = graphql`
  mutation preparation_UpdateScenesMutation($input: SessionScenesUpdateInput!) {
    sessionScenesUpdate(input: $input)
  }
`;

const MapsQuery = graphql`
  query preparation_MapsQuery($titleNeedle: String!, $folder: String) {
    maps(first: 50, titleNeedle: $titleNeedle, folder: $folder) {
      edges {
        node {
          id
          title
          mapImageUrl
          mediaType
        }
      }
    }
  }
`;

const PreviewQuery = graphql`
  query preparation_PreviewQuery($mapId: ID!) {
    map(id: $mapId) {
      id
      tokens {
        id
        tokenType
        isVisibleForPlayers
      }
      ...mapView_MapFragment
    }
  }
`;

type Scene = preparation_ScenesQueryResponse["sessionScenes"][number];

const SCENE_DRAG_TYPE = "application/navis-scene";

const plural = (count: number, word: string) =>
  `${count} ${word}${count > 1 ? "s" : ""}`;

const describe = (scene: Scene) => {
  const parts = [
    scene.tokens.length > 0 ? plural(scene.tokens.length, "token") : null,
    scene.rooms.length > 0 ? plural(scene.rooms.length, "pièce") : null,
    scene.combat.isActive ? "combat en cours" : null,
  ].filter(Boolean);
  return parts.join(", ") || "Carte seule";
};

const Thumbnail = (props: { url: string; mediaType: string }) =>
  props.mediaType === "video" ? (
    <video src={props.url} muted playsInline preload="metadata" />
  ) : props.mediaType === "video_url" ? (
    <Icon.Play boxSize="28px" />
  ) : (
    <img
      src={props.url}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
    />
  );

type PreparationProps = {
  loadedMapId: string;
  liveMapId: string | null;
  openScene: (mapId: string) => void;
  onLaunched: (mapId: string) => void;
  showLibrary: () => void;
  rest: () => void;
};

/** La séance en cours, ou celles qui sont passées. */
export const Preparation = (props: PreparationProps): React.ReactElement => {
  const [isPast, setIsPast] = React.useState(false);
  const views = (
    <Views role="radiogroup" aria-label="Séances à afficher">
      {(
        [
          ["Séance en cours", false],
          ["Séances passées", true],
        ] as const
      ).map(([label, value]) => (
        <View
          key={label}
          type="button"
          role="radio"
          aria-checked={isPast === value}
          onClick={() => setIsPast(value)}
        >
          {label}
        </View>
      ))}
    </Views>
  );
  return isPast ? (
    <Container>
      <Main>
        {views}
        <PastSessions openMap={props.openScene} />
      </Main>
    </Container>
  ) : (
    <CurrentSession {...props} views={views} showPast={() => setIsPast(true)} />
  );
};

/** Titre de la séance, enregistré quand on quitte le champ. */
const SessionTitle = (props: {
  title: string;
  save: (title: string) => void;
}) => {
  const [title, setTitle] = React.useState(props.title);
  React.useEffect(() => setTitle(props.title), [props.title]);
  return (
    <TitleInput
      aria-label="Titre de la séance"
      placeholder="Séance sans titre"
      maxLength={200}
      value={title}
      onChange={(ev) => setTitle(ev.target.value)}
      onKeyDown={(ev) => {
        ev.stopPropagation();
        if (ev.key === "Enter") ev.currentTarget.blur();
      }}
      onBlur={() => {
        if (title !== props.title) props.save(title);
      }}
    />
  );
};

/** Ses cartes dans l'ordre, ses notes, et ce qu'il reste à y faire. */
const CurrentSession = (
  props: PreparationProps & { views: React.ReactNode; showPast: () => void }
): React.ReactElement => {
  const { session, update } = useCurrentSession();
  const showError = useErrorToast();
  const [isClosing, setIsClosing] = React.useState(false);
  const { data } = useLiveQuery<preparation_ScenesQuery>(ScenesQuery);
  const [updateScenes] =
    useMutation<preparation_UpdateScenesMutation>(UpdateScenesMutation);
  // l'ordre demandé s'affiche sans attendre la réponse du serveur
  const [pendingIds, setPendingIds] =
    React.useState<ReadonlyArray<string> | null>(null);
  const [selectedId, setSelectedId] = React.useState(props.loadedMapId);
  const [isAdding, setIsAdding] = React.useState(false);
  const [isPreviewing, setIsPreviewing] = React.useState(false);
  const [dragOverId, setDragOverId] = React.useState<string | null>(null);

  const saved = data?.sessionScenes ?? [];
  const scenes = pendingIds
    ? pendingIds.flatMap((id) => saved.filter((scene) => scene.id === id))
    : saved;
  // une carte tout juste choisie compte déjà, même si le serveur ne l'a pas
  // encore renvoyée : sinon le clic suivant l'effacerait
  const ids = pendingIds ?? saved.map((scene) => scene.id);
  const savedKey = saved.map((scene) => scene.id).join(" ");
  React.useEffect(() => {
    // une réponse à une demande plus ancienne ne remplace pas la dernière
    setPendingIds((current) =>
      current?.join(" ") === savedKey ? null : current
    );
  }, [savedKey, pendingIds]);
  const save = (mapIds: ReadonlyArray<string>) => {
    setPendingIds(mapIds);
    const forget = () =>
      setPendingIds((current) => (current === mapIds ? null : current));
    updateScenes({ variables: { input: { mapIds: [...mapIds] } } })
      .then(() => {
        // si le serveur a gardé autre chose (carte supprimée entre-temps),
        // c'est lui qui a raison, une fois sa réponse arrivée
        window.setTimeout(forget, 2000);
      })
      .catch((error) => {
        forget();
        showError("Les scènes n'ont pas été enregistrées.")(error);
      });
  };
  const move = (id: string, index: number) => {
    if (index < 0 || index >= ids.length) return;
    const next = ids.filter((other) => other !== id);
    next.splice(index, 0, id);
    save(next);
  };

  const selected =
    scenes.find((scene) => scene.id === selectedId) ?? scenes[0] ?? null;

  return (
    <Container>
      <Main>
        {props.views}
        <Top>
          {session ? (
            <SessionTitle
              key={session.id}
              title={session.title}
              save={(title) => {
                update({ title }).catch(
                  showError("Le titre n'a pas été enregistré.")
                );
              }}
            />
          ) : null}
          <TopActions>
            <PlainButton type="button" onClick={props.rest}>
              <Icon.Moon boxSize="16px" />
              Repos du groupe
            </PlainButton>
            <PlainButton
              type="button"
              disabled={!session}
              onClick={() => setIsClosing(true)}
            >
              <Icon.Check boxSize="16px" />
              Terminer la séance
            </PlainButton>
          </TopActions>
        </Top>
        <SessionNotesBox>
          <SessionNotes />
        </SessionNotesBox>
        <Top>
          <div>
            <h2>Scènes</h2>
            <p>Les cartes que vous pensez jouer, dans l'ordre.</p>
          </div>
          <TopActions>
            <PlainButton type="button" onClick={props.showLibrary}>
              Toutes mes cartes
            </PlainButton>
            <Button.Primary big type="button" onClick={() => setIsAdding(true)}>
              <Icon.Plus boxSize="16px" />
              <span>Ajouter une scène</span>
            </Button.Primary>
          </TopActions>
        </Top>
        {data && scenes.length === 0 ? (
          <Empty>
            <p>
              Rassemblez ici les cartes de la prochaine séance : vous passerez
              de l'une à l'autre sans chercher dans toute la bibliothèque.
            </p>
            {pendingIds === null ? (
              <PlainButton
                type="button"
                onClick={() => save([props.loadedMapId])}
              >
                Commencer par la carte ouverte
              </PlainButton>
            ) : null}
          </Empty>
        ) : null}
        <Grid>
          {scenes.map((scene, index) => (
            <Card
              key={scene.id}
              isSelected={scene.id === selected?.id}
              isDragOver={dragOverId === scene.id}
              draggable
              onDragStart={(ev) => {
                ev.dataTransfer.setData(SCENE_DRAG_TYPE, scene.id);
                ev.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(ev) => {
                if (!ev.dataTransfer.types.includes(SCENE_DRAG_TYPE)) return;
                ev.preventDefault();
                setDragOverId(scene.id);
              }}
              onDragLeave={() => setDragOverId(null)}
              onDrop={(ev) => {
                const draggedId = ev.dataTransfer.getData(SCENE_DRAG_TYPE);
                setDragOverId(null);
                if (!draggedId) return;
                ev.preventDefault();
                ev.stopPropagation();
                move(draggedId, index);
              }}
            >
              <CardButton
                type="button"
                aria-pressed={scene.id === selected?.id}
                onClick={() => setSelectedId(scene.id)}
                onDoubleClick={() => props.openScene(scene.id)}
              >
                <Picture>
                  <Thumbnail
                    url={scene.mapImageUrl}
                    mediaType={scene.mediaType}
                  />
                  <Position>{index + 1}</Position>
                  {scene.id === props.liveMapId ? (
                    <Live>Chez les joueurs</Live>
                  ) : null}
                </Picture>
                <Caption>
                  <strong>{scene.title}</strong>
                  <span>{describe(scene)}</span>
                </Caption>
              </CardButton>
              <CardActions>
                <CardAction
                  type="button"
                  title="Glissez, ou utilisez les flèches du clavier"
                  aria-label={`Déplacer ${scene.title} (flèches du clavier)`}
                  onKeyDown={(ev) => {
                    const step =
                      ev.key === "ArrowLeft" || ev.key === "ArrowUp"
                        ? -1
                        : ev.key === "ArrowRight" || ev.key === "ArrowDown"
                        ? 1
                        : 0;
                    if (step === 0) return;
                    ev.preventDefault();
                    move(scene.id, index + step);
                  }}
                >
                  <Icon.Move boxSize="14px" />
                </CardAction>
                <CardAction
                  type="button"
                  title="Retirer de la séance (la carte reste dans la bibliothèque)"
                  aria-label={`Retirer ${scene.title} de la séance`}
                  onClick={() => save(ids.filter((id) => id !== scene.id))}
                >
                  <Icon.X boxSize="14px" />
                </CardAction>
              </CardActions>
            </Card>
          ))}
        </Grid>
      </Main>
      {selected ? (
        <Aside>
          <h2>{selected.title}</h2>
          <p>
            Scène {ids.indexOf(selected.id) + 1} sur {ids.length}
          </p>
          <h3>Prête à jouer ?</h3>
          <Checklist>
            {getChecklist(selected).map((item) => (
              <CheckItem key={item.label} isDone={item.isDone}>
                <span aria-label={item.isDone ? "Fait" : "À voir"}>
                  {item.isDone ? <Icon.Check boxSize="12px" /> : null}
                </span>
                {item.label}
              </CheckItem>
            ))}
          </Checklist>
          <h3>Rejouer cette carte</h3>
          <StartingPoint
            map={selected}
            isLive={selected.id === props.liveMapId}
          />
          <h3>Notes sur cette carte</h3>
          <Notes>
            <MapNotesPanel map={selected} />
          </Notes>
          {selected.id === props.liveMapId ? null : (
            <LaunchMap mapId={selected.id} onLaunched={props.onLaunched} />
          )}
          <PlainButton
            type="button"
            onClick={() => props.openScene(selected.id)}
          >
            {selected.id === props.liveMapId
              ? "Revenir à la scène"
              : "Ouvrir sans projeter"}
          </PlainButton>
          <PlainButton type="button" onClick={() => setIsPreviewing(true)}>
            <Icon.Eye boxSize="16px" />
            Voir comme un joueur
          </PlainButton>
        </Aside>
      ) : null}
      {isClosing && session ? (
        <CloseSession
          title={session.title}
          onClosed={props.showPast}
          close={() => setIsClosing(false)}
        />
      ) : null}
      {isAdding ? (
        <ScenePicker
          sceneIds={ids}
          onAdd={(mapId) => save([...ids, mapId])}
          onRemove={(mapId) => save(ids.filter((id) => id !== mapId))}
          close={() => setIsAdding(false)}
        />
      ) : null}
      {isPreviewing && selected ? (
        <Enlarged
          title={`${selected.title}, vue par les joueurs`}
          close={() => setIsPreviewing(false)}
        >
          <ScenePreview mapId={selected.id} />
        </Enlarged>
      ) : null}
    </Container>
  );
};

/** La carte telle que les joueurs la verraient si on la projetait. */
const ScenePreview = (props: { mapId: string }) => {
  const { data } = useQuery<preparation_PreviewQuery>(
    PreviewQuery,
    {
      mapId: props.mapId,
    },
    { fetchPolicy: "network-only" }
  );
  const map = data?.map;
  const preview = React.useMemo(() => {
    const hidden = (map?.tokens ?? []).filter(
      (token) => !token.isVisibleForPlayers
    );
    return {
      hiddenTokenIds: new Set(hidden.map((token) => token.id)),
      hiddenLightIds: new Set(
        hidden
          .filter((token) => token.tokenType !== "light")
          .map((token) => token.id)
      ),
    };
  }, [map]);
  if (!map) return null;
  return (
    <IsDungeonMasterContext.Provider value={false}>
      <PlayerPreviewContext.Provider value={preview}>
        <React.Suspense fallback={null}>
          <LazyLoadedMapView
            map={map}
            activeTool={null}
            sharedContexts={[
              ReactRelayContext,
              IsDungeonMasterContext,
              PlayerPreviewContext,
            ]}
            fogOpacity={1}
          />
        </React.Suspense>
      </PlayerPreviewContext.Provider>
    </IsDungeonMasterContext.Provider>
  );
};

const ScenePicker = (props: {
  sceneIds: ReadonlyArray<string>;
  onAdd: (mapId: string) => void;
  onRemove: (mapId: string) => void;
  close: () => void;
}) => {
  const [filter, setFilter] = React.useState("");
  const folders = useMapFolders();
  const [folder, setFolder] = useFolderFilter(folders);
  const { data } = useQuery<preparation_MapsQuery>(
    MapsQuery,
    React.useMemo(() => ({ titleNeedle: filter, folder }), [filter, folder])
  );
  return (
    <Modal onPressEscape={props.close} onClickOutside={props.close}>
      <Modal.Dialog>
        <Modal.Header>
          <Modal.Heading3>Ajouter des scènes</Modal.Heading3>
        </Modal.Header>
        <Modal.Body style={{ height: "62vh", overflowY: "auto" }}>
          <Input
            autoFocus
            placeholder="Chercher une carte"
            value={filter}
            onChange={(ev) => setFilter(ev.target.value)}
          />
          <FolderFilters
            folders={folders}
            folder={folder}
            setFolder={setFolder}
          />
          <PickerGrid>
            {data?.maps.edges.map(({ node: map }) => {
              const isScene = props.sceneIds.includes(map.id);
              return (
                <PickerCard
                  key={map.id}
                  type="button"
                  aria-pressed={isScene}
                  onClick={(ev) => {
                    // le second clic d'un double-clic annulerait le premier
                    if (ev.detail > 1) return;
                    if (isScene) props.onRemove(map.id);
                    else props.onAdd(map.id);
                  }}
                >
                  <Picture>
                    <Thumbnail
                      url={map.mapImageUrl}
                      mediaType={map.mediaType}
                    />
                    {isScene ? (
                      <Position>
                        <Icon.Check boxSize="14px" />
                      </Position>
                    ) : null}
                  </Picture>
                  <span>{map.title}</span>
                </PickerCard>
              );
            })}
          </PickerGrid>
          {data && data.maps.edges.length === 50 ? (
            <Empty>
              <p>Les 50 premières cartes. Cherchez par nom pour les autres.</p>
            </Empty>
          ) : null}
          {data && data.maps.edges.length === 0 ? (
            <Empty>
              <p>Aucune carte ne correspond.</p>
            </Empty>
          ) : null}
        </Modal.Body>
        <Modal.Footer>
          <Modal.Actions>
            <Modal.ActionGroup>
              <Button.Primary type="button" onClick={props.close}>
                Terminé
              </Button.Primary>
            </Modal.ActionGroup>
          </Modal.Actions>
        </Modal.Footer>
      </Modal.Dialog>
    </Modal>
  );
};

const Container = styled.div`
  display: flex;
  height: 100%;
  background: ${ds.colors.bg};
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 14px;

  @media (max-width: 860px) {
    display: block;
    overflow-y: auto;
  }
`;

const Main = styled.div`
  flex: 1;
  min-width: 0;
  padding: 32px 40px 40px;
  overflow-y: auto;

  @media (max-width: 860px) {
    padding: 20px 16px;
  }
`;

const Top = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 20px;

  h2 {
    margin: 0;
    font-size: 20px;
    font-weight: 650;
    letter-spacing: -0.01em;
  }

  p {
    margin: 6px 0 0;
    color: ${ds.colors.textSecondary};
  }
`;

const Views = styled.div`
  display: flex;
  gap: 20px;
  margin-bottom: 24px;
`;

const View = styled.button`
  padding: 6px 0;
  border: none;
  border-bottom: 2px solid transparent;
  background: none;
  color: ${ds.colors.textSecondary};
  font-family: ${ds.font.sans};
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;

  &:hover {
    color: ${ds.colors.textPrimary};
  }

  &[aria-checked="true"] {
    border-bottom-color: ${ds.colors.accent};
    color: ${ds.colors.textPrimary};
  }
`;

const TitleInput = styled.input`
  flex: 1 1 320px;
  min-width: 0;
  margin-left: -8px;
  padding: 2px 8px;
  border: 1px solid transparent;
  border-radius: ${ds.radii.md};
  background: none;
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 28px;
  font-weight: 650;
  letter-spacing: -0.02em;
  text-overflow: ellipsis;

  &::placeholder {
    color: ${ds.colors.textMuted};
  }

  &:hover {
    border-color: ${ds.colors.borderStrong};
  }

  &:focus {
    border-color: ${ds.colors.accentBorder};
    outline: none;
  }
`;

const SessionNotesBox = styled.div`
  height: 200px;
  margin-bottom: 32px;
  border: 1px solid ${ds.colors.border};
  border-radius: ${ds.radii.md};
  background: ${ds.colors.surface};
`;

const TopActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
`;

const PlainButton = styled.button`
  ${controlBase}
  height: 40px;
  padding: 0 16px;
  justify-content: center;
  background: ${ds.colors.hover};
  color: ${ds.colors.textPrimary};
  font-size: 14px;

  &:hover {
    background: ${ds.colors.selected};
  }
`;

const Empty = styled.div`
  max-width: 520px;
  color: ${ds.colors.textSecondary};
  line-height: 1.55;

  p {
    margin: 0 0 16px;
  }
`;

const Grid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 20px;
`;

const Card = styled.div<{ isSelected: boolean; isDragOver: boolean }>`
  position: relative;
  border-radius: ${ds.radii.lg};
  overflow: hidden;
  background: ${ds.colors.surface};
  box-shadow: 0 0 0
    ${(p) =>
      p.isDragOver
        ? `3px ${ds.colors.accentHover}`
        : p.isSelected
        ? `2px ${ds.colors.accent}`
        : `1px ${ds.colors.borderStrong}`};
`;

const CardButton = styled.button`
  display: block;
  width: 100%;
  padding: 0;
  border: none;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
`;

const Picture = styled.div`
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 16 / 9;
  background: ${ds.colors.surfaceActive};
  color: ${ds.colors.textMuted};

  > img,
  > video {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
`;

const badge = `
  position: absolute;
  top: 10px;
  display: flex;
  align-items: center;
  height: 26px;
  border-radius: ${ds.radii.sm};
  background: rgba(11, 11, 12, 0.85);
  color: ${ds.colors.textPrimary};
  font-size: 13px;
  font-weight: 600;
`;

const Position = styled.span`
  ${badge}
  left: 10px;
  justify-content: center;
  min-width: 26px;
`;

const Live = styled.span`
  ${badge}
  right: 10px;
  gap: 7px;
  padding: 0 10px;

  &::before {
    content: "";
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: ${ds.colors.success};
  }
`;

const Caption = styled.div`
  display: flex;
  flex-direction: column;
  gap: 5px;
  /* la place des deux boutons */
  padding: 14px 80px 16px 16px;

  > * {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  > strong {
    font-size: 15px;
    font-weight: 600;
  }

  > span {
    font-size: 13px;
    color: ${ds.colors.textSecondary};
  }
`;

const CardActions = styled.div`
  position: absolute;
  right: 8px;
  bottom: 18px;
  display: flex;
`;

const CardAction = styled.button`
  ${controlBase}
  justify-content: center;
  width: 32px;
  padding: 0;
`;

const Aside = styled.aside`
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  gap: 8px;
  width: 360px;
  padding: 28px 24px;
  overflow-y: auto;
  border-left: 1px solid ${ds.colors.border};
  background: ${ds.colors.surface};

  > * {
    flex-shrink: 0;
  }

  h2 {
    margin: 0;
    font-size: 18px;
    font-weight: 600;
  }

  > p {
    margin: 0;
    color: ${ds.colors.textSecondary};
  }

  h3 {
    margin: 16px 0 4px;
    font-size: 13px;
    font-weight: 500;
    color: ${ds.colors.textSecondary};
  }

  @media (max-width: 860px) {
    width: auto;
    border-left: none;
  }
`;

const Checklist = styled.ul`
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
`;

const CheckItem = styled.li<{ isDone: boolean }>`
  display: flex;
  align-items: center;
  gap: 12px;
  color: ${(p) => (p.isDone ? ds.colors.textSecondary : ds.colors.textPrimary)};

  > span {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 22px;
    height: 22px;
    border-radius: ${ds.radii.sm};
    border: 1px solid ${(p) => (p.isDone ? "transparent" : ds.colors.textMuted)};
    background: ${(p) => (p.isDone ? ds.colors.successMuted : "transparent")};
    color: ${ds.colors.success};
  }
`;

const Notes = styled.div`
  flex: 1 0 200px !important;
  min-height: 0;
  margin-bottom: 8px;
  border: 1px solid ${ds.colors.border};
  border-radius: ${ds.radii.md};
  background: ${ds.colors.bg};
`;

const PickerGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 14px;
  margin-top: 16px;
`;

const PickerCard = styled.button`
  padding: 0 0 8px;
  overflow: hidden;
  border: none;
  border-radius: ${ds.radii.md};
  background: ${ds.colors.surfaceHover};
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 13px;
  cursor: pointer;

  > span {
    display: block;
    margin-top: 8px;
    padding: 0 8px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &:hover {
    background: ${ds.colors.surfaceActive};
  }

  &[aria-pressed="true"] {
    box-shadow: 0 0 0 2px ${ds.colors.accent};
  }
`;
