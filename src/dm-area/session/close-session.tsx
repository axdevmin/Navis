import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useMutation } from "relay-hooks";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import * as Button from "../../button";
import { Input } from "../../input";
import { Modal, ModalDialogSize } from "../../modal";
import { useErrorToast } from "../../hooks/use-error-toast";
import { useSessionRecorder } from "../session-recorder/session-recorder-context";
import { formatDay } from "./dates";
import { closeSession_CloseMutation } from "./__generated__/closeSession_CloseMutation.graphql";

const CloseMutation = graphql`
  mutation closeSession_CloseMutation($input: SessionCloseInput!) {
    sessionClose(input: $input) {
      id
    }
  }
`;

/** Terminer la séance : la ranger, et en ouvrir une nouvelle, vide. */
export const CloseSession = (props: {
  title: string;
  onClosed: () => void;
  close: () => void;
}): React.ReactElement => {
  const recorder = useSessionRecorder();
  const [closeSession] = useMutation<closeSession_CloseMutation>(CloseMutation);
  const showError = useErrorToast();
  const [title, setTitle] = React.useState(
    props.title.trim() || `Séance du ${formatDay(new Date(), false)}`
  );
  const [isClosing, setIsClosing] = React.useState(false);

  return (
    <Modal onClickOutside={props.close} onPressEscape={props.close}>
      <Modal.Dialog
        size={ModalDialogSize.SMALL}
        onSubmit={(ev) => {
          ev.preventDefault();
          if (isClosing) return;
          setIsClosing(true);
          closeSession({ variables: { input: { title } } }).then(
            props.onClosed,
            (error) => {
              setIsClosing(false);
              showError("La séance n'a pas été rangée.")(error);
            }
          );
        }}
      >
        <Modal.Header>
          <Modal.Heading3>Terminer la séance</Modal.Heading3>
        </Modal.Header>
        <Modal.Body>
          <Field>
            Titre
            <Input
              autoFocus
              value={title}
              maxLength={200}
              onChange={(ev) => setTitle(ev.target.value)}
              onFocus={(ev) => ev.target.select()}
            />
          </Field>
          <p>
            Ses cartes, ses notes et ses enregistrements seront à relire dans
            les séances passées. La suivante commence vide.
          </p>
          <p>Vos cartes restent dans l'état où elles sont.</p>
          {recorder.phase !== "idle" ? (
            <Warning>
              L'enregistrement en cours est rattaché à cette séance. Il continue
              jusqu'à ce que vous l'arrêtiez.
            </Warning>
          ) : null}
        </Modal.Body>
        <Modal.Footer>
          <Modal.Actions>
            <Modal.ActionGroup>
              <Button.Tertiary type="button" onClick={props.close}>
                Annuler
              </Button.Tertiary>
              <Button.Primary type="submit" disabled={isClosing}>
                Terminer la séance
              </Button.Primary>
            </Modal.ActionGroup>
          </Modal.Actions>
        </Modal.Footer>
      </Modal.Dialog>
    </Modal>
  );
};

const Field = styled.label`
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 16px;
  font-size: 13px;
  color: ${ds.colors.textSecondary};

  & ~ p + p {
    margin-top: 8px;
  }
`;

const Warning = styled.p`
  margin-top: 16px !important;
  color: ${ds.colors.accent};
`;
