import * as React from "react";
import { Socket as IOSocket } from "socket.io-client";
import { createEnvironment } from "./relay-environment";
import { RelayEnvironmentProvider, useMutation } from "relay-hooks";
import graphql from "babel-plugin-relay/macro";
import { authenticatedAppShell_BoardConnectMutation } from "./__generated__/authenticatedAppShell_BoardConnectMutation.graphql";
import { useStaticRef } from "./hooks/use-static-ref";
import { ConnectionLostScreen, SplashScreen } from "./splash-screen";
import { ChatToggleButton } from "./chat-toggle-button";
import { Chat } from "./chat";
import { useChatSoundsAndUnreadCount } from "./chat/chat";
import { useLogInMutation } from "./chat/log-in-mutation";
import { createPortal } from "react-dom";
import styled from "@emotion/styled/macro";
import { openCommandPalette } from "./dm-area/command-palette";
import { SoundSettingsProvider } from "./sound-settings";
import { animated, useSpring } from "react-spring";
import type { SpringValue } from "react-spring";
import { useWindowDimensions } from "./hooks/use-window-dimensions";
import { SplashShareImage, SplashShareText } from "./splash-share-image";
import { usePersistedState } from "./hooks/use-persisted-state";
import { ds } from "./design-system";
import { floatingSurface } from "./ui";
import { getTableSlug } from "./public-url";

const useShowChatState = () =>
  usePersistedState<"show" | "hidden">("chat.state", {
    encode: (value) => value,
    decode: (value) => {
      if (
        typeof value !== "string" ||
        ["show", "hidden"].includes(value) === false
      ) {
        return "hidden";
      }
      return value as "show" | "hidden";
    },
  });

const useShowDiceRollNotesState = () =>
  usePersistedState<"show" | "hidden">("chat.showDiceRollNotes", {
    encode: (value) => value,
    decode: (value) => {
      if (
        typeof value !== "string" ||
        ["show", "hidden"].includes(value) === false
      ) {
        return "hidden";
      }
      return value as "show" | "hidden";
    },
  });

const Container = styled.div`
  display: flex;
  height: 100%;
  position: relative;
  overflow: hidden;
  /* « hidden » laisse le navigateur défiler vers le chat rangé hors écran */
  overflow: clip;
  background: ${ds.colors.bg};
`;

const IconContainer = styled(animated.div)`
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px;
  pointer-events: none;
`;

const Aside = styled.div<{ width: number }>`
  height: 100%;
  width: ${(p) => p.width}px;
  border-left: 1px solid ${ds.colors.border};
  pointer-events: all;
  background: ${ds.colors.surface};
  display: flex;
  flex-direction: column;
  overflow: hidden;
`;

const CHAT_WIDTH = 360;
const CHAT_BUTTONS_WIDTH = 70;
/** En dessous, le chat recouvre l'interface au lieu de la décaler. */
const MIN_CONTENT_WIDTH = 640;

const useChatWidth = () => {
  const windowDimensions = useWindowDimensions();
  let chatWidth = CHAT_WIDTH;
  if (chatWidth + CHAT_BUTTONS_WIDTH > windowDimensions.width) {
    chatWidth = windowDimensions.width - CHAT_BUTTONS_WIDTH;
  }
  return chatWidth;
};

const BoardConnectMutation = graphql`
  mutation authenticatedAppShell_BoardConnectMutation {
    boardConnect
  }
`;

/** Ouvre et ferme le chat depuis l'interface d'un joueur ou du MJ. */
export const ChatToggleContext = React.createContext<{
  isOpen: boolean;
  hasUnreadMessages: boolean;
  toggle: () => void;
  /** Le chat lui-même : le MJ l'affiche dans son panneau de droite. */
  renderChat: () => React.ReactNode;
}>({
  isOpen: false,
  hasUnreadMessages: false,
  toggle: () => undefined,
  renderChat: () => null,
});

type RenderGate = (enter: () => void) => React.ReactNode;

