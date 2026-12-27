import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "../design-system";
import { controlBase } from "../ui";
import * as Icon from "../feather-icons";
import { SoundEngine } from "./sound-engine";
import { localSound, updateLocalSound } from "./local-sound";

type Device = { id: string; label: string };

const listDevices = async (): Promise<Array<Device>> =>
  (await navigator.mediaDevices.enumerateDevices())
    .filter(
      ({ kind, deviceId, label }) =>
        kind === "audiooutput" && deviceId !== "" && label !== ""
    )
    .map(({ deviceId, label }) => ({ id: deviceId, label }));

/**
 * Enceinte ou casque de cet ordinateur, pour les sons joués par Navis. Les
 * navigateurs ne donnent les noms qu'après une autorisation « micro ».
 */
export const OutputDevice = (): React.ReactElement => {
  const { deviceId } = localSound.use();
  const [devices, setDevices] = React.useState<Array<Device>>([]);
  const [error, setError] = React.useState<string | null>(null);
  const isSupported =
    SoundEngine.canPickOutput() && navigator.mediaDevices !== undefined;

  React.useEffect(() => {
    if (!isSupported) return;
    const refresh = () => {
      listDevices().then(setDevices).catch(console.error);
    };
    refresh();
    navigator.mediaDevices.addEventListener("devicechange", refresh);
    return () =>
      navigator.mediaDevices.removeEventListener("devicechange", refresh);
  }, [isSupported]);

  if (!isSupported) {
    return (
      <Hint>
        {window.isSecureContext
          ? "Ce navigateur ne permet pas de choisir l'enceinte. Chrome et Edge le permettent."
          : "Pour choisir l'enceinte, Navis doit être ouvert en https."}
      </Hint>
    );
  }

  const askNames = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // seule l'autorisation compte : rien n'est écouté
      stream.getTracks().forEach((track) => track.stop());
      setDevices(await listDevices());
    } catch (err) {
      console.error(err);
      setError(
        "Sans l'autorisation du micro, le navigateur cache le nom des enceintes."
      );
    }
  };

  return (
    <Container>
      {devices.length === 0 ? (
        <Ask type="button" onClick={askNames}>
          <Icon.Volume boxSize="15px" />
          Choisir l'enceinte
        </Ask>
      ) : (
        <Select
          aria-label="Enceinte de cet ordinateur"
          value={devices.some(({ id }) => id === deviceId) ? deviceId : ""}
          onChange={(ev) => updateLocalSound({ deviceId: ev.target.value })}
        >
          <option value="">Sortie habituelle de l'ordinateur</option>
          {devices
            .filter(({ id }) => id !== "default")
            .map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
        </Select>
      )}
      {error ? <Hint role="alert">{error}</Hint> : null}
      {deviceId ? (
        <Hint>
          YouTube sort toujours sur la sortie habituelle de l'ordinateur.
        </Hint>
      ) : null}
    </Container>
  );
};

const Container = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
`;

const Ask = styled.button`
  ${controlBase}
  justify-content: center;
  background: ${ds.colors.hover};
`;

const Select = styled.select`
  width: 100%;
  height: 32px;
  padding: 0 8px;
  border: 1px solid ${ds.colors.borderStrong};
  border-radius: ${ds.radii.md};
  background: ${ds.colors.surfaceHover};
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 13px;
`;

const Hint = styled.p`
  margin: 0;
  color: ${ds.colors.textSecondary};
  font-size: 12px;
  line-height: 1.45;
`;
