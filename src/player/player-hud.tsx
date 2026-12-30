import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useFragment, useMutation } from "relay-hooks";
import styled from "@emotion/styled/macro";
import { useToast } from "@chakra-ui/react";
import { ofGameMaster } from "../game-master";
import { goToTables } from "../table-exits";
import { ds } from "../design-system";
import { controlBase, floatingSurface } from "../ui";
import { buildTableUrl } from "../public-url";
import * as Icon from "../feather-icons";
import * as userSession from "../chat/user-session";
import {
  useChangeCharacterMutation,
  useChangeNameMutation,
} from "../chat/change-name-mutation";
import { ChatToggleContext } from "../authenticated-app-shell";
import { CombatStrip, Portrait, useCombatLayout } from "../combat-strip";
import { DicePicker } from "../dice-picker";
import { HitPointsBar } from "../hit-points";
import { useOnClickOutside } from "../hooks/use-on-click-outside";
import { usePersistedState } from "../hooks/use-persisted-state";
import type { MapControlInterface } from "../map-view";
import { getTurnMessage, isSameCharacter } from "./character";
import { InitiativePrompt } from "./initiative-prompt";
import { JoinScreen } from "./join-screen";
import { HeardLine } from "../sound/heard-line";
import { SoundBoundary } from "../sound/sound-boundary";
import { localSound, updateLocalSound } from "../sound/local-sound";
import { VolumeSlider } from "../sound/volume-slider";
import { playerHud_MapFragment$key } from "./__generated__/playerHud_MapFragment.graphql";
import { playerHud_EndMyTurnMutation } from "./__generated__/playerHud_EndMyTurnMutation.graphql";

const PlayerHudMapFragment = graphql`
  fragment playerHud_MapFragment on Map {
    id
    tokens {
      id
      label
      x
      y
      color
      tokenType
      imageUrl
      hp
      hpMax
      tokenImage {
        id
        url
      }
    }
    combat {
      isActive
      currentParticipantId
      isWaitingInitiative
      participants {
        id
        name
        faction
        initiative
        groupId
        isInitiativePending
        tokenId
        color
        imageUrl
        isDown
        hp
        hpMax
      }
    }
    ...combatStrip_MapFragment
  }
`;

const EndMyTurnMutation = graphql`
  mutation playerHud_EndMyTurnMutation($input: CombatEndMyTurnInput!) {
    combatEndMyTurn(input: $input) {
      updatedMap {
        id
        combat {
          round
          currentParticipantId
        }
      }
    }
  }
`;

const Top = styled.div`
  position: absolute;
  top: 12px;
  left: 12px;
  right: calc(12px + var(--chat-offset, 0px));
  z-index: ${ds.zIndex.aside};
  display: flex;
  justify-content: center;
  pointer-events: none;

  &[data-layout="list"] {
    bottom: 12px;
    justify-content: flex-end;
    align-items: center;

    /* au-dessus de la barre du bas */
    @media (max-width: 560px) {
      bottom: 220px;
      align-items: flex-start;
    }

    /* téléphone couché : la barre est à droite */
    @media (max-height: 500px) and (orientation: landscape) {
      justify-content: flex-start;
      align-items: flex-start;
    }
  }
`;

const Sheet = styled.div`
  position: absolute;
  bottom: 16px;
  left: calc((100% - var(--chat-offset, 0px)) / 2);
  z-index: ${ds.zIndex.aside};
  width: 440px;
  max-width: calc(100% - 24px);
  transform: translateX(-50%);

  @media (max-width: 560px) {
    left: 0;
    bottom: 0;
    width: 100%;
    max-width: none;
    transform: none;
  }

  /* téléphone couché : sur le côté, pour laisser la carte visible */
  @media (max-height: 500px) and (orientation: landscape) {
    left: auto;
    right: 8px;
    bottom: 8px;
    width: 236px;
    transform: none;
  }
`;

const Surface = styled.div`
  ${floatingSurface}
  overflow: hidden;

  @media (max-width: 560px) {
    border-width: 1px 0 0;
    border-radius: ${ds.radii.lg} ${ds.radii.lg} 0 0;
    padding-bottom: env(safe-area-inset-bottom, 0px);
  }
`;