const AuthenticatedAppShellRenderer: React.FC<{
  /** Écran de plateau : ni chat, ni nom, il n'est pas à la table. */
  isMapOnly: boolean;
  renderGate?: RenderGate | null;
  /** Augmente à chaque reconnexion au serveur. */
  sessionCount: number;
}> = ({ isMapOnly, sessionCount, renderGate, children }) => {
  const role = useViewerRole();
  const isDM = role === "DM";

  const [chatState, setShowChatState] = useShowChatState();
  const [diceRollNotesState, setDiceRollNotesState] =
    useShowDiceRollNotesState();

  const toggleShowDiceRollNotes = React.useCallback(() => {
    setDiceRollNotesState((state) => (state === "show" ? "hidden" : "show"));
  }, []);

  const [isLoggedIn, logIn] = useLogInMutation(isDM);
  const [boardConnect] =
    useMutation<authenticatedAppShell_BoardConnectMutation>(
      BoardConnectMutation
    );
  // rien n'est annoncé à la table tant que la personne n'a pas dit qui elle est
  const [isGateOpen, setIsGateOpen] = React.useState(!renderGate);
  const isReady = isMapOnly || isLoggedIn;

  const [hasUnreadMessages, resetUnreadMessages] = useChatSoundsAndUnreadCount(
    chatState,
    isReady
  );

  // Dernière session dans laquelle le chat nous connaît : après une coupure, il
  // est rechargé pour récupérer les messages manqués.
  const [chatSession, setChatSession] = React.useState(sessionCount);
  React.useEffect(() => {
    if (isMapOnly) {
      boardConnect({ variables: {} });
      return;
    }
    if (!isGateOpen) return;
    let isCurrent = true;
    logIn()
      .then(() => {
        if (isCurrent) setChatSession(sessionCount);
      })
      .catch(console.error);
    return () => {
      isCurrent = false;
    };
  }, [logIn, boardConnect, isMapOnly, isGateOpen, sessionCount]);

  React.useEffect(() => {
    if (!isLoggedIn || !isDM) return;

    const listener = (ev: KeyboardEvent) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.shiftKey && ev.keyCode === 70) {
        ev.preventDefault();
        openCommandPalette();
      }
    };

    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [isLoggedIn, isDM]);

  const chatWidth = useChatWidth();

  const { width: windowWidth } = useWindowDimensions();
  // place que les panneaux flottants laissent au chat quand il est ouvert
  const chatOffset =
    isMapOnly === false &&
    isDM === false &&
    chatState === "show" &&
    windowWidth - chatWidth >= MIN_CONTENT_WIDTH
      ? chatWidth
      : 0;

  const chatPosition = useSpring({
    x: chatState === "hidden" ? chatWidth : 0,
    config: { tension: 280, friction: 30 },
  });

  const chatPositionContextValue = React.useMemo(() => {
    return {
      width: chatWidth,
      x: chatPosition.x,
    };
  }, [chatWidth, chatPosition.x]);

  const isChatOpen = chatState === "show";
  const toggleChat = () => {
    resetUnreadMessages();
    setShowChatState((state) => (state === "show" ? "hidden" : "show"));
  };
  const chatToggle = React.useMemo(
    () => ({
      isOpen: isChatOpen,
      hasUnreadMessages,
      toggle: toggleChat,
      renderChat: () => (
        <Chat
          key={chatSession}
          toggleShowDiceRollNotes={toggleShowDiceRollNotes}
        />
      ),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isChatOpen, hasUnreadMessages, chatSession]
  );

  if (!isGateOpen && renderGate) {
    return <>{renderGate(() => setIsGateOpen(true))}</>;
  }
  if (!isReady) {
    return <SplashScreen />;
  }

  return (
    <ChatPositionContext.Provider value={chatPositionContextValue}>
      <Container
        style={{ "--chat-offset": `${chatOffset}px` } as React.CSSProperties}
      >
        <div style={{ flex: 1, position: "relative", overflow: "hidden" }}>
          <ChatToggleContext.Provider value={chatToggle}>
            {children}
          </ChatToggleContext.Provider>
        </div>
        {/* le MJ, lui, en voit un rappel dans « Écran des joueurs » */}
        {isDM ? null : (
          <>
            <SplashShareImage />
            <SplashShareText />
          </>
        )}
        {isMapOnly === false && isDM === false ? (
          <React.Fragment>
            <animated.div
              style={{
                display: "flex",
                position: "absolute",
                right: 0,
                // au-dessus de l'ordre du tour
                zIndex: ds.zIndex.aside + 2,
                height: "100%",
                transform: chatPosition.x.to(
                  (value) => `translateX(${value}px)`
                ),
                // fermé, le chat ne doit pas recevoir le focus du clavier
                visibility: chatPosition.x.to((value) =>
                  value >= chatWidth - 0.5 ? "hidden" : "visible"
                ),
                pointerEvents: "none",
              }}
            >
              <IconContainer>
                {/* fermé, le chat s'ouvre depuis la barre du joueur */}
                {isChatOpen ? (
                  <ChatToggleButton
                    hasUnreadMessages={hasUnreadMessages}
                    onClick={toggleChat}
                  />
                ) : null}
              </IconContainer>
              <Aside width={chatWidth}>{chatToggle.renderChat()}</Aside>
            </animated.div>
          </React.Fragment>
        ) : null}
      </Container>
      {isMapOnly === false ? (
        <React.Fragment>
          {diceRollNotesState === "show" ? (
            <React.Suspense fallback={null}>
              <DiceRollNotes close={toggleShowDiceRollNotes} />
            </React.Suspense>
          ) : null}
        </React.Fragment>
      ) : null}
    </ChatPositionContext.Provider>
  );
};

export const ChatPositionContext = React.createContext<{
  width: number;
  x: SpringValue<number>;
} | null>(null);

const DiceRollNotes = React.lazy(() =>
  import("./chat/dice-roll-notes").then((mod) => ({
    default: mod.DiceRollNotes,
  }))
);

