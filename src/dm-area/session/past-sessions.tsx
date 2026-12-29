import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useMutation } from "relay-hooks";
import { useLiveQuery } from "../../hooks/use-live-query";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import { controlBase } from "../../ui";
import * as Icon from "../../feather-icons";
import { useConfirmationDialog } from "../../hooks/use-confirmation-dialog";
import { useErrorToast } from "../../hooks/use-error-toast";
import { OPEN_SESSION_RECORDER_EVENT } from "../session-recorder/session-recorder-controls";
import { formatDay, formatLength } from "./dates";
import {
  pastSessions_SessionsQuery,
  pastSessions_SessionsQueryResponse,
} from "./__generated__/pastSessions_SessionsQuery.graphql";
import { pastSessions_DeleteMutation } from "./__generated__/pastSessions_DeleteMutation.graphql";

const SessionsQuery = graphql`
  query pastSessions_SessionsQuery @live {
    pastSessions {
      id
      title
      notes
      endedAt
      scenes {
        mapId
        title
        isPlayed
        map {
          id
        }
      }
      recordings {
        id
        date
        durationSeconds
        isPublished
      }
    }
  }
`;

const DeleteMutation = graphql`
  mutation pastSessions_DeleteMutation($input: PastSessionDeleteInput!) {
    pastSessionDelete(input: $input)
  }
`;

type PastSession = pastSessions_SessionsQueryResponse["pastSessions"][number];

/** Les séances terminées, à relire. */
export const PastSessions = (props: {
  openMap: (mapId: string) => void;
}): React.ReactElement | null => {
  const { data } = useLiveQuery<pastSessions_SessionsQuery>(SessionsQuery);
  const [remove] = useMutation<pastSessions_DeleteMutation>(DeleteMutation);
  const [dialogNode, showDialog] = useConfirmationDialog();
  const showError = useErrorToast();
  if (!data) return null;
  if (data.pastSessions.length === 0) {
    return (
      <Empty>
        Rien ici pour l'instant. Quand vous terminez une séance, ses cartes, ses
        notes et ses enregistrements se rangent ici.
      </Empty>
    );
  }
  return (
    <List>
      {data.pastSessions.map((session, index) => (
        <Session
          key={session.id}
          session={session}
          isOpenAtFirst={index === 0}
          openMap={props.openMap}
          askRemove={() =>
            showDialog({
              header: `Supprimer « ${getTitle(session)} »`,
              body: "Les notes de cette séance seront perdues. Ses cartes et ses enregistrements, eux, restent dans Navis.",
              confirmButtonText: "Supprimer",
              onConfirm: () => {
                remove({ variables: { input: { id: session.id } } }).catch(
                  showError("La séance n'a pas été supprimée.")
                );
              },
            })
          }
        />
      ))}
      {dialogNode}
    </List>
  );
};

const getTitle = (session: PastSession) => session.title || "Séance sans titre";