const MyTurn = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
  background: ${ds.colors.accent};
  color: ${ds.colors.onAccent};
  font-size: 20px;
  font-weight: 700;
  letter-spacing: -0.01em;

  @media (max-height: 500px) and (orientation: landscape) {
    padding: 8px 10px;
    font-size: 15px;
  }

  button {
    flex-shrink: 0;
    white-space: nowrap;
    height: 44px;
    padding: 0 18px;
    border: none;
    border-radius: ${ds.radii.md};
    background: ${ds.colors.onAccent};
    color: ${ds.colors.accentHover};
    font-family: ${ds.font.sans};
    font-size: 15px;
    font-weight: 600;
    cursor: pointer;

    &:disabled {
      opacity: 0.6;
      cursor: default;
    }
  }
`;

const Waiting = styled.div`
  padding: 10px 14px;
  border-bottom: 1px solid ${ds.colors.border};
  font-size: 14px;
  color: ${ds.colors.textSecondary};
`;

const Me = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px 0;
`;

const MeText = styled.div`
  flex: 1;
  min-width: 0;

  > div {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    font-size: 15px;
    font-weight: 600;
  }

  > div > span:first-of-type {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  > div > span + span {
    flex-shrink: 0;
    font-variant-numeric: tabular-nums;

    small {
      font-size: 13px;
      font-weight: 500;
      color: ${ds.colors.textSecondary};
    }
  }

  > div + span {
    margin-top: 7px;
  }
`;

const ChooseCharacter = styled.button`
  ${controlBase}
  width: calc(100% - 16px);
  height: 40px;
  margin: 8px 8px 0;
  justify-content: center;
  color: ${ds.colors.accent};
`;

/** Ce qu'on entend sur cet écran. */
const Heard = styled.div`
  padding: 10px 14px 0;

  &:empty {
    display: none;
  }
`;

const Actions = styled.div`
  display: flex;
  gap: 6px;
  padding: 12px 14px;

  @media (max-height: 500px) and (orientation: landscape) {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    padding: 10px;
  }
`;

const Action = styled.button<{ isActive?: boolean }>`
  position: relative;
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 56px;
  padding: 0 2px;
  border: none;
  border-radius: ${ds.radii.md};
  background: ${(p) => (p.isActive ? ds.colors.accentMuted : ds.colors.hover)};
  color: ${(p) => (p.isActive ? ds.colors.accent : ds.colors.textPrimary)};
  font-family: ${ds.font.sans};
  font-size: 12px;
  font-weight: 550;
  white-space: nowrap;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${(p) =>
      p.isActive ? ds.colors.accentMuted : ds.colors.selected};
  }

  &:disabled {
    opacity: 0.4;
    cursor: default;
  }
`;

const Unread = styled.span`
  position: absolute;
  top: 8px;
  left: calc(50% + 10px);
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${ds.colors.accent};
`;

/** Au même endroit, barre affichée ou non : un geste pour l'un et l'autre. */
const Handles = styled.div`
  display: flex;
  justify-content: center;
  gap: 8px;
  height: 32px;
  margin-bottom: 6px;
  /* entre les deux boutons, on touche la carte */
  pointer-events: none;

  /* barre masquée : rien d'autre dessous */
  &:last-child {
    height: 40px;
    margin-bottom: 0;

    @media (max-width: 560px) {
      margin-bottom: calc(10px + env(safe-area-inset-bottom, 0px));
    }
  }
`;

const Handle = styled.button`
  ${floatingSurface}
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-width: 64px;
  height: 100%;
  padding: 0 14px;
  border-radius: 999px;
  color: ${ds.colors.textSecondary};
  font-size: 13px;
  font-weight: 550;
  cursor: pointer;
  pointer-events: auto;

  &:hover {
    color: ${ds.colors.textPrimary};
  }
`;

const Popup = styled.div`
  ${floatingSurface}
  position: absolute;
  right: 0;
  bottom: calc(100% + 8px);
  padding: 5px;

  @media (max-height: 500px) and (orientation: landscape) {
    right: calc(100% + 8px);
    bottom: 0;
  }

  @media (max-width: 560px) {
    right: 8px;
  }
`;

const MenuItem = styled.button`
  ${controlBase}
  display: flex;
  width: 100%;
  height: 40px;
  min-width: 220px;
`;

const LocalVolume = styled.div`
  width: 300px;
  max-width: 100%;
  padding: 4px 10px 4px 0;
`;