type ConnectionMode =
  | "connected"
  | "authenticated"
  | "connecting"
  | "disconnected";

/**
 * Pendant une coupure, la carte reste visible mais ne réagit plus : une
 * modification faite maintenant n'arriverait pas au serveur.
 */
const ReconnectingOverlay = (): React.ReactElement => {
  React.useEffect(() => {
    const blockKey = (ev: KeyboardEvent) => {
      ev.stopImmediatePropagation();
      // les raccourcis du navigateur (recharger la page…) restent utilisables
      if (!ev.metaKey && !ev.ctrlKey && !/^F\d+$/.test(ev.key)) {
        ev.preventDefault();
      }
    };
    window.addEventListener("keydown", blockKey, true);
    return () => window.removeEventListener("keydown", blockKey, true);
  }, []);

  return createPortal(
    <ReconnectingBackdrop>
      <ReconnectingBanner role="status">
        Connexion perdue. Reconnexion…
      </ReconnectingBanner>
    </ReconnectingBackdrop>,
    document.body
  );
};

const ReconnectingBackdrop = styled.div`
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding: 72px 16px 0;
  cursor: progress;
`;

const ReconnectingBanner = styled.div`
  ${floatingSurface}
  padding: 10px 16px;
  border-color: ${ds.colors.warning};
  font-size: 13px;
  font-weight: 500;
`;

export type AuthenticatedRole = "DM" | "Player";

const RoleContext = React.createContext<AuthenticatedRole>("Player");

export const useViewerRole = (): AuthenticatedRole =>
  React.useContext(RoleContext);

export const AuthenticatedAppShell: React.FC<{
  socket: IOSocket;
  token: string;
  /** Le serveur refuse ce jeton ; `true` s'il était bon malgré tout. */
  onRefused: () => Promise<boolean>;
  isMapOnly: boolean;
  role: AuthenticatedRole;
  /** Écran à passer avant d'entrer (choix du personnage). */
  renderGate?: RenderGate | null;
}> = ({ socket, token, onRefused, isMapOnly, role, renderGate, children }) => {
  const relayEnvironment = useStaticRef(() => createEnvironment(socket));
  const [connectionMode, setConnectionMode] =
    React.useState<ConnectionMode>("connecting");
  const [sessionCount, setSessionCount] = React.useState(0);

  React.useEffect(() => {
    let isCurrent = true;
    const authenticate = () => {
      socket.emit("authenticate", {
        table: getTableSlug(),
        token,
        desiredRole: role === "DM" ? "admin" : "user",
      });
    };
    const onConnect = () => {
      setConnectionMode("connected");
      authenticate();
    };
    const onAuthenticated = () => {
      setConnectionMode("authenticated");
      setSessionCount((count) => count + 1);
    };
    const onDisconnect = () => setConnectionMode("disconnected");
    const onUnauthorized = async () => {
      const isAccepted = await onRefused();
      // avec un nouveau jeton, l'effet suivant s'en charge
      if (!isAccepted || !isCurrent) return;
      if (socket.connected) authenticate();
      else if (!socket.active) socket.connect();
    };

    // Toujours retirer ces écouteurs un par un : le client GraphQL écoute les
    // mêmes événements pour reprendre ses requêtes après une coupure.
    socket.on("connect", onConnect);
    socket.on("authenticated", onAuthenticated);
    socket.on("disconnect", onDisconnect);
    socket.on("connect_error", onDisconnect);
    socket.on("unauthorized", onUnauthorized);

    if (socket.connected) {
      authenticate();
    } else if (!socket.active) {
      // coupée par le serveur (mot de passe changé), elle ne revient pas seule
      socket.connect();
    }

    return () => {
      isCurrent = false;
      socket.off("connect", onConnect);
      socket.off("authenticated", onAuthenticated);
      socket.off("disconnect", onDisconnect);
      socket.off("connect_error", onDisconnect);
      socket.off("unauthorized", onUnauthorized);
    };
  }, [socket, token, onRefused, role]);

  // Écran d'attente seulement avant la toute première connexion : ensuite, une
  // coupure laisse la carte affichée sous un bandeau.
  if (sessionCount === 0) {
    return connectionMode === "disconnected" ? (
      <ConnectionLostScreen />
    ) : (
      <SplashScreen />
    );
  }

  return (
    <RelayEnvironmentProvider environment={relayEnvironment}>
      <RoleContext.Provider value={role}>
        <SoundSettingsProvider>
          <AuthenticatedAppShellRenderer
            isMapOnly={isMapOnly}
            sessionCount={sessionCount}
            renderGate={renderGate}
          >
            {children}
          </AuthenticatedAppShellRenderer>
          {connectionMode !== "authenticated" ? <ReconnectingOverlay /> : null}
        </SoundSettingsProvider>
      </RoleContext.Provider>
    </RelayEnvironmentProvider>
  );
};
