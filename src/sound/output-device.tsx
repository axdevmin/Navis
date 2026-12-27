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
 * Haut-parleurs, casque ou enceinte Bluetooth de cet ordinateur. Les
 * navigateurs ne donnent les noms qu'après une autorisation « micro ».
 */
export const OutputDevice = (): React.ReactElement => {
  const { deviceId, deviceLabel } = localSound.use();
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
          ? "Le son sort sur la sortie habituelle de l'ordinateur. Pour choisir une autre enceinte, ouvrez Navis dans Chrome ou Edge."
          : "Pour choisir l'enceinte, Navis doit être ouvert en https."}
      </Hint>
    );
  }

  const isPlugged = devices.some(({ id }) => id === deviceId);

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
          Choisir une autre enceinte
        </Ask>
      ) : (
        <Select
          aria-label="Enceinte de cet ordinateur"
          value={isPlugged ? deviceId : ""}
          onChange={(ev) => {
            const id = ev.target.value;
            updateLocalSound({
              deviceId: id,
              deviceLabel:
                devices.find((device) => device.id === id)?.label ?? "",
            });
          }}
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
      {deviceId && devices.length > 0 && !isPlugged ? (
        <Hint role="status">
          « {deviceLabel || "L'enceinte choisie"} » n'est pas branchée. En
          attendant, le son sort sur la sortie habituelle.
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