const Session = (props: {
  session: PastSession;
  isOpenAtFirst: boolean;
  openMap: (mapId: string) => void;
  askRemove: () => void;
}) => {
  const { session } = props;
  const played = session.scenes.filter((scene) => scene.isPlayed);
  const skipped = session.scenes.filter((scene) => !scene.isPlayed);
  const length = session.recordings.reduce(
    (total, recording) => total + recording.durationSeconds,
    0
  );
  const renderScenes = (scenes: PastSession["scenes"]) => (
    <Scenes>
      {scenes.map((scene) => (
        <li key={scene.mapId}>
          {scene.map ? (
            <SceneButton
              type="button"
              onClick={() => props.openMap(scene.mapId)}
            >
              <Icon.Map boxSize="14px" />
              <span>{scene.title}</span>
            </SceneButton>
          ) : (
            <Deleted>{scene.title} (carte supprimée)</Deleted>
          )}
        </li>
      ))}
    </Scenes>
  );

  return (
    <Details open={props.isOpenAtFirst}>
      <Summary>
        <Icon.ChevronRight boxSize="16px" />
        <strong>{getTitle(session)}</strong>
        <span>
          {[
            formatDay(new Date(session.endedAt)),
            played.length > 0
              ? `${played.length} carte${played.length > 1 ? "s" : ""} jouée${
                  played.length > 1 ? "s" : ""
                }`
              : null,
            length > 0 ? formatLength(length) : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </Summary>
      <Content>
        <div>
          <h3>Notes</h3>
          {session.notes.trim() ? (
            <NotesText>{session.notes}</NotesText>
          ) : (
            <Muted>Pas de notes.</Muted>
          )}
        </div>
        <div>
          {played.length > 0 ? (
            <>
              <h3>Cartes jouées</h3>
              {renderScenes(played)}
            </>
          ) : null}
          {skipped.length > 0 ? (
            <>
              <h3>Prévues, pas jouées</h3>
              {renderScenes(skipped)}
            </>
          ) : null}
          {session.recordings.length > 0 ? (
            <>
              <h3>Enregistrements</h3>
              <Scenes>
                {session.recordings.map((recording) => (
                  <li key={recording.id}>
                    <SceneButton
                      type="button"
                      onClick={() =>
                        window.dispatchEvent(
                          new Event(OPEN_SESSION_RECORDER_EVENT)
                        )
                      }
                    >
                      <Icon.Mic boxSize="14px" />
                      {formatDay(new Date(`${recording.date}T12:00:00`), false)}
                      , {formatLength(recording.durationSeconds)}
                      {recording.isPublished ? ", publié" : ""}
                    </SceneButton>
                  </li>
                ))}
              </Scenes>
            </>
          ) : null}
          <Remove type="button" onClick={props.askRemove}>
            <Icon.Trash boxSize="14px" />
            Supprimer cette séance
          </Remove>
        </div>
      </Content>
    </Details>
  );
};

const Empty = styled.p`
  max-width: 520px;
  margin: 0;
  color: ${ds.colors.textSecondary};
  line-height: 1.55;
`;

const List = styled.div`
  max-width: 960px;
`;

const Details = styled.details`
  border-top: 1px solid ${ds.colors.border};

  &:last-of-type {
    border-bottom: 1px solid ${ds.colors.border};
  }

  &[open] > summary > svg {
    transform: rotate(90deg);
  }
`;

const Summary = styled.summary`
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 56px;
  list-style: none;
  cursor: pointer;

  &::-webkit-details-marker {
    display: none;
  }

  > svg {
    flex-shrink: 0;
    color: ${ds.colors.textMuted};
    transition: transform ${ds.transitions.fast};
  }

  > strong {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-size: 15px;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  > span {
    color: ${ds.colors.textSecondary};
    font-size: 13px;
  }

  &:hover > strong {
    color: ${ds.colors.accent};
  }

  @media (max-width: 720px) {
    flex-wrap: wrap;
    padding: 10px 0;
    gap: 4px 12px;

    > strong {
      flex-basis: calc(100% - 40px);
    }

    > span {
      margin-left: 28px;
    }
  }
`;

const Content = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
  gap: 8px 40px;
  padding: 4px 0 28px 28px;

  h3 {
    margin: 0 0 8px;
    color: ${ds.colors.textSecondary};
    font-size: 13px;
    font-weight: 500;
  }

  @media (max-width: 720px) {
    grid-template-columns: minmax(0, 1fr);
    gap: 20px;
    padding-left: 0;
  }
`;

const NotesText = styled.p`
  max-width: 68ch;
  margin: 0;
  line-height: 1.6;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
`;

const Muted = styled.p`
  margin: 0;
  color: ${ds.colors.textMuted};
`;

const Scenes = styled.ul`
  margin: 0 0 18px -10px;
  padding: 0;
  list-style: none;
`;

const SceneButton = styled.button`
  ${controlBase}
  max-width: 100%;
  color: ${ds.colors.textPrimary};

  > span {
    overflow: hidden;
    text-overflow: ellipsis;
  }
`;

const Deleted = styled.span`
  display: block;
  padding: 7px 10px;
  color: ${ds.colors.textMuted};
  font-size: 13px;
`;

const Remove = styled.button`
  ${controlBase}
  margin-left: -10px;

  &:hover {
    color: ${ds.colors.danger};
  }
`;
