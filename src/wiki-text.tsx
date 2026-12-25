import * as React from "react";
import styled from "@emotion/styled/macro";
import MarkdownView from "react-showdown";
import _sanitizeHtml from "sanitize-html";
import { buildApiUrl } from "./public-url";
import { ds } from "./design-system";

/** Ouvre une autre page du wiki ; absent chez les joueurs. */
const OpenPageContext = React.createContext<((id: string) => void) | null>(
  null
);

/** Agrandit une image de la page ; absent chez les joueurs. */
const OpenImageContext = React.createContext<((src: string) => void) | null>(
  null
);

const getPageId = (href: string) =>
  /^(?:https?:\/\/[^/]+)?\/doc\/([\w-]+)/.exec(href)?.[1] ?? null;

const WikiLink: React.FC<{ href?: string }> = ({ href = "", children }) => {
  const openPage = React.useContext(OpenPageContext);
  // l'adresse d'une page du wiki peut dévoiler un secret : simple texte
  if (openPage === null) return <span>{children}</span>;
  const pageId = getPageId(href);
  if (pageId !== null) {
    return (
      <PageLink type="button" onClick={() => openPage(pageId)}>
        {children}
      </PageLink>
    );
  }
  return /^https?:\/\//.test(href) ? (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ) : (
    <span>{children}</span>
  );
};

const WikiImage = ({ src = "", alt = "" }: { src?: string; alt?: string }) => {
  const openImage = React.useContext(OpenImageContext);
  // seulement les images du wiki, servies par Navis
  if (!src.startsWith("/outline/images/")) return null;
  const image = <img src={buildApiUrl(src)} alt={alt} loading="lazy" />;
  return openImage ? (
    <ImageButton
      type="button"
      title="Agrandir ou projeter cette image"
      onClick={() => openImage(src)}
    >
      {image}
    </ImageButton>
  ) : (
    image
  );
};

const components: Record<string, React.FunctionComponent<any>> = {
  WikiLink,
  WikiImage,
};

const sanitizeHtml = (html: string) =>
  _sanitizeHtml(html, {
    allowedTags: [
      ..."p blockquote em strong del pre code h1 h2 h3 h4 h5 h6 br hr".split(
        " "
      ),
      ..."table thead tbody tr td th ul ol li WikiLink WikiImage".split(" "),
    ],
    allowedAttributes: { WikiLink: ["href"], WikiImage: ["src", "alt"] },
    allowedSchemes: ["http", "https"],
    selfClosing: ["WikiImage", "br", "hr"],
    parser: { lowerCaseTags: false, lowerCaseAttributeNames: false },
    transformTags: { a: "WikiLink", img: "WikiImage" },
  });

const options = {
  tables: true,
  strikethrough: true,
  simpleLineBreaks: true,
};

/** Texte venu du wiki. N'accepte ni style, ni script, ni image extérieure. */
export const WikiText = React.memo(
  ({
    markdown,
    onOpenPage,
    onOpenImage,
  }: {
    markdown: string;
    onOpenPage?: (id: string) => void;
    onOpenImage?: (src: string) => void;
  }): React.ReactElement => (
    <OpenPageContext.Provider value={onOpenPage ?? null}>
      <OpenImageContext.Provider value={onOpenImage ?? null}>
        <Prose>
          <MarkdownView
            markdown={markdown}
            sanitizeHtml={sanitizeHtml}
            components={components}
            options={options}
          />
        </Prose>
      </OpenImageContext.Provider>
    </OpenPageContext.Provider>
  )
);

const PageLink = styled.button`
  display: inline;
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  text-align: inherit;
  color: ${ds.colors.accent};
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
`;

const ImageButton = styled.button`
  padding: 0;
  border: none;
  background: none;
  cursor: zoom-in;
`;

const Prose = styled.div`
  overflow-wrap: anywhere;
  line-height: 1.6;

  p,
  ul,
  ol,
  table,
  blockquote,
  pre {
    margin: 0 0 0.7em;
  }
  ul,
  ol {
    padding-left: 1.4em;
  }
  h1,
  h2,
  h3,
  h4,
  h5,
  h6 {
    margin: 0.9em 0 0.4em;
    font-size: 1.1em;
    font-weight: 600;
  }
  > div > :first-child {
    margin-top: 0;
  }
  > div > :last-child {
    margin-bottom: 0;
  }
  strong {
    font-weight: 600;
  }
  a {
    color: ${ds.colors.accent};
    text-decoration: underline;
  }
  img {
    max-width: 100%;
    max-height: 70vh;
    border-radius: ${ds.radii.md};
  }
  blockquote {
    padding-left: 0.9em;
    border-left: 3px solid ${ds.colors.borderStrong};
  }
  table {
    border-collapse: collapse;
  }
  td,
  th {
    padding: 0.35em 0.6em;
    border: 1px solid ${ds.colors.border};
    text-align: left;
  }
`;
