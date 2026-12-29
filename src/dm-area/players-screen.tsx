import * as React from "react";
import * as ReactDOM from "react-dom";
import graphql from "babel-plugin-relay/macro";
import { ReactRelayContext } from "relay-hooks";
import { useLiveQuery } from "../hooks/use-live-query";
import styled from "@emotion/styled/macro";
import { ds } from "../design-system";
import { controlBase, floatingSurface, Kbd } from "../ui";
import * as Icon from "../feather-icons";
import { IsDungeonMasterContext } from "../is-dungeon-master-context";
import { LazyLoadedMapView } from "../lazy-loaded-map-view";
import { usePersistedState } from "../hooks/use-persisted-state";
import { useWindowDimensions } from "../hooks/use-window-dimensions";
import { DOCK_WIDTH } from "./dm-dock";
import { PlayerConnection } from "./player-connection";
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

/**
 * Comment le brouillard arrive chez les joueurs :
 *  - "direct" : chaque modification est envoyée aussitôt (si la carte est
 *    projetée) ;
 *  - "manual" : rien ne part tant que le MJ n'a pas cliqué sur « Envoyer ».
 * Tokens visibles, météo, combat et dés sont toujours en direct.
 */
export type SyncMode = "direct" | "manual";

/** En dessous de cette place, l'aperçu mangerait la carte. */
const MIN_WIDTH_FOR_PREVIEW = 900;
/** En dessous, il toucherait les onglets du panneau de droite. */
const MIN_HEIGHT_FOR_PREVIEW = 740;

const usePreviewState = () =>
  usePersistedState<"show" | "hidden">("dmPlayersPreview", {
    encode: (value) => value,
    decode: (value) => (value === "hidden" ? "hidden" : "show"),
  });

