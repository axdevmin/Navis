import * as React from "react";
import * as ReactDOM from "react-dom";
import graphql from "babel-plugin-relay/macro";
import { ReactRelayContext } from "relay-hooks";
import { useLiveQuery } from "../hooks/use-live-query";
import styled from "@emotion/styled/macro";
import { ds } from "../design-system";
import { controlBase, floatingSurface, MOD_KEY } from "../ui";
import * as Icon from "../feather-icons";
import { IsDungeonMasterContext } from "../is-dungeon-master-context";
import { LazyLoadedMapView } from "../lazy-loaded-map-view";
import { usePersistedState } from "../hooks/use-persisted-state";
import { useOnClickOutside } from "../hooks/use-on-click-outside";
import { useWindowDimensions } from "../hooks/use-window-dimensions";
import { PlayerConnection } from "./player-connection";
import { PresenceDetails, usePresence } from "./dm-presence";
import {
  describeAudience,
  getPlayersStatus,
  PlayersStatus,
  ShownMap,
  SyncMode,
} from "./players-status";
import type { SharedWithPlayers } from "../splash-share-image";
import { WikiText } from "../wiki-text";
import { playersScreen_ActiveMapQuery } from "./__generated__/playersScreen_ActiveMapQuery.graphql";

const ActiveMapQuery = graphql`
  query playersScreen_ActiveMapQuery @live {
    activeMap {
      id
      ...mapView_MapFragment
    }
  }
`;

/** Ce que les joueurs ont sous les yeux, en direct. */
const LivePlayersMap = () => {
  const { data } = useLiveQuery<playersScreen_ActiveMapQuery>(ActiveMapQuery);
  const activeMap = data?.activeMap;
  if (!activeMap) return null;
  return (
    <React.Suspense fallback={null}>
      <LazyLoadedMapView
        key={activeMap.id}
        map={activeMap}
        activeTool={null}
        sharedContexts={[ReactRelayContext, IsDungeonMasterContext]}
        fogOpacity={1}
      />
    </React.Suspense>
  );
};

/** Ce que le MJ montre par-dessus la carte, en réduction. */
const SharedOverlay = (props: {
  shared: SharedWithPlayers;
  isLarge?: boolean;
}) => (
  <Overlay>
    {props.shared.imageUrl ? (
      <img src={props.shared.imageUrl} alt="" />
    ) : (
      <OverlayText isLarge={props.isLarge === true}>
        <strong>{props.shared.title}</strong>
        <WikiText markdown={props.shared.text ?? ""} />
      </OverlayText>
    )}
  </Overlay>
);

/** En dessous de cette place, la vignette mangerait la barre du haut. */
const MIN_WIDTH_FOR_THUMBNAIL = 900;

const usePinnedState = () =>
  usePersistedState<boolean>("dmPlayersPreviewPinned", {
    encode: (value) => (value ? "pinned" : ""),
    decode: (value) => value === "pinned",
  });

/** Garde le rendu en direct, quel que soit le cadre qui le montre. */
const LiveFrame = ({ node }: { node: HTMLElement }) => {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    ref.current!.appendChild(node);
  }, [node]);
  return <Fill ref={ref} />;
};

const ACTIONS = {
  send: { short: "Envoyer", long: "Envoyer aux joueurs" },
  project: { short: "Projeter", long: "Projeter cette carte" },
};

