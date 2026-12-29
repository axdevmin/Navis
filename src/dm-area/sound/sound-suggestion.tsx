import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import { controlBase, floatingSurface } from "../../ui";
import * as Icon from "../../feather-icons";
import { useLiveQuery } from "../../hooks/use-live-query";
import { useSoundChange } from "./use-sound-change";
import { pickSuggestion } from "./pick-suggestion";
import { soundSuggestion_Query } from "./__generated__/soundSuggestion_Query.graphql";

const Query = graphql`
  query soundSuggestion_Query @live {
    soundLibrary {
      id
      title
      usage
      isFavorite
      isCombat
      mapIds
    }
    soundState {
      music {
        itemId
      }
    }
    activeMap {
      id
      combat {
        isActive
      }
    }
  }
`;

const SHOWN_MS = 15000;

/**
 * Une carte est lancée, un combat commence : la musique que le MJ lui a liée
 * est proposée. Rien ne change sans son clic.
 */
export const SoundSuggestion = (): React.ReactElement | null => {
  const { data } = useLiveQuery<soundSuggestion_Query>(Query);
  const change = useSoundChange();
  const [suggestedId, setSuggestedId] = React.useState<string | null>(null);

  const mapId = data?.activeMap?.id ?? null;
  // une autre requête peut changer la carte avant que son combat n'arrive ici
  const combat = data?.activeMap?.combat as { isActive: boolean } | undefined;
  const isCombat = combat?.isActive === true;
  const isKnown = data !== null && (mapId === null || combat !== undefined);
  const moment = isKnown ? `${mapId} ${isCombat}` : null;
  const dataRef = React.useRef(data);
  dataRef.current = data;
  const lastMomentRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    const last = lastMomentRef.current;
    if (moment === null) return;
    lastMomentRef.current = moment;
    // à l'ouverture de la page, rien ne vient de changer
    if (last === null || last === moment) return;
    const current = dataRef.current;
    const suggestion = current
      ? pickSuggestion(current.soundLibrary, {
          mapId,
          isCombat,
          playingId: current.soundState.music?.itemId ?? null,
        })
      : null;
    setSuggestedId(suggestion?.id ?? null);
    if (!suggestion) return;
    const timer = window.setTimeout(() => setSuggestedId(null), SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [moment, mapId, isCombat]);

  const item = data?.soundLibrary.find(({ id }) => id === suggestedId);
  if (!item || data?.soundState.music?.itemId === item.id) return null;

  return (
    <Container role="status">
      <Icon.Music boxSize="16px" />
      <span>
        {isCombat ? "Musique de combat" : "Musique de cette carte"}
        <strong>{item.title}</strong>
      </span>
      <Play
        type="button"
        onClick={() => {
          change({ play: item.id });
          setSuggestedId(null);
        }}
      >
        <Icon.Play boxSize="14px" />
        Jouer
      </Play>
      <Dismiss
        type="button"
        aria-label="Ne pas jouer"
        title="Ne pas jouer"
        onClick={() => setSuggestedId(null)}
      >
        <Icon.X boxSize="16px" />
      </Dismiss>
    </Container>
  );
};

const Container = styled.div`
  ${floatingSurface}
  position: absolute;
  /* entre l'ordre du tour et l'aperçu de l'écran des joueurs */
  top: 136px;
  left: 50%;
  z-index: ${ds.zIndex.overlay};
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: min(460px, calc(100% - 24px));
  padding: 8px 8px 8px 14px;
  transform: translateX(-50%);

  > svg {
    flex-shrink: 0;
    color: ${ds.colors.accent};
  }

  > span {
    min-width: 0;
    color: ${ds.colors.textSecondary};
    font-size: 12px;
  }

  strong {
    display: block;
    overflow: hidden;
    color: ${ds.colors.textPrimary};
    font-size: 13px;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`;

const Play = styled.button`
  ${controlBase}
  flex-shrink: 0;
  background: ${ds.colors.accent};
  color: ${ds.colors.onAccent};

  &:hover {
    background: ${ds.colors.accentHover};
    color: ${ds.colors.onAccent};
  }
`;

const Dismiss = styled.button`
  ${controlBase}
  flex-shrink: 0;
  justify-content: center;
  width: 32px;
  padding: 0;
`;
