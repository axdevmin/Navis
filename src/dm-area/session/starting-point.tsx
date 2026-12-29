import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useFragment, useMutation } from "relay-hooks";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import { controlBase } from "../../ui";
import * as Icon from "../../feather-icons";
import { useConfirmationDialog } from "../../hooks/use-confirmation-dialog";
import { useErrorToast } from "../../hooks/use-error-toast";
import { formatDay } from "./dates";
import { startingPoint_MapFragment$key } from "./__generated__/startingPoint_MapFragment.graphql";
import { startingPoint_ResetMutation } from "./__generated__/startingPoint_ResetMutation.graphql";
import { startingPoint_SaveMutation } from "./__generated__/startingPoint_SaveMutation.graphql";

const StartingPointFragment = graphql`
  fragment startingPoint_MapFragment on Map {
    id
    title
    preparedAt
    hasBeenProjected
  }
`;

const ResetMutation = graphql`
  mutation startingPoint_ResetMutation($input: MapResetToPreparationInput!) {
    mapResetToPreparation(input: $input) {
      updatedMap {
        id
        preparedAt
        hasBeenProjected
      }
    }
  }
`;

const SaveMutation = graphql`
  mutation startingPoint_SaveMutation($input: MapSavePreparationInput!) {
    mapSavePreparation(input: $input) {
      updatedMap {
        id
        preparedAt
      }
    }
  }
`;

/** Rejouer une carte : revenir à ce qu'elle était avant la partie. */
export const StartingPoint = (props: {
  map: startingPoint_MapFragment$key;
  isLive: boolean;
}): React.ReactElement => {
  const map = useFragment(StartingPointFragment, props.map);
  const [reset] = useMutation<startingPoint_ResetMutation>(ResetMutation);
  const [save] = useMutation<startingPoint_SaveMutation>(SaveMutation);
  const [dialogNode, showDialog] = useConfirmationDialog();
  const showError = useErrorToast();
  const variables = { input: { mapId: map.id } };
  const saveNow = () =>
    save({ variables }).catch(
      showError("Le point de départ n'a pas été enregistré.")
    );

  if (!map.hasBeenProjected) {
    return (
      <Hint>
        À la première projection, Navis garde cette préparation : vous pourrez y
        revenir pour rejouer la carte.
      </Hint>
    );
  }

  return (
    <Container>
      {map.preparedAt === null ? (
        <>
          <Hint>
            Cette carte a été jouée avant que Navis ne garde les préparations.
            Remettez-la en ordre, puis faites-en son point de départ.
          </Hint>
          <Action type="button" onClick={saveNow}>
            <Icon.Save boxSize="14px" />
            Partir de cet état
          </Action>
        </>
      ) : (
        <>
          <Hint>
            Déjà jouée. Point de départ gardé le{" "}
            {formatDay(new Date(map.preparedAt), false)}.
          </Hint>
          <Actions>
            <Action
              type="button"
              onClick={() =>
                showDialog({
                  header: `Repartir de zéro sur « ${map.title} »`,
                  body: (
                    <>
                      <p>
                        Le brouillard, les tokens, les pièces et vos notes de
                        carte redeviennent ceux du point de départ. Ce que vous
                        avez changé ou noté sur cette carte depuis sera perdu.
                      </p>
                      <p style={{ marginTop: 12 }}>
                        Les héros gardent leurs points de vie et leurs états.
                        {props.isLive
                          ? " La carte est projetée : les joueurs verront le changement tout de suite."
                          : ""}
                      </p>
                    </>
                  ),
                  confirmButtonText: "Repartir de zéro",
                  onConfirm: () => {
                    reset({ variables }).catch(
                      showError("La carte n'a pas été remise à zéro.")
                    );
                  },
                })
              }
            >
              <Icon.RotateCCW boxSize="14px" />
              Repartir de zéro
            </Action>
            <Action
              type="button"
              onClick={() =>
                showDialog({
                  header: "Changer le point de départ",
                  body: `« ${map.title} » repartira de son état actuel : brouillard, tokens, pièces et notes. L'ancien point de départ sera remplacé.`,
                  confirmButtonText: "Partir de cet état",
                  onConfirm: saveNow,
                })
              }
            >
              <Icon.Save boxSize="14px" />
              Partir de cet état
            </Action>
          </Actions>
        </>
      )}
      {dialogNode}
    </Container>
  );
};

const Container = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
`;

const Hint = styled.p`
  margin: 0;
  color: ${ds.colors.textSecondary};
  font-size: 13px;
  line-height: 1.5;
`;

const Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-left: -10px;
`;

const Action = styled.button`
  ${controlBase}
  color: ${ds.colors.textPrimary};
`;