/** Tout ce qui concerne ce que voient les joueurs, au même endroit. */
export const PlayersScreen = (props: {
  password: string;
  isDockOpen: boolean;
  /** Les joueurs voient : cette carte, une autre, ou aucune. */
  shown: "this" | "other" | "none";
  /** null : inconnu, la page vient de s'ouvrir. */
  hasUnsentFog: boolean | null;
  isSending: boolean;
  /** Image ou texte montré par-dessus la carte. */
  shared: SharedWithPlayers | null;
  syncMode: SyncMode;
  changeSyncMode: (mode: SyncMode) => void;
  send: () => void;
  stop: () => void;
}): React.ReactElement => {
  const [previewState, setPreviewState] = usePreviewState();
  const [isEnlarged, setIsEnlarged] = React.useState(false);
  const { shared } = props;
  const { width, height } = useWindowDimensions();
  const canPreview =
    width - (props.isDockOpen ? DOCK_WIDTH : 0) >= MIN_WIDTH_FOR_PREVIEW &&
    height >= MIN_HEIGHT_FOR_PREVIEW &&
    (props.shown !== "none" || shared !== null);
  const isPreviewShown = canPreview && previewState === "show";

  const isUpToDate =
    props.shown === "this" &&
    (props.hasUnsentFog === false ||
      (props.syncMode === "direct" && props.hasUnsentFog !== true));

  const status =
    props.shown === "none"
      ? "Les joueurs ne voient aucune carte."
      : props.shown === "other"
      ? "Les joueurs voient une autre carte."
      : props.hasUnsentFog === true
      ? "Brouillard modifié, pas encore envoyé."
      : isUpToDate
      ? "Les joueurs voient la même chose que vous."
      : "Les joueurs voient cette carte.";

  return (
    <Card aria-label="Écran des joueurs">
      <Header>
        <Icon.Eye boxSize="16px" />
        <span>Écran des joueurs</span>
        {isPreviewShown ? (
          <IconButton
            type="button"
            title="Agrandir"
            aria-label="Agrandir l'écran des joueurs"
            onClick={() => setIsEnlarged(true)}
          >
            <Icon.Maximize boxSize="14px" />
          </IconButton>
        ) : null}
        {canPreview ? (
          <IconButton
            type="button"
            title={isPreviewShown ? "Replier l'aperçu" : "Voir l'aperçu"}
            aria-label={isPreviewShown ? "Replier l'aperçu" : "Voir l'aperçu"}
            aria-expanded={isPreviewShown}
            onClick={() => setPreviewState(isPreviewShown ? "hidden" : "show")}
          >
            {isPreviewShown ? (
              <Icon.ChevronDown boxSize="16px" />
            ) : (
              <Icon.ChevronUp boxSize="16px" />
            )}
          </IconButton>
        ) : null}
      </Header>
      {isPreviewShown ? (
        <Preview>
          {isEnlarged ? null : (
            <PlayerConnection password={props.password}>
              <LivePlayersMap />
            </PlayerConnection>
          )}
          {shared ? <SharedOverlay shared={shared} /> : null}
        </Preview>
      ) : null}
      <Footer>
        {shared ? (
          <SharedRow role="status">
            {isPreviewShown ? null : shared.imageUrl ? (
              <img src={shared.imageUrl} alt="" />
            ) : (
              <Icon.FileText boxSize="16px" />
            )}
            <div>
              <strong>{shared.title}</strong>
              <span>Par-dessus la carte des joueurs</span>
            </div>
            <button type="button" onClick={shared.dismiss}>
              Retirer
            </button>
          </SharedRow>
        ) : null}
        {/* « ils voient cette carte » serait faux : elle est recouverte */}
        {shared && props.shown === "this" && !props.hasUnsentFog ? null : (
          <Status role="status">
            <Dot
              tone={
                props.shown === "none"
                  ? "off"
                  : isUpToDate
                  ? "live"
                  : props.shown === "other" || props.hasUnsentFog
                  ? "warning"
                  : "live"
              }
            />
            {status}
          </Status>
        )}
        {isUpToDate ? null : (
          <SendButton
            type="button"
            onClick={props.send}
            disabled={props.isSending}
          >
            <Icon.Send boxSize="16px" />
            {props.isSending
              ? "Envoi…"
              : props.shown === "this"
              ? "Envoyer aux joueurs"
              : "Projeter cette carte"}
            <Kbd keys={["mod", "S"]} onAccent />
          </SendButton>
        )}
        <Row>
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
          {props.shown !== "none" ? (
            <StopButton
              type="button"
              onClick={props.stop}
              title="Les joueurs ne verront plus de carte"
            >
              <Icon.Pause boxSize="14px" />
              Arrêter
            </StopButton>
          ) : null}
        </Row>
      </Footer>
      {isEnlarged ? (
        <Enlarged title="Écran des joueurs" close={() => setIsEnlarged(false)}>
          <PlayerConnection password={props.password}>
            <LivePlayersMap />
          </PlayerConnection>
          {shared ? <SharedOverlay shared={shared} isLarge /> : null}
        </Enlarged>
      ) : null}
    </Card>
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

const Card = styled.section`
  ${floatingSurface}
  position: absolute;
  right: calc(12px + var(--dock-width, 0px));
  bottom: calc(var(--sound-bar-height, 0px) + 12px);
  z-index: ${ds.zIndex.toolbar};
  width: 288px;
  max-width: calc(100% - 24px);
  overflow: hidden;
`;

const Header = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 0 6px 0 12px;
  font-size: 13px;
  font-weight: 600;

  > span {
    flex: 1;
  }
`;

const IconButton = styled.button`
  ${controlBase}
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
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

const SharedRow = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;

  > img {
    flex-shrink: 0;
    width: 48px;
    height: 34px;
    object-fit: cover;
    border-radius: ${ds.radii.sm};
  }

  > div {
    flex: 1;
    min-width: 0;
  }

  strong,
  span {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  strong {
    color: ${ds.colors.accent};
    font-size: 13px;
    font-weight: 600;
  }

  span {
    color: ${ds.colors.textSecondary};
    font-size: 12px;
  }

  > button {
    ${controlBase}
    flex-shrink: 0;
    height: 30px;
    background: ${ds.colors.hover};
    color: ${ds.colors.textPrimary};
  }
`;

const Footer = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 10px 12px 12px;
`;

const Status = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: ${ds.colors.textSecondary};
`;

const Dot = styled.span<{ tone: "live" | "warning" | "off" }>`
  flex-shrink: 0;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: ${(p) =>
    p.tone === "live"
      ? ds.colors.success
      : p.tone === "warning"
      ? ds.colors.warning
      : ds.colors.textMuted};
`;

const SendButton = styled.button`
  ${controlBase}
  height: 40px;
  justify-content: center;
  background: ${ds.colors.accent};
  color: ${ds.colors.onAccent};
  font-weight: 600;

  &:hover {
    background: ${ds.colors.accentHover};
    color: ${ds.colors.onAccent};
  }

  &:disabled {
    opacity: 0.6;
    cursor: progress;
  }
`;

const Row = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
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
  height: 30px;
  font-size: 12px;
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