/** Tout ce qui concerne ce que voient les joueurs, dans la barre du haut. */
export const PlayersScreen = (props: {
  password: string;
  shown: ShownMap;
  /** null : inconnu, la page vient de s'ouvrir. */
  hasUnsentFog: boolean | null;
  isSending: boolean;
  /** Image ou texte montré par-dessus la carte. */
  shared: SharedWithPlayers | null;
  syncMode: SyncMode;
  changeSyncMode: (mode: SyncMode) => void;
  /** null : la carte du MJ est cachée, il n'y a rien à envoyer d'ici. */
  send: (() => void) | null;
  stop: () => void;
  /** Là où épingler l'aperçu, sur la carte du MJ. */
  pinHost: HTMLElement | null;
}): React.ReactElement => {
  const { shared } = props;
  const presence = usePresence();
  const [isPinned, setIsPinned] = usePinnedState();
  const [isOpen, setIsOpen] = React.useState(false);
  const [isEnlarged, setIsEnlarged] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);
  useOnClickOutside(containerRef, () => setIsOpen(false));
  React.useEffect(() => {
    if (!isOpen) return;
    const listener = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setIsOpen(false);
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [isOpen]);

  const { width } = useWindowDimensions();
  const hasPreview = props.shown !== "none" || shared !== null;
  // sur un téléphone, il cacherait la moitié de la carte
  const pinHost = width > 720 ? props.pinHost : null;
  const isPinShown = isPinned && hasPreview && pinHost !== null;
  // épinglé sur la carte, l'aperçu en dit plus que la vignette
  const hasThumbnail =
    hasPreview && !isPinShown && width >= MIN_WIDTH_FOR_THUMBNAIL;
  // une seule carte est dessinée : elle va au plus grand des cadres ouverts
  const place = isEnlarged
    ? "large"
    : isPinShown
    ? "pin"
    : isOpen && hasPreview
    ? "popup"
    : hasThumbnail
    ? "thumbnail"
    : null;
  const [node] = React.useState(() => {
    const element = document.createElement("div");
    element.style.cssText = "position: absolute; inset: 0;";
    return element;
  });
  const hasLiveMap = place !== null && props.shown !== "none";
  const renderLiveMap = (frame: typeof place) =>
    place === frame && hasLiveMap ? <LiveFrame node={node} /> : null;

  const status = getPlayersStatus({
    shown: props.shown,
    hasUnsentFog: props.hasUnsentFog,
    syncMode: props.syncMode,
    sharedTitle: shared?.title ?? null,
    audience: presence
      ? describeAudience(presence.boards, presence.players.length)
      : null,
  });
  const action = props.send && status.action ? ACTIONS[status.action] : null;
  const enlargeButton = (
    <PreviewButton
      type="button"
      title="Agrandir"
      aria-label="Agrandir l'écran des joueurs"
      onClick={() => {
        setIsOpen(false);
        setIsEnlarged(true);
      }}
    >
      <Icon.Maximize boxSize="14px" />
    </PreviewButton>
  );

  return (
    <Container ref={containerRef}>
      {shared || action ? (
        <Actions>
          {shared ? (
            <BarButton
              type="button"
              onClick={shared.dismiss}
              title={`Retirer « ${shared.title} » de l'écran des joueurs`}
              aria-label="Retirer ce qui est montré aux joueurs"
            >
              <Icon.X boxSize="16px" />
              <span>Retirer</span>
            </BarButton>
          ) : null}
          {action && props.send ? (
            <BarButton
              type="button"
              isPrimary
              onClick={props.send}
              disabled={props.isSending}
              title={`${action.long} (${MOD_KEY} S)`}
              aria-label={action.long}
            >
              <Icon.Send boxSize="16px" />
              <span>{props.isSending ? "Envoi…" : action.short}</span>
            </BarButton>
          ) : null}
        </Actions>
      ) : null}
      <Trigger
        type="button"
        aria-expanded={isOpen}
        aria-label={`Écran des joueurs : ${status.label}`}
        title={status.sentence}
        onClick={() => setIsOpen((value) => !value)}
      >
        {hasThumbnail ? (
          <Thumbnail>
            {renderLiveMap("thumbnail") ?? <Icon.Eye boxSize="16px" />}
            {shared ? (
              shared.imageUrl ? (
                <img src={shared.imageUrl} alt="" />
              ) : (
                <span>
                  <Icon.FileText boxSize="16px" />
                </span>
              )
            ) : null}
          </Thumbnail>
        ) : (
          <Icon.Eye boxSize="18px" />
        )}
        <TriggerText hasAction={action !== null || shared !== null}>
          <strong>Écran des joueurs</strong>
          <span role="status">
            <Dot tone={status.tone} />
            <span>{status.label}</span>
          </span>
        </TriggerText>
        <Dot tone={status.tone} data-alone />
      </Trigger>
      {isOpen ? (
        <Popup role="dialog" aria-label="Écran des joueurs">
          {hasPreview && !isPinShown ? (
            <Preview>
              {renderLiveMap("popup")}
              {shared ? <SharedOverlay shared={shared} /> : null}
              <PreviewButtons>
                {pinHost ? (
                  <PreviewButton
                    type="button"
                    title="Garder l'aperçu sur la carte"
                    aria-label="Garder l'aperçu sur la carte"
                    onClick={() => {
                      setIsPinned(true);
                      setIsOpen(false);
                    }}
                  >
                    <Icon.Pin boxSize="14px" />
                  </PreviewButton>
                ) : null}
                {enlargeButton}
              </PreviewButtons>
            </Preview>
          ) : null}
          <Section>
            <Line>
              <Status>
                <Dot tone={status.tone} />
                {status.sentence}
              </Status>
              {status.isUncertain && props.send ? (
                <SmallButton
                  type="button"
                  onClick={props.send}
                  disabled={props.isSending}
                  title={`Envoyer le brouillard (${MOD_KEY} S)`}
                >
                  <Icon.Send boxSize="14px" />
                  Envoyer
                </SmallButton>
              ) : null}
            </Line>
            <Line>
              <span>Envoi du brouillard</span>
              <Switch role="radiogroup" aria-label="Envoi du brouillard">
                {(
                  [
                    [
                      "direct",
                      "Direct",
                      "Chaque modification du brouillard part aussitôt chez les joueurs",
                    ],
                    [
                      "manual",
                      "Manuel",
                      "Le brouillard ne part que lorsque vous cliquez sur Envoyer",
                    ],
                  ] as const
                ).map(([mode, label, title]) => (
                  <SwitchOption
                    key={mode}
                    type="button"
                    role="radio"
                    aria-checked={props.syncMode === mode}
                    title={title}
                    onClick={() => props.changeSyncMode(mode)}
                  >
                    {label}
                  </SwitchOption>
                ))}
              </Switch>
            </Line>
          </Section>
          {presence ? (
            <Section>
              <PresenceDetails presence={presence} />
            </Section>
          ) : null}
          {props.shown !== "none" ? (
            <Section>
              <StopButton
                type="button"
                onClick={props.stop}
                title="Les joueurs ne verront plus de carte"
              >
                <Icon.Pause boxSize="14px" />
                Ne plus rien montrer
              </StopButton>
            </Section>
          ) : null}
        </Popup>
      ) : null}
      {isPinShown && pinHost
        ? ReactDOM.createPortal(
            <Pinned aria-label="Aperçu de l'écran des joueurs">
              <Preview>
                {renderLiveMap("pin")}
                {shared ? <SharedOverlay shared={shared} /> : null}
                <PreviewButtons>
                  {enlargeButton}
                  <PreviewButton
                    type="button"
                    title="Retirer l'aperçu de la carte"
                    aria-label="Retirer l'aperçu de la carte"
                    onClick={() => setIsPinned(false)}
                  >
                    <Icon.X boxSize="14px" />
                  </PreviewButton>
                </PreviewButtons>
              </Preview>
            </Pinned>,
            pinHost
          )
        : null}
      {isEnlarged ? (
        <Enlarged title="Écran des joueurs" close={() => setIsEnlarged(false)}>
          {renderLiveMap("large")}
          {shared ? <SharedOverlay shared={shared} isLarge /> : null}
        </Enlarged>
      ) : null}
      {hasLiveMap
        ? ReactDOM.createPortal(
            <PlayerConnection password={props.password}>
              <LivePlayersMap />
            </PlayerConnection>,
            node
          )
        : null}
    </Container>
  );
};

