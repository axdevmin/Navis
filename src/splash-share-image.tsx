import * as React from "react";
import { useLiveQuery } from "./hooks/use-live-query";
import graphql from "babel-plugin-relay/macro";

import { useSplashShareImageAction } from "./hooks/use-splash-share-image-action";
import type { splashShareImageSharedSplashImageQuery } from "./__generated__/splashShareImageSharedSplashImageQuery.graphql";
import { StyledModalBackdrop } from "./modal";
import styled from "@emotion/styled/macro";
import { buildApiUrl } from "./public-url";
import { ds } from "./design-system";
import { controlBase, floatingSurface } from "./ui";
import { useShareTextAction } from "./hooks/use-share-text-action";
import { WikiText } from "./wiki-text";
import type { splashShareImageSharedTextQuery } from "./__generated__/splashShareImageSharedTextQuery.graphql";

const SplashShareImage_SplashShareImageQuery = graphql`
  query splashShareImageSharedSplashImageQuery @live {
    sharedSplashImage {
      id
      url
    }
  }
`;
const SharedTextQuery = graphql`
  query splashShareImageSharedTextQuery @live {
    sharedText {
      id
      title
      content
    }
  }
`;

const LightBoxImage = styled.img`
  max-width: 94vw;
  max-height: 94vh;
  object-fit: contain;
  border-radius: ${ds.radii.md};
`;

/** Une image du wiki projetée seule : elle occupe tout l'écran. */
const LONE_IMAGE = /^!\[\]\((\/outline\/images\/[^)\s]+)\)$/;

export type SharedWithPlayers = {
  title: string;
  /** L'un ou l'autre : une image, ou un texte (Markdown). */
  imageUrl: string | null;
  text: string | null;
  dismiss: () => void;
};

/**
 * Ce que le MJ montre aux joueurs par-dessus leur carte. À appeler d'un seul
 * endroit qui reste monté : la requête en direct se perdrait sinon quand son
 * affichage change de place.
 */
export const useSharedWithPlayers = (): SharedWithPlayers | null => {
  const image = useLiveQuery<splashShareImageSharedSplashImageQuery>(
    SplashShareImage_SplashShareImageQuery
  ).data?.sharedSplashImage;
  const text =
    useLiveQuery<splashShareImageSharedTextQuery>(SharedTextQuery).data
      ?.sharedText;
  const splashShareImage = useSplashShareImageAction();
  const shareText = useShareTextAction();

  if (image) {
    return {
      title: "Image",
      imageUrl: buildApiUrl(image.url),
      text: null,
      dismiss: () => splashShareImage(null),
    };
  }
  if (text) {
    const imagePath = LONE_IMAGE.exec(text.content)?.[1];
    return {
      title: text.title || (imagePath ? "Image du wiki" : "Passage du wiki"),
      imageUrl: imagePath ? buildApiUrl(imagePath) : null,
      text: imagePath ? null : text.content,
      dismiss: () => shareText(null),
    };
  }
  return null;
};

/**
 * Rappel pour le MJ, là où « Écran des joueurs » n'est pas affiché
 * (préparation, réglage de la grille).
 */
export const SharedWithPlayersCard = ({
  shared,
}: {
  shared: SharedWithPlayers;
}): React.ReactElement => {
  return (
    <SharedCard role="status">
      {shared.imageUrl ? (
        <SharedThumbnail src={shared.imageUrl} alt="" />
      ) : null}
      <SharedText style={{ paddingLeft: 8, minWidth: 0 }}>
        <strong>Montré aux joueurs</strong>
        <span>{shared.title}</span>
      </SharedText>
      <SharedDismiss onClick={shared.dismiss}>Retirer</SharedDismiss>
    </SharedCard>
  );
};

/** Média montré par le MJ : il recouvre la carte jusqu'à ce qu'il le retire. */
export const SplashShareImage = (): React.ReactElement | null => {
  const { data } = useLiveQuery<splashShareImageSharedSplashImageQuery>(
    SplashShareImage_SplashShareImageQuery
  );
  const image = data?.sharedSplashImage;
  if (!image) {
    return null;
  }
  return (
    <StyledModalBackdrop>
      <LightBoxImage src={buildApiUrl(image.url)} />
    </StyledModalBackdrop>
  );
};

/** Passage du wiki projeté par le MJ, par-dessus la carte des joueurs. */
export const SplashShareText = (): React.ReactElement | null => {
  const { data } =
    useLiveQuery<splashShareImageSharedTextQuery>(SharedTextQuery);
  const text = data?.sharedText;
  if (!text) {
    return null;
  }

  const imagePath = LONE_IMAGE.exec(text.content)?.[1];

  if (imagePath) {
    return (
      <StyledModalBackdrop>
        <LightBoxImage key={text.id} src={buildApiUrl(imagePath)} alt="" />
      </StyledModalBackdrop>
    );
  }

  return (
    <StyledModalBackdrop>
      {/* la clé ramène en haut du texte à chaque nouvelle projection */}
      <Reader key={text.id} length={text.content.length}>
        {text.title ? <ReaderTitle>{text.title}</ReaderTitle> : null}
        <WikiText markdown={text.content} />
      </Reader>
    </StyledModalBackdrop>
  );
};

/** Un texte court s'affiche en plus gros : il se lit de loin, sur une télé. */
const getReaderFontSize = (length: number) =>
  length < 500 ? 28 : length < 1300 ? 23 : 19;

const Reader = styled.article<{ length: number }>`
  ${floatingSurface}
  background: ${ds.colors.surface};
  width: min(900px, calc(100vw - 32px));
  max-height: calc(100vh - 32px);
  overflow-y: auto;
  padding: clamp(20px, 4vw, 48px);
  font-size: ${(p) =>
    `clamp(16px, ${getReaderFontSize(p.length) / 12}vw, ${getReaderFontSize(
      p.length
    )}px)`};
`;

const ReaderTitle = styled.h1`
  margin-bottom: 0.6em;
  font-size: 1.5em;
  font-weight: 600;
  line-height: 1.25;
  color: ${ds.colors.accent};
`;

const SharedCard = styled.div`
  ${floatingSurface}
  position: absolute;
  top: 68px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 30;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 6px 6px 6px 6px;
  max-width: calc(100vw - 24px);
`;

const SharedThumbnail = styled.img`
  width: 64px;
  height: 44px;
  object-fit: cover;
  border-radius: ${ds.radii.sm};
  flex-shrink: 0;
`;

const SharedText = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 13px;
  white-space: nowrap;

  > strong {
    font-weight: 600;
  }

  > span {
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 12px;
    color: ${ds.colors.textMuted};
  }
`;

const SharedDismiss = styled.button`
  ${controlBase}
  color: ${ds.colors.textPrimary};
  background: ${ds.colors.hover};

  &:hover {
    background: ${ds.colors.selected};
  }
`;
