import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useQuery } from "relay-hooks";
import { useSplashShareImageAction } from "./hooks/use-splash-share-image-action";
import type { splashShareImageSharedSplashImageQuery } from "./__generated__/splashShareImageSharedSplashImageQuery.graphql";
import { StyledModalBackdrop } from "./modal";
import styled from "@emotion/styled/macro";
import { buildApiUrl } from "./public-url";
import { useViewerRole } from "./authenticated-app-shell";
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

/**
 * Média montré aux joueurs en plein écran.
 *  - Joueurs : l'image recouvre la carte jusqu'à ce que le MJ la retire.
 *  - MJ : une simple vignette rappelle ce qui est montré, sans lui masquer
 *    la carte, avec un bouton pour la retirer.
 */
export const SplashShareImage = (): React.ReactElement | null => {
  const data = useQuery<splashShareImageSharedSplashImageQuery>(
    SplashShareImage_SplashShareImageQuery
  );
  const splashShareImage = useSplashShareImageAction();
  const role = useViewerRole();

  const image = data.data?.sharedSplashImage;
  if (!image) {
    return null;
  }

  if (role === "DM") {
    return (
      <SharedCard role="status">
        <SharedThumbnail src={buildApiUrl(image.url)} alt="" />
        <SharedText>
          <strong>Montré aux joueurs</strong>
          <span>Ce média recouvre leur carte.</span>
        </SharedText>
        <SharedDismiss onClick={() => splashShareImage(null)}>
          Retirer
        </SharedDismiss>
      </SharedCard>
    );
  }

  return (
    <StyledModalBackdrop>
      <LightBoxImage src={buildApiUrl(image.url)} />
    </StyledModalBackdrop>
  );
};

/** Une image du wiki projetée seule : elle occupe tout l'écran. */
const LONE_IMAGE = /^!\[\]\((\/outline\/images\/[^)\s]+)\)$/;

/** Passage du wiki projeté par le MJ, par-dessus la carte des joueurs. */
export const SplashShareText = (): React.ReactElement | null => {
  const data = useQuery<splashShareImageSharedTextQuery>(SharedTextQuery);
  const shareText = useShareTextAction();
  const role = useViewerRole();

  const text = data.data?.sharedText;
  if (!text) {
    return null;
  }

  const imagePath = LONE_IMAGE.exec(text.content)?.[1];

  if (role === "DM") {
    return (
      <SharedCard role="status">
        {imagePath ? (
          <SharedThumbnail src={buildApiUrl(imagePath)} alt="" />
        ) : null}
        <SharedText style={{ paddingLeft: 8, minWidth: 0 }}>
          <strong>Projeté aux joueurs</strong>
          <span>
            {text.title || (imagePath ? "Image du wiki" : "Passage du wiki")}
          </span>
        </SharedText>
        <SharedDismiss onClick={() => shareText(null)}>Retirer</SharedDismiss>
      </SharedCard>
    );
  }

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
