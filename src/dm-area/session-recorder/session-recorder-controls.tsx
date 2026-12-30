import * as React from "react";
import styled from "@emotion/styled/macro";
import { useToast } from "@chakra-ui/react";
import * as Icon from "../../feather-icons";
import * as Button from "../../button";
import { controlBase, floatingSurface } from "../../ui";
import { ds } from "../../design-system";
import { useOnClickOutside } from "../../hooks/use-on-click-outside";
import { useConfirmationDialog } from "../../hooks/use-confirmation-dialog";
import { useAccessToken } from "../../hooks/use-access-token";
import { useIntegrations } from "../../hooks/use-integrations";
import { PlayerViewCapture } from "./player-view-capture";
import {
  RecordingCapture,
  SessionRecording,
  useSessionRecorder,
} from "./session-recorder-context";

/** Déclenchés par la palette de commandes. */
export const OPEN_SESSION_RECORDER_EVENT = "navis:open-session-recorder";
export const CAPTURE_SESSION_EVENT = "navis:capture-session";

const formatDuration = (totalSeconds: number): string => {
  const seconds = Math.floor(totalSeconds);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${Math.floor(seconds / 3600)}:${pad(
    Math.floor(seconds / 60) % 60
  )}:${pad(seconds % 60)}`;
};

const formatDate = (date: string): string =>
  new Date(`${date}T12:00:00`).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

export const SessionRecorderControls = (): React.ReactElement => {
  const recorder = useSessionRecorder();
  const token = useAccessToken() ?? "";
  const showToast = useToast();
  const [isOpen, setIsOpen] = React.useState(false);
  const [confirmDialogNode, showDialog] = useConfirmationDialog();
  /** Instant de la séance au moment du clic, tant que la capture se prépare. */
  const [captureOffset, setCaptureOffset] = React.useState<number | null>(null);

  const isActive =
    recorder.phase === "recording" || recorder.phase === "paused";

  const close = () => {
    if (!isOpen) return;
    setIsOpen(false);
    recorder.releaseMicrophone();
  };
  const ref = React.useRef<HTMLDivElement>(null);
  useOnClickOutside(ref, close);

  const open = () => {
    setIsOpen(true);
    recorder.openMicrophone();
  };

  const notify = (status: "success" | "error", title: string) =>
    showToast({ title, status, duration: 4000, isClosable: true });

  /** Exécute une action et affiche son erreur éventuelle. */
  const run = (action: () => Promise<unknown>) => {
    action().catch((error) => {
      console.error(error);
      notify("error", error?.message ?? "Une erreur est survenue.");
    });
  };

  const capture = () => {
    if (!isActive) {
      notify("error", "Démarrez l'enregistrement pour ajouter des captures.");
      return;
    }
    if (captureOffset === null) {
      setCaptureOffset(recorder.elapsedSeconds);
    }
  };

  const handlersRef = React.useRef({ open, close, capture });
  React.useEffect(() => {
    handlersRef.current = { open, close, capture };
  });
  React.useEffect(() => {
    if (!isOpen) return;
    const listener = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") handlersRef.current.close();
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [isOpen]);
  React.useEffect(() => {
    const onOpen = () => handlersRef.current.open();
    const onCapture = () => handlersRef.current.capture();
    window.addEventListener(OPEN_SESSION_RECORDER_EVENT, onOpen);
    window.addEventListener(CAPTURE_SESSION_EVENT, onCapture);
    return () => {
      window.removeEventListener(OPEN_SESSION_RECORDER_EVENT, onOpen);
      window.removeEventListener(CAPTURE_SESSION_EVENT, onCapture);
    };
  }, []);

  const alert =
    recorder.phase !== "recording"
      ? null
      : recorder.microphoneStatus === "lost"
      ? {
          label: "Micro débranché",
          title: "Rebranchez le micro : l'enregistrement reprendra tout seul",
        }
      : recorder.microphoneStatus === "muted"
      ? {
          label: "Micro coupé",
          title:
            "Aucun son ne vient du micro. Appuyez sur son bouton mute pour le rouvrir",
        }
      : null;

  return (
    <Container ref={ref}>
      {alert ? (
        <MuteAlert role="alert" title={alert.title}>
          <Icon.MicOff boxSize="16px" />
          <span>{alert.label}</span>
        </MuteAlert>
      ) : null}
      <BarButton
        onClick={() => (isOpen ? close() : open())}
        aria-expanded={isOpen}
        aria-label="Enregistrement de la séance"
        title="Enregistrement de la séance"
        data-idle={isActive ? undefined : ""}
        data-alert={alert ? "" : undefined}
      >
        {recorder.phase === "idle" || recorder.phase === "starting" ? (
          <Icon.Mic boxSize="16px" />
        ) : (
          <>
            <RecordDot isPaused={recorder.phase !== "recording"} />
            <AlertIcon>
              <Icon.MicOff boxSize="16px" />
            </AlertIcon>
            <Time>{formatDuration(recorder.elapsedSeconds)}</Time>
            {recorder.phase === "paused" ? <BarLabel>En pause</BarLabel> : null}
          </>
        )}
      </BarButton>
      {isActive ? (
        <BarButton
          onClick={capture}
          disabled={captureOffset !== null}
          title="Capturer ce que voient les joueurs, pour le résumé de séance"
          aria-label="Capturer la vue des joueurs"
          data-capture
        >
          <Icon.Camera boxSize="16px" />
          <BarLabel>
            {captureOffset !== null ? "Capture…" : "Capturer"}
          </BarLabel>
        </BarButton>
      ) : null}
      {captureOffset !== null ? (
        <PlayerViewCapture
          token={token}
          onCapture={({ image, mapTitle }) =>
            run(async () => {
              try {
                await recorder.addCapture(image, {
                  caption: mapTitle,
                  offsetSeconds: captureOffset,
                });
                notify("success", "Capture ajoutée à la séance");
              } finally {
                setCaptureOffset(null);
              }
            })
          }
          onError={(message) => {
            setCaptureOffset(null);
            notify("error", message);
          }}
        />
      ) : null}
      {isOpen ? (
        <Panel
          onKeyDown={(ev) => {
            // les raccourcis de la carte ne valent pas ici, sauf Échap
            if (ev.key !== "Escape") ev.stopPropagation();
          }}
        >
          <RecorderSection
            run={run}
            onCapture={capture}
            isCapturing={captureOffset !== null}
          />
          <RecordingList run={run} showDialog={showDialog} />
        </Panel>
      ) : null}
      {confirmDialogNode}
    </Container>
  );
};

type Run = (action: () => Promise<unknown>) => void;

const RecorderSection = ({
  run,
  onCapture,
  isCapturing,
}: {
  run: Run;
  onCapture: () => void;
  isCapturing: boolean;
}): React.ReactElement => {
  const recorder = useSessionRecorder();
  const { phase } = recorder;
  const isIdle = phase === "idle" || phase === "starting";

  return (
    <Section>
      <Field>
        <span>Micro</span>
        <Select
          value={recorder.microphoneId ?? ""}
          onChange={(ev) => recorder.selectMicrophone(ev.target.value)}
          disabled={recorder.microphones.length === 0}
        >
          {recorder.microphones.length === 0 ? (
            <option value="">Aucun micro détecté</option>
          ) : null}
          {recorder.microphones.map((device) => (
            <option key={device.deviceId} value={device.deviceId}>
              {device.label}
            </option>
          ))}
        </Select>
      </Field>
      <LevelMeter />
      {recorder.microphoneError ? (
        <Message tone="danger" role="alert">
          {recorder.microphoneError}{" "}
          <LinkButton
            onClick={() => run(async () => recorder.openMicrophone())}
          >
            Réessayer
          </LinkButton>
        </Message>
      ) : recorder.microphoneStatus === "muted" ? (
        <Message tone="danger">
          Micro coupé : aucun son n'arrive. Appuyez sur son bouton mute.
        </Message>
      ) : recorder.microphoneStatus === "lost" ? (
        <Message tone="danger">
          Micro débranché. Rebranchez-le ou choisissez-en un autre.
        </Message>
      ) : null}
      {recorder.isUploadStalled ? (
        <Message tone="warning">
          Connexion perdue : le son est gardé ici et partira à son retour. Ne
          fermez pas cet onglet.
        </Message>
      ) : null}
      {recorder.hasLostAudio ? (
        <Message tone="danger" role="alert">
          Le serveur a refusé une partie du son. Arrêtez puis reprenez
          l'enregistrement.
        </Message>
      ) : null}
      {isIdle ? (
        <Button.Primary
          fullWidth
          disabled={phase === "starting"}
          onClick={() => run(() => recorder.start())}
        >
          {phase === "starting" ? "Démarrage…" : "Démarrer l'enregistrement"}
        </Button.Primary>
      ) : phase === "stopping" ? (
        <Button.Secondary fullWidth disabled>
          Envoi des dernières secondes…
        </Button.Secondary>
      ) : (
        <>
          <ButtonRow>
            {phase === "recording" ? (
              <Button.Secondary fullWidth onClick={recorder.pause}>
                <Icon.Pause boxSize="14px" />
                <span>Pause</span>
              </Button.Secondary>
            ) : (
              <Button.Primary fullWidth onClick={recorder.resume}>
                <Icon.Play boxSize="14px" />
                <span>Reprendre</span>
              </Button.Primary>
            )}
            <Button.Secondary fullWidth onClick={() => run(recorder.stop)}>
              <Icon.Square boxSize="14px" />
              <span>Terminer</span>
            </Button.Secondary>
          </ButtonRow>
          <Button.Secondary
            fullWidth
            disabled={isCapturing}
            onClick={onCapture}
          >
            <Icon.Camera boxSize="14px" />
            <span>
              {isCapturing
                ? "Capture en cours…"
                : "Capturer la vue des joueurs"}
            </span>
          </Button.Secondary>
        </>
      )}
    </Section>
  );
};

/** Niveau du micro, dessiné hors de React : il change dix fois par seconde. */
const LevelMeter = (): React.ReactElement => {
  const { getLevel } = useSessionRecorder();
  const getLevelRef = React.useRef(getLevel);
  React.useEffect(() => {
    getLevelRef.current = getLevel;
  });
  const barRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const timer = window.setInterval(() => {
      if (!barRef.current) return;
      // de −60 dB (vide) à 0 dB (plein)
      const decibels = 20 * Math.log10(Math.max(getLevelRef.current(), 1e-5));
      const ratio = Math.min(1, Math.max(0, (decibels + 60) / 60));
      barRef.current.style.transform = `scaleX(${ratio})`;
    }, 100);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <MeterTrack title="Niveau du micro : il doit bouger quand on parle">
      <MeterBar ref={barRef} />
    </MeterTrack>
  );
};

const RecordingList = (props: {
  run: Run;
  showDialog: ReturnType<typeof useConfirmationDialog>[1];
}): React.ReactElement | null => {
  const { recordings } = useSessionRecorder();
  const integrations = useIntegrations();
  if (recordings.length === 0) {
    return null;
  }
  return (
    <List>
      {integrations.hasCloud ? null : (
        <ItemMeta>
          Gardés dans Navis. Pour les envoyer dans votre Nextcloud, reliez-le
          dans « Réglages de la table ».
        </ItemMeta>
      )}
      {recordings.map((recording) => (
        <RecordingItem
          key={recording.id}
          recording={recording}
          {...integrations}
          {...props}
        />
      ))}
    </List>
  );
};

const RecordingItem = ({
  recording,
  hasCloud,
  hasWiki,
  run,
  showDialog,
}: {
  recording: SessionRecording;
  hasCloud: boolean;
  hasWiki: boolean;
  run: Run;
  showDialog: ReturnType<typeof useConfirmationDialog>[1];
}): React.ReactElement => {
  const recorder = useSessionRecorder();
  const isCurrent = recorder.activeId === recording.id;
  const isLocked =
    recording.status === "publishing" || recording.status === "published";
  const captureCount = recording.captures.length;

  const status = isCurrent
    ? "En cours"
    : recording.status === "publishing"
    ? "Envoi…"
    : recording.status === "published"
    ? "Publiée"
    : recording.status === "error"
    ? "Échec de l'envoi"
    : recording.status === "recording"
    ? "Interrompue"
    : hasCloud
    ? "À publier"
    : "Terminée";

  return (
    <Item>
      <ItemHeader>
        <ItemTitle>{formatDate(recording.date)}</ItemTitle>
        <ItemStatus
          tone={
            recording.status === "error"
              ? "danger"
              : recording.status === "published"
              ? "success"
              : "neutral"
          }
        >
          {status}
        </ItemStatus>
      </ItemHeader>
      <ItemMeta>
        {formatDuration(
          isCurrent ? recorder.elapsedSeconds : recording.durationSeconds
        )}
        {captureCount > 0
          ? ` · ${captureCount} capture${captureCount > 1 ? "s" : ""}`
          : ""}
      </ItemMeta>
      {recording.status === "error" && recording.error ? (
        <Message tone="danger">{recording.error}</Message>
      ) : null}
      {recording.status === "published" ? (
        <ItemMeta>
          Déposée dans Nextcloud.
          {hasWiki
            ? " La transcription et les résumés suivent dans le wiki."
            : ""}
        </ItemMeta>
      ) : null}
      {captureCount > 0 && !isLocked ? (
        <CaptureGrid>
          {recording.captures.map((capture) => (
            <CaptureItem
              key={capture.id}
              recordingId={recording.id}
              capture={capture}
              run={run}
            />
          ))}
        </CaptureGrid>
      ) : null}
      {!isCurrent && recording.status !== "publishing" ? (
        <ItemActions>
          {!isLocked ? (
            <>
              {hasCloud ? (
                <Button.Primary
                  small
                  onClick={() =>
                    showDialog({
                      header: "Publier la séance",
                      body: `La séance du ${formatDate(
                        recording.date
                      )} (${formatDuration(
                        recording.durationSeconds
                      )}) sera envoyée dans votre Nextcloud${
                        hasWiki ? ", transcrite puis résumée dans le wiki" : ""
                      }. Elle ne pourra plus être modifiée ici.`,
                      confirmButtonText: "Publier",
                      onConfirm: () =>
                        run(() => recorder.publish(recording.id)),
                    })
                  }
                >
                  {recording.status === "error" ? "Réessayer" : "Publier"}
                </Button.Primary>
              ) : null}
              <Button.Tertiary
                small
                disabled={recorder.phase !== "idle"}
                title="Poursuivre cette séance dans le même enregistrement"
                onClick={() => run(() => recorder.start(recording.id))}
              >
                Poursuivre
              </Button.Tertiary>
            </>
          ) : null}
          <Button.Tertiary
            small
            danger
            onClick={() =>
              showDialog({
                header: "Supprimer l'enregistrement",
                body: isLocked
                  ? "La copie gardée dans Navis sera supprimée. Celle de votre cloud n'est pas touchée."
                  : "Le son et les captures n'ont pas été publiés : ils seront définitivement perdus.",
                confirmButtonText: "Supprimer",
                onConfirm: () => run(() => recorder.remove(recording.id)),
              })
            }
          >
            Supprimer
          </Button.Tertiary>
        </ItemActions>
      ) : null}
    </Item>
  );
};

const CaptureItem = ({
  recordingId,
  capture,
  run,
}: {
  recordingId: string;
  capture: RecordingCapture;
  run: Run;
}): React.ReactElement => {
  const { loadCapture, updateCapture, removeCapture } = useSessionRecorder();
  const [url, setUrl] = React.useState<string | null>(null);
  const [caption, setCaption] = React.useState(capture.caption);

  React.useEffect(() => {
    let isDisposed = false;
    let objectUrl: string | null = null;
    loadCapture(recordingId, capture.id)
      .then((blob) => {
        if (isDisposed) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(console.error);
    return () => {
      isDisposed = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordingId, capture.id]);

  return (
    <CaptureCard>
      {url ? <img src={url} alt={caption} /> : <div />}
      <CaptureRemove
        onClick={() => run(() => removeCapture(recordingId, capture.id))}
        title="Retirer cette capture"
        aria-label="Retirer cette capture"
      >
        <Icon.X boxSize="12px" />
      </CaptureRemove>
      <CaptureCaption
        value={caption}
        maxLength={200}
        placeholder="Légende"
        aria-label="Légende de la capture"
        onChange={(ev) => setCaption(ev.target.value)}
        onBlur={() => {
          if (caption !== capture.caption) {
            run(() => updateCapture(recordingId, capture.id, caption));
          }
        }}
      />
    </CaptureCard>
  );
};

const Container = styled.div`
  position: relative;
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: 2px;

  /* sur téléphone, le panneau s'aligne sur la barre entière */
  @media (max-width: 480px) {
    position: static;
  }
`;

const BarButton = styled.button`
  ${controlBase}
  min-width: 32px;
  justify-content: center;
  padding: 0 8px;

  /* sur téléphone : on le lance par le menu « … », et son panneau capture */
  @media (max-width: 480px) {
    padding: 0;

    &[data-idle],
    &[data-capture] {
      display: none;
    }

    /* pas la place d'une alerte en toutes lettres : le bouton la porte */
    &[data-alert] {
      background: ${ds.colors.danger};
      color: #fff;
    }
  }
`;

const BarLabel = styled.span`
  @media (max-width: 1240px) {
    display: none;
  }
`;

const Time = styled.span`
  color: ${ds.colors.textPrimary};
  font-variant-numeric: tabular-nums;

  @media (max-width: 480px) {
    display: none;
  }
`;

const RecordDot = styled.span<{ isPaused: boolean }>`
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: ${(p) => (p.isPaused ? "transparent" : ds.colors.danger)};
  box-shadow: inset 0 0 0 2px
    ${(p) => (p.isPaused ? ds.colors.textMuted : ds.colors.danger)};

  @media (max-width: 480px) {
    [data-alert] > & {
      display: none;
    }
  }
`;

const AlertIcon = styled.span`
  display: none;

  @media (max-width: 480px) {
    [data-alert] > & {
      display: inline-flex;
    }
  }
`;

const MuteAlert = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 10px;
  border-radius: ${ds.radii.md};
  background: ${ds.colors.danger};
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;

  /* encore lue à voix haute, sans prendre de place */
  @media (max-width: 480px) {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    overflow: hidden;
    clip-path: inset(50%);
  }
`;

const Panel = styled.div`
  ${floatingSurface}
  position: absolute;
  top: calc(100% + 12px);
  right: 0;
  width: 340px;
  max-width: calc(100vw - 24px);
  max-height: calc(100vh - 160px);
  overflow-y: auto;
  z-index: 100;

  @media (max-width: 480px) {
    left: 12px;
    right: auto;
  }
`;

const Section = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
`;

const Field = styled.label`
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 13px;
  color: ${ds.colors.textSecondary};
`;

const Select = styled.select`
  flex: 1;
  min-width: 0;
  height: 32px;
  padding: 0 8px;
  border-radius: ${ds.radii.md};
  border: 1px solid ${ds.colors.borderStrong};
  background: ${ds.colors.surfaceHover};
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 13px;
  text-overflow: ellipsis;
`;

const MeterTrack = styled.div`
  height: 4px;
  border-radius: 2px;
  overflow: hidden;
  background: ${ds.colors.selected};
`;

const MeterBar = styled.div`
  height: 100%;
  background: ${ds.colors.success};
  transform: scaleX(0);
  transform-origin: left;
  transition: transform 0.1s linear;
`;

const Message = styled.div<{ tone: "danger" | "warning" }>`
  font-size: 12px;
  line-height: 1.5;
  color: ${(p) => (p.tone === "danger" ? ds.colors.danger : ds.colors.warning)};
`;

const LinkButton = styled.button`
  padding: 0;
  border: none;
  background: none;
  color: ${ds.colors.textPrimary};
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
`;

const ButtonRow = styled.div`
  display: flex;
  gap: 8px;
`;

const List = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 12px;
  border-top: 1px solid ${ds.colors.border};
`;

const Item = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
`;

const ItemHeader = styled.div`
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
`;

const ItemTitle = styled.div`
  font-size: 13px;
  font-weight: 600;
`;

const ItemStatus = styled.div<{ tone: "danger" | "success" | "neutral" }>`
  font-size: 12px;
  white-space: nowrap;
  color: ${(p) =>
    p.tone === "danger"
      ? ds.colors.danger
      : p.tone === "success"
      ? ds.colors.success
      : ds.colors.textSecondary};
`;

const ItemMeta = styled.div`
  font-size: 12px;
  line-height: 1.5;
  color: ${ds.colors.textSecondary};
  font-variant-numeric: tabular-nums;
`;

const ItemActions = styled.div`
  display: flex;
  gap: 4px;
`;

const CaptureGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
`;

const CaptureCard = styled.div`
  position: relative;
  min-width: 0;

  > img,
  > div {
    display: block;
    width: 100%;
    aspect-ratio: 16 / 9;
    object-fit: cover;
    border-radius: ${ds.radii.sm};
    background: ${ds.colors.surfaceActive};
  }
`;

const CaptureRemove = styled.button`
  position: absolute;
  top: 4px;
  right: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: ${ds.radii.sm};
  background: ${ds.colors.glass};
  color: ${ds.colors.textPrimary};
  cursor: pointer;
`;

const CaptureCaption = styled.input`
  width: 100%;
  height: 26px;
  padding: 0 4px;
  border: none;
  background: transparent;
  color: ${ds.colors.textSecondary};
  font-family: ${ds.font.sans};
  font-size: 12px;

  &:focus {
    color: ${ds.colors.textPrimary};
  }
`;