/** Carte vue par les joueurs, en grand. */
export const Enlarged = (props: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}): React.ReactElement => {
  const closeRef = React.useRef(props.close);
  closeRef.current = props.close;
  React.useEffect(() => {
    const listener = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") closeRef.current();
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  return ReactDOM.createPortal(
    <Backdrop role="dialog" aria-label={props.title}>
      <EnlargedHeader>
        <span>{props.title}</span>
        <CloseButton autoFocus type="button" onClick={props.close}>
          <Icon.X boxSize="16px" />
          Fermer
        </CloseButton>
      </EnlargedHeader>
      <EnlargedBody>{props.children}</EnlargedBody>
    </Backdrop>,
    document.body
  );
};

const Container = styled.div`
  position: relative;
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 6px;

  /* le panneau s'aligne alors sur la barre entière */
  @media (max-width: 720px) {
    position: static;
  }
`;

const Actions = styled.div`
  display: flex;
  gap: 6px;

  /* plus de place en haut : sous le pouce, au-dessus de la barre de son */
  @media (max-width: 720px) {
    position: fixed;
    right: 12px;
    bottom: calc(var(--sound-bar-height, 0px) + 12px);

    /* ce qui s'ouvre couvre alors toute la carte */
    [data-dock] &,
    body:has([data-toolbar-popup="menu"], #sound-sheet) & {
      display: none;
    }
  }
`;

const BarButton = styled.button<{ isPrimary?: boolean }>`
  ${controlBase}
  height: 36px;
  padding: 0 14px;
  background: ${(p) =>
    p.isPrimary ? ds.colors.accent : ds.colors.surfaceActive};
  color: ${(p) => (p.isPrimary ? ds.colors.onAccent : ds.colors.textPrimary)};
  font-weight: 600;

  &:hover {
    background: ${(p) =>
      p.isPrimary ? ds.colors.accentHover : ds.colors.surfaceActive};
    color: ${(p) => (p.isPrimary ? ds.colors.onAccent : ds.colors.textPrimary)};
  }

  &:disabled {
    opacity: 0.6;
    cursor: progress;
  }

  @media (max-width: 820px) {
    width: 40px;
    height: 40px;
    justify-content: center;
    padding: 0;

    > span {
      display: none;
    }
  }

  @media (max-width: 720px) {
    width: 46px;
    height: 46px;
    box-shadow: ${ds.shadows.lg};
  }
`;

const Trigger = styled.button`
  ${controlBase}
  position: relative;
  gap: 10px;
  height: 44px;
  padding: 0 10px 0 6px;
  text-align: left;

  &[aria-expanded="true"] {
    background: ${ds.colors.selected};
  }

  /* la pastille seule ne sert que là où le texte n'a pas la place */
  > [data-alone] {
    display: none;
  }

  @media (max-width: 1000px) {
    min-width: 40px;
    justify-content: center;
    padding: 0 6px;

    > [data-alone] {
      position: absolute;
      top: 7px;
      right: 4px;
      display: block;
      box-shadow: 0 0 0 2px ${ds.colors.surface};
    }
  }
`;

const Thumbnail = styled.span`
  position: relative;
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 60px;
  height: 34px;
  overflow: hidden;
  border-radius: ${ds.radii.sm};
  background: #000;
  color: ${ds.colors.textSecondary};
  pointer-events: none;
  --animation-toggle-visibility: hidden;

  > img,
  > span {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  > span {
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(0, 0, 0, 0.7);
    color: ${ds.colors.accent};
  }
`;

const TriggerText = styled.span<{ hasAction: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 2px;
  line-height: 1.3;

  > strong {
    color: ${ds.colors.textPrimary};
    font-weight: 600;
  }

  > span {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    font-weight: 400;
  }

  > span > span:last-of-type {
    max-width: 176px;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  @media (max-width: 1240px) {
    > strong {
      display: none;
    }

    /* le bouton d'à côté dit déjà ce qu'il y a à faire */
    ${(p) => (p.hasAction ? "display: none;" : "")}
  }

  @media (max-width: 1000px) {
    display: none;
  }
`;

const Popup = styled.div`
  ${floatingSurface}
  position: absolute;
  top: calc(100% + 10px);
  right: 0;
  z-index: 100;
  width: 380px;
  max-width: calc(100vw - 24px);
  max-height: calc(100vh - 80px);
  overflow: hidden auto;
  background: ${ds.colors.surface};

  @media (max-width: 720px) {
    top: calc(100% + 8px);
    right: 12px;
  }
`;

const Pinned = styled.section`
  ${floatingSurface}
  position: absolute;
  right: calc(12px + var(--dock-width, 0px));
  bottom: calc(var(--sound-bar-height, 0px) + 12px);
  z-index: ${ds.zIndex.toolbar};
  width: 288px;
  max-width: calc(100% - 24px);
  overflow: hidden;
`;

const Fill = styled.div`
  position: absolute;
  inset: 0;
`;

const PreviewButtons = styled.div`
  position: absolute;
  top: 8px;
  right: 8px;
  display: flex;
  gap: 4px;
  pointer-events: auto;
`;

const PreviewButton = styled.button`
  ${controlBase}
  justify-content: center;
  width: 32px;
  padding: 0;
  background: ${ds.colors.glass};
  color: ${ds.colors.textPrimary};

  &:hover {
    background: ${ds.colors.surfaceActive};
  }
`;

const Preview = styled.div`
  position: relative;
  aspect-ratio: 16 / 9;
  background: #000;
  /* on regarde, on ne touche pas */
  pointer-events: none;
  --animation-toggle-visibility: hidden;
`;

const Overlay = styled.div`
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 3%;
  /* la carte se devine derrière, comme chez les joueurs */
  background: rgba(0, 0, 0, 0.7);

  > img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    border-radius: ${ds.radii.sm};
  }
`;

const OverlayText = styled.div<{ isLarge: boolean }>`
  width: ${(p) => (p.isLarge ? "min(900px, 100%)" : "100%")};
  max-height: 100%;
  overflow: hidden;
  padding: 4%;
  border-radius: ${ds.radii.md};
  background: ${ds.colors.surface};
  color: ${ds.colors.textPrimary};
  font-size: ${(p) => (p.isLarge ? "20px" : "11px")};
  line-height: 1.45;

  > strong {
    display: block;
    margin-bottom: 0.4em;
    color: ${ds.colors.accent};
    font-size: 1.2em;
    font-weight: 600;
  }
`;

const Section = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  font-size: 13px;

  & + & {
    border-top: 1px solid ${ds.colors.border};
  }
`;

const Line = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 32px;
`;

const Status = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  color: ${ds.colors.textPrimary};
`;

const Dot = styled.span<{ tone: PlayersStatus["tone"] }>`
  flex-shrink: 0;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: ${(p) =>
    p.tone === "live"
      ? ds.colors.success
      : p.tone === "shared"
      ? ds.colors.accent
      : p.tone === "warning"
      ? ds.colors.warning
      : ds.colors.textMuted};
`;

const SmallButton = styled.button`
  ${controlBase}
  flex-shrink: 0;
  background: ${ds.colors.hover};
  color: ${ds.colors.textPrimary};
`;

const Switch = styled.div`
  display: inline-flex;
  padding: 2px;
  gap: 2px;
  border-radius: ${ds.radii.md};
  background: rgba(255, 255, 255, 0.05);
`;

const SwitchOption = styled.button`
  ${controlBase}
  height: 26px;
  padding: 0 10px;
  border-radius: ${ds.radii.sm};
  font-size: 12px;

  &[aria-checked="true"] {
    background: ${ds.colors.selected};
    color: ${ds.colors.textPrimary};
  }
`;

const StopButton = styled.button`
  ${controlBase}
  justify-content: center;
  width: 100%;
  height: 36px;
  background: ${ds.colors.hover};
  color: ${ds.colors.textPrimary};
`;

const Backdrop = styled.div`
  position: fixed;
  inset: 0;
  z-index: ${ds.zIndex.modal};
  display: flex;
  flex-direction: column;
  background: ${ds.colors.bg};
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
`;

const EnlargedHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 56px;
  padding: 0 12px 0 20px;
  font-size: 14px;
  font-weight: 600;
`;

const CloseButton = styled.button`
  ${controlBase}
  height: 36px;
`;

const EnlargedBody = styled.div`
  position: relative;
  flex: 1;
  min-height: 0;
  pointer-events: none;
  --animation-toggle-visibility: hidden;
`;
