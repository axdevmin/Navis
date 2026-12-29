import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import * as Icon from "../../feather-icons";

const KEY = "navis.sound.sections";

/** Ce que le MJ a ouvert ou replié sur cet appareil. */
const readChoices = (): Record<string, unknown> => {
  try {
    return JSON.parse(window.localStorage.getItem(KEY) ?? "{}") ?? {};
  } catch {
    return {};
  }
};
const saveChoice = (id: string, isOpen: boolean) => {
  try {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ ...readChoices(), [id]: isOpen })
    );
  } catch (error) {
    console.error(error);
  }
};

/**
 * Une partie de la liste des sons, que l'on replie. Repliée, elle dit encore
 * ce qu'elle contient, ou ce qui y joue.
 */
export const FoldSection = (props: {
  /** Unique parmi toutes les parties : c'est sous ce nom qu'on la retient. */
  id: string;
  title: string;
  isOpenAtFirst: boolean;
  content: ReadonlyArray<string>;
  playing: ReadonlyArray<string>;
  /** À droite du titre, quand elle est ouverte. */
  action?: React.ReactNode;
  children: React.ReactNode;
}): React.ReactElement => {
  const { id, title } = props;
  const [isOpen, setIsOpen] = React.useState(() => {
    const choice = readChoices()[id];
    return typeof choice === "boolean" ? choice : props.isOpenAtFirst;
  });
  const contentId = `sound-section-${id}`;
  const isPlaying = props.playing.length > 0;
  return (
    <Section aria-label={title}>
      <Head>
        <h3>
          <button
            type="button"
            aria-expanded={isOpen}
            aria-controls={contentId}
            onClick={() => {
              setIsOpen(!isOpen);
              saveChoice(id, !isOpen);
            }}
          >
            <Icon.ChevronRight boxSize="14px" />
            <span>{title}</span>
            {isOpen ? null : (
              <small data-is-playing={isPlaying}>
                {(isPlaying ? props.playing : props.content).join(", ")}
              </small>
            )}
          </button>
        </h3>
        {isOpen ? props.action : null}
      </Head>
      <Content id={contentId} hidden={!isOpen}>
        {isOpen ? props.children : null}
      </Content>
    </Section>
  );
};

const Section = styled.section`
  & + & {
    border-top: 1px solid ${ds.colors.border};
  }
`;

const Head = styled.div`
  display: flex;
  align-items: center;

  > h3 {
    flex: 1;
    min-width: 0;
    margin: 0;
    font: inherit;
  }

  > h3 > button {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    height: 38px;
    padding: 0;
    border: 0;
    border-radius: ${ds.radii.sm};
    background: none;
    color: ${ds.colors.textSecondary};
    font: inherit;
    font-size: 13px;
    text-align: left;
    cursor: pointer;
  }

  > h3 > button:hover {
    color: ${ds.colors.textPrimary};
  }

  svg {
    flex-shrink: 0;
    transition: transform 0.15s ease-out;
  }

  [aria-expanded="true"] > svg {
    transform: rotate(90deg);
  }

  [aria-expanded] > span {
    flex-shrink: 0;
    font-weight: 600;
  }

  small {
    min-width: 0;
    margin-left: 6px;
    overflow: hidden;
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small[data-is-playing="true"] {
    color: ${ds.colors.accent};
  }
`;

const Content = styled.div`
  &:not([hidden]) {
    padding-bottom: 12px;
  }
`;