const JoinCover = styled.div`
  position: absolute;
  inset: 0;
  z-index: ${ds.zIndex.modal};
`;

const useWikiAddress = (fetch: typeof window.fetch) => {
  const [address, setAddress] = React.useState<string | null>(null);
  React.useEffect(() => {
    let isCurrent = true;
    fetch("/outline/address")
      .then((response) => response.json())
      .then((body) => {
        if (isCurrent) setAddress(body.data?.url ?? null);
      })
      // sans adresse, l'entrée reste simplement absente
      .catch(console.error);
    return () => {
      isCurrent = false;
    };
  }, [fetch]);
  return address;
};

/** Chaque joueur choisit pour son propre écran. */
const useIsBarHidden = () =>
  usePersistedState<boolean>("playerBarHidden", {
    encode: (value) => String(value),
    decode: (value) => value === "true",
  });

/** Zoom minimal quand on demande où est son personnage. */
const FIND_ME_SCALE = 2;

/** Tout ce dont un joueur a besoin, au bas de son écran. */
export const PlayerHud = (props: {
  map: playerHud_MapFragment$key | null;
  controlRef: React.MutableRefObject<MapControlInterface | null>;
  fetch: typeof window.fetch;
  isPointing: boolean;
  setIsPointing: (isPointing: boolean) => void;
  onLeave: (() => void) | null;
  onLogout: () => void;
}): React.ReactElement => {
  const map = useFragment(PlayerHudMapFragment, props.map);
  const [user, setUser] = React.useState(userSession.getUser);
  const [popup, setPopup] = React.useState<"dice" | "menu" | null>(null);
  const [isChoosing, setIsChoosing] = React.useState(false);
  const [isBarHidden, setIsBarHidden] = useIsBarHidden();
  const sound = localSound.use();
  const [combatLayout, setCombatLayout] = useCombatLayout("player");
  const chat = React.useContext(ChatToggleContext);
  const changeName = useChangeNameMutation();
  const changeCharacter = useChangeCharacterMutation();
  const [endMyTurn, { loading: isEndingTurn }] =
    useMutation<playerHud_EndMyTurnMutation>(EndMyTurnMutation);
  const wikiAddress = useWikiAddress(props.fetch);
  const showToast = useToast();

  const sheetRef = React.useRef<HTMLDivElement | null>(null);
  useOnClickOutside(
    sheetRef,
    React.useCallback(() => setPopup(null), [])
  );

  const characterName = user?.characterName ?? null;
  const token =
    map?.tokens.find(
      (token) =>
        token.tokenType === "character" &&
        isSameCharacter(token.label, characterName)
    ) ?? null;
  const combat = map?.combat.isActive ? map.combat : null;
  const participant =
    combat?.participants.find(
      (participant) =>
        participant.faction === "hero" &&
        (isSameCharacter(participant.name, characterName) ||
          (token !== null && participant.tokenId === token.id))
    ) ?? null;
  const isMyTurn =
    participant !== null && combat?.currentParticipantId === participant.id;
  const turnMessage = combat?.isWaitingInitiative
    ? participant
      ? `Ton initiative : ${participant.initiative}. On attend les autres.`
      : "Le combat commence…"
    : combat && participant
    ? getTurnMessage(
        combat.participants,
        combat.currentParticipantId ?? null,
        participant.id
      )
    : null;

  const isInitiativeAsked = participant?.isInitiativePending === true;
  /** Ce qui s'affiche même barre masquée. */
  const isCalled = isMyTurn || isInitiativeAsked;

  React.useEffect(() => {
    // le téléphone est souvent posé sur la table
    if (isCalled) navigator.vibrate?.(200);
  }, [isCalled]);

  const findMe = () => {
    const context = props.controlRef.current?.getContext();
    if (!context || !token) return;
    const [x, y] = context.helper.imageCoordinatesToThreePoint([
      token.x,
      token.y,
    ]);
    const scale = Math.max(FIND_ME_SCALE, context.mapState.scale.get()[0]);
    context.setMapState({
      scale: [scale, scale, 1],
      position: [-x * scale, -y * scale, 0],
    });
  };

  const toggleBar = () => {
    setPopup(null);
    // sans la barre, plus rien ne dirait que le pointeur est armé
    if (!isBarHidden) props.setIsPointing(false);
    setIsBarHidden(!isBarHidden);
  };

  const menuAction = (action: () => void) => () => {
    setPopup(null);
    action();
  };
  const controls = () => props.controlRef.current?.controls;
  const hp = token?.hp ?? participant?.hp ?? null;
  const hpMax = token?.hpMax ?? participant?.hpMax ?? null;
  const imageUrl =
    token?.tokenImage?.url ?? token?.imageUrl ?? participant?.imageUrl ?? null;

  return (
    <>
      {map ? (
        <Top data-layout={combatLayout}>
          <CombatStrip
            map={map}
            layout={combatLayout}
            onChangeLayout={setCombatLayout}
            isMine={(other) =>
              participant !== null &&
              other.faction === "hero" &&
              other.name === participant.name
            }
          />
        </Top>
      ) : null}
      <Sheet ref={sheetRef}>
        {popup === "dice" && map ? (
          <Popup>
            <DicePicker mapId={map.id} onRoll={() => setPopup(null)} />
          </Popup>
        ) : null}
        {popup === "menu" ? (
          <Popup role="menu">
            {map ? (
              <>
                <MenuItem role="menuitem" onClick={() => controls()?.zoomIn()}>
                  <Icon.ZoomIn boxSize="16px" />
                  Zoomer
                </MenuItem>
                <MenuItem role="menuitem" onClick={() => controls()?.zoomOut()}>
                  <Icon.ZoomOut boxSize="16px" />
                  Dézoomer
                </MenuItem>
              </>
            ) : null}
            <LocalVolume>
              <VolumeSlider
                label="Musique et sons"
                volume={sound.volume}
                isMuted={sound.isMuted}
                onVolume={(volume) => updateLocalSound({ volume })}
                onMuted={(isMuted) => updateLocalSound({ isMuted })}
              />
            </LocalVolume>
            {wikiAddress ? (
              <MenuItem
                role="menuitem"
                onClick={menuAction(() => {
                  window.open(wikiAddress, "_blank", "noopener");
                })}
              >
                <Icon.Book boxSize="16px" />
                Ouvrir le wiki
              </MenuItem>
            ) : null}
            <MenuItem
              role="menuitem"
              onClick={menuAction(() => setIsChoosing(true))}
            >
              <Icon.Users boxSize="16px" />
              Changer de personnage
            </MenuItem>
            {props.onLeave ? (
              <MenuItem role="menuitem" onClick={menuAction(props.onLeave)}>
                <Icon.Map boxSize="16px" />
                Afficher le plateau à la place
              </MenuItem>
            ) : null}
            <MenuItem
              role="menuitem"
              onClick={menuAction(() => {
                window.location.href = buildTableUrl("/mj");
              })}
            >
              <Icon.Crown boxSize="16px" />
              Écran {ofGameMaster()}
            </MenuItem>
            <MenuItem role="menuitem" onClick={menuAction(goToTables)}>
              <Icon.Compass boxSize="16px" />
              Changer de table
            </MenuItem>
            <MenuItem role="menuitem" onClick={menuAction(props.onLogout)}>
              <Icon.LogOut boxSize="16px" />
              Se déconnecter
            </MenuItem>
          </Popup>
        ) : null}
        <Handles>
          <Handle
            type="button"
            title={isBarHidden ? "Afficher la barre" : "Masquer la barre"}
            aria-label={
              isBarHidden && chat.hasUnreadMessages
                ? "Afficher la barre, nouveaux messages"
                : isBarHidden
                ? "Afficher la barre"
                : "Masquer la barre"
            }
            aria-expanded={!isBarHidden}
            onClick={toggleBar}
          >
            {isBarHidden ? (
              <Icon.ChevronUp boxSize="20px" />
            ) : (
              <Icon.ChevronDown boxSize="20px" />
            )}
            {isBarHidden && chat.hasUnreadMessages ? <Unread /> : null}
          </Handle>
          {map ? (
            <Handle
              type="button"
              onClick={() => controls()?.center()}
              title="Voir toute la carte"
            >
              <Icon.Maximize boxSize="15px" />
              Recentrer
            </Handle>
          ) : null}
        </Handles>
        {/* masquée, il ne reste que ce qu'on attend du joueur */}
        {isBarHidden && !isCalled ? null : (
          <Surface>
            {isInitiativeAsked && map ? (
              <InitiativePrompt mapId={map.id} />
            ) : isMyTurn && map ? (
              <MyTurn role="status">
                À toi de jouer
                <button
                  type="button"
                  disabled={isEndingTurn}
                  onClick={() =>
                    endMyTurn({
                      variables: { input: { mapId: map.id } },
                    }).catch(() => {
                      showToast({
                        title: "Ton tour n'a pas pu se terminer. Réessaie.",
                        status: "error",
                        duration: 4000,
                        isClosable: true,
                        position: "top",
                      });
                    })
                  }
                >
                  J'ai fini
                </button>
              </MyTurn>
            ) : turnMessage ? (
              <Waiting role="status">{turnMessage}</Waiting>
            ) : null}
            {isBarHidden ? null : (
              <>
                {token || participant ? (
                  <Me>
                    <Portrait
                      color={token?.color ?? participant?.color ?? "#888"}
                      diameter={42}
                    >
                      {imageUrl ? (
                        <img src={imageUrl} alt="" />
                      ) : (
                        characterName?.charAt(0).toUpperCase()
                      )}
                    </Portrait>
                    <MeText>
                      <div>
                        <span>{characterName}</span>
                        {hp !== null && hpMax !== null ? (
                          <span>
                            {hp} <small>/ {hpMax} PV</small>
                          </span>
                        ) : null}
                      </div>
                      {hp !== null && hpMax !== null ? (
                        <HitPointsBar hp={hp} hpMax={hpMax} height={7} />
                      ) : null}
                    </MeText>
                  </Me>
                ) : characterName === null && map ? (
                  <ChooseCharacter
                    type="button"
                    onClick={() => setIsChoosing(true)}
                  >
                    Choisir mon personnage
                  </ChooseCharacter>
                ) : null}
                <SoundBoundary>
                  <Heard>
                    <HeardLine screen="player" />
                  </Heard>
                </SoundBoundary>
                <Actions>
                  <Action
                    type="button"
                    disabled={!map}
                    isActive={popup === "dice"}
                    aria-expanded={popup === "dice"}
                    onClick={() => setPopup(popup === "dice" ? null : "dice")}
                  >
                    <Icon.Dice boxSize="20px" />
                    Dés
                  </Action>
                  <Action
                    type="button"
                    disabled={!map}
                    isActive={props.isPointing}
                    aria-pressed={props.isPointing}
                    title="Puis touchez l'endroit à montrer à tous"
                    onClick={() => props.setIsPointing(!props.isPointing)}
                  >
                    <Icon.Crosshair boxSize="20px" />
                    {props.isPointing ? "Touche" : "Pointer"}
                  </Action>
                  <Action type="button" disabled={!token} onClick={findMe}>
                    <Icon.Target boxSize="20px" />
                    Me trouver
                  </Action>
                  <Action
                    type="button"
                    isActive={chat.isOpen}
                    aria-label={
                      chat.hasUnreadMessages
                        ? "Chat, nouveaux messages"
                        : "Chat"
                    }
                    onClick={chat.toggle}
                  >
                    <Icon.MessageCircle boxSize="20px" />
                    Chat
                    {chat.hasUnreadMessages ? <Unread /> : null}
                  </Action>
                  <Action
                    type="button"
                    isActive={popup === "menu"}
                    aria-expanded={popup === "menu"}
                    onClick={() => setPopup(popup === "menu" ? null : "menu")}
                  >
                    <Icon.MoreHorizontal boxSize="20px" />
                    Plus
                  </Action>
                </Actions>
              </>
            )}
          </Surface>
        )}
      </Sheet>
      {isChoosing ? (
        <JoinCover>
          <JoinScreen
            submitLabel="Valider"
            cancelLabel="Annuler"
            onCancel={() => setIsChoosing(false)}
            onJoin={(answer) => {
              const id = user?.id ?? userSession.createUserId();
              const nextUser = { id, ...answer };
              userSession.saveUser(nextUser);
              if (answer.name !== user?.name) changeName({ name: answer.name });
              changeCharacter(answer.characterName);
              setUser(nextUser);
              setIsChoosing(false);
            }}
          />
        </JoinCover>
      ) : null}
    </>
  );
};
