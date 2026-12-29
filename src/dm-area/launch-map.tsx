import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useMutation } from "relay-hooks";
import styled from "@emotion/styled/macro";
import { useToast } from "@chakra-ui/react";
import { ds } from "../design-system";
import * as Icon from "../feather-icons";
import * as Button from "../button";
import { usePersistedState } from "../hooks/use-persisted-state";
import { useSessionRecorder } from "./session-recorder/session-recorder-context";
import { OPEN_SESSION_RECORDER_EVENT } from "./session-recorder/session-recorder-controls";
import { launchMap_LaunchMutation } from "./__generated__/launchMap_LaunchMutation.graphql";

const LaunchMutation = graphql`
  mutation launchMap_LaunchMutation($input: MapLaunchInput!) {
    mapLaunch(input: $input)
  }
`;

/**
 * Jouer sans rien préparer : la carte part à l'écran des joueurs et, si le MJ
 * le veut, l'enregistrement audio démarre avec elle.
 */
export const LaunchMap = (props: {
  mapId: string;
  onLaunched: (mapId: string) => void;
}): React.ReactElement => {
  const recorder = useSessionRecorder();
  const showToast = useToast();
  const [launch] = useMutation<launchMap_LaunchMutation>(LaunchMutation);
  const [isLaunching, setIsLaunching] = React.useState(false);
  const [withAudio, setWithAudio] = usePersistedState<boolean>(
    "dmLaunchWithAudio",
    { encode: String, decode: (value) => value === "true" }
  );
  const isRecorderIdle = recorder.phase === "idle";

  const run = async () => {
    setIsLaunching(true);
    try {
      await launch({ variables: { input: { mapId: props.mapId } } });
    } catch (error) {
      console.error(error);
      setIsLaunching(false);
      showToast({
        title: "La carte n'a pas pu être lancée. Vérifiez la connexion.",
        status: "error",
        duration: 5000,
        isClosable: true,
        position: "top",
      });
      return;
    }
    props.onLaunched(props.mapId);
    if (!withAudio || !isRecorderIdle) return;
    // la carte est lancée même si le micro ne répond pas : le panneau de
    // l'enregistreur s'ouvre alors pour dire pourquoi
    const isRecording = await recorder.start().catch((error) => {
      console.error(error);
      return false;
    });
    if (!isRecording) {
      window.dispatchEvent(new Event(OPEN_SESSION_RECORDER_EVENT));
      showToast({
        title: "Carte lancée, mais le son n'est pas enregistré.",
        status: "warning",
        duration: 6000,
        isClosable: true,
        position: "top",
      });
    }
  };

  return (
    <Container>
      {isRecorderIdle ? (
        <AudioChoice>
          <input
            type="checkbox"
            checked={withAudio}
            onChange={(ev) => setWithAudio(ev.target.checked)}
          />
          Enregistrer l'audio
        </AudioChoice>
      ) : (
        <AudioChoice as="span">L'enregistrement continue</AudioChoice>
      )}
      <Button.Primary big type="button" disabled={isLaunching} onClick={run}>
        <Icon.Play boxSize="16px" />
        <span>{isLaunching ? "Projection…" : "Projeter cette carte"}</span>
      </Button.Primary>
    </Container>
  );
};

const Container = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 14px;
`;

const AudioChoice = styled.label`
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  font-family: ${ds.font.sans};
  font-size: 13px;
  color: ${ds.colors.textSecondary};
  cursor: pointer;

  > input {
    width: 16px;
    height: 16px;
    margin: 0;
    accent-color: ${ds.colors.accent};
  }
`;
