import * as React from "react";
import styled from "@emotion/styled/macro";
import { CompassRose } from "../brand/compass-rose";
import { Footnote } from "../brand/compass-gate";
import { LOW, Stage, UPRIGHT } from "../brand/compass-stage";
import { Emblem } from "../brand/emblem";
import { buildTableUrl } from "../public-url";
import * as Button from "../button";
import { ds } from "../design-system";
import * as Icon from "../feather-icons";
import { nameGameMaster } from "../game-master";
import { EMBLEM_SIZE, EMBLEM_TOP } from "../splash-screen";
import { TableExits } from "../table-exits";
import { enterFullscreen, ViewMode } from "./view-mode";

/** La rose, réduite pour laisser la place aux choix de part et d'autre. */
const ROSE_SCALE = 0.7;
/** Du centre de la rose au bord extérieur de son anneau. */
const ROSE_RADIUS = `${47 * ROSE_SCALE}vmin`;

/** Un téléphone droit mais court : la rose repousserait les choix trop bas. */
const SHORT = "@media (max-aspect-ratio: 1/1) and (max-height: 759px)";

/** Même place que pendant le chargement : la boussole ne bouge pas. */
const Center = styled.div`
  position: absolute;
  top: ${EMBLEM_TOP};
  left: 50%;

  ${UPRIGHT} {
    top: 27%;
  }

  ${SHORT} {
    top: 92px;
  }
`;

const SmallRose = styled.div`
  position: absolute;
  transform: scale(${ROSE_SCALE});

  ${SHORT} {
    display: none;
  }
`;

const EmblemSpot = styled.div`
  position: absolute;
  transform: translate(-50%, -50%);
`;

/** Assombrit le côté qu'on ne regarde pas, pointe de l'aiguille comprise. */
const Shade = styled.div`
  position: absolute;
  inset: 0;
  opacity: 0;
  transition: opacity 0.4s ease-out;
  pointer-events: none;

  &[data-is-on="true"] {
    opacity: 1;
  }

  ${UPRIGHT} {
    display: none;
  }
`;

const Question = styled.h1`
  position: absolute;
  top: calc((${EMBLEM_TOP} - ${ROSE_RADIUS}) / 2);
  left: 24px;
  right: 24px;
  margin: 0;
  transform: translateY(-50%);
  font-size: clamp(24px, 3.2vw, 46px);
  font-weight: 650;
  line-height: 1.12;
  letter-spacing: -0.02em;
  text-align: center;

  ${UPRIGHT} {
    position: static;
    transform: none;
    font-size: 28px;
    text-align: left;
  }
`;

const Content = styled.div`
  ${UPRIGHT} {
    position: absolute;
    inset: 0;
    overflow-y: auto;
    /* sous l'anneau de la rose */
    padding: calc(27vh + ${ROSE_RADIUS} + 24px) 24px 24px;
  }

  ${SHORT} {
    padding-top: 184px;
  }
`;

const Choices = styled.div`
  position: absolute;
  top: ${EMBLEM_TOP};
  left: 0;
  right: 0;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  transform: translateY(-50%);

  ${UPRIGHT} {
    position: static;
    display: block;
    transform: none;
  }
`;

const ChoiceName = styled.strong`
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 48px;
  box-sizing: border-box;
  padding: 7px 20px;
  border: 1px solid ${ds.colors.accentBorder};
  border-radius: ${ds.radii.md};
  background: ${ds.colors.bg};
  font-size: 17px;
  font-weight: 600;
  line-height: 1.25;
  transition: background ${ds.transitions.slow}, color ${ds.transitions.slow},
    border-color ${ds.transitions.slow};

  ${UPRIGHT} {
    display: block;
    min-height: 0;
    padding: 0;
    border: none;
    background: none;
    font-size: 18px;
  }
`;

const Choice = styled.button`
  box-sizing: border-box;
  width: calc(50% - ${ROSE_RADIUS});
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 24px clamp(12px, 2.4vw, 48px);
  border: none;
  background: none;
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  text-align: center;
  cursor: pointer;
  transition: opacity 0.4s ease-out;

  &[data-is-aside="true"] {
    opacity: 0.6;
  }

  > svg {
    width: min(62%, max(190px, 13vw));
    margin-bottom: 26px;
  }

  > span {
    max-width: 30ch;
    margin-top: 14px;
    font-size: clamp(15px, 0.95vw, 18px);
    line-height: 1.5;
    color: ${ds.colors.textSecondary};
    text-wrap: balance;
  }

  &:hover,
  &:focus-visible {
    ${ChoiceName} {
      border-color: ${ds.colors.accent};
      background: ${ds.colors.accent};
      color: ${ds.colors.onAccent};
    }
  }

  /* au clavier, l'anneau entoure le nom plutôt que toute la colonne */
  @media (min-aspect-ratio: 1/1) {
    &&:focus-visible {
      outline-color: transparent !important;

      ${ChoiceName} {
        outline: 2px solid ${ds.colors.accent};
        outline-offset: 3px;
      }
    }
  }

  ${LOW} {
    padding: 8px 12px;

    > svg {
      width: 84px;
      margin-bottom: 10px;
    }

    > span {
      margin-top: 8px;
      font-size: 13px;
      line-height: 1.4;
    }
  }

  ${UPRIGHT} {
    width: 100%;
    display: grid;
    grid-template-columns: 76px 1fr;
    column-gap: 18px;
    align-items: center;
    margin-top: 14px;
    padding: 16px;
    border: 1px solid ${ds.colors.borderStrong};
    border-radius: ${ds.radii.lg};
    background: ${ds.colors.surface};
    text-align: left;

    &[data-is-aside="true"] {
      opacity: 1;
    }

    &:hover,
    &:focus-visible {
      border-color: ${ds.colors.accent};

      ${ChoiceName} {
        background: none;
        color: ${ds.colors.textPrimary};
      }
    }

    > svg {
      grid-row: 1 / 3;
      width: 100%;
      margin: 0;
    }

    > span {
      max-width: none;
      margin-top: 4px;
      font-size: 14px;
      text-wrap: wrap;
    }
  }
`;

const Bottom = styled.div`
  position: absolute;
  left: 24px;
  right: 24px;
  bottom: clamp(8px, 3vh, 32px);
  display: flex;
  flex-direction: column;
  align-items: center;

  ${UPRIGHT} {
    position: static;
    align-items: flex-start;
    margin-top: 20px;
  }
`;

const Remark = styled(Footnote)`
  margin: 0;
`;

const Exits = styled(TableExits)`
  margin-top: 6px;
`;

const Lead = styled(Button.Primary.withComponent("a"))`
  gap: 8px;
  padding: 0 20px;
  font-size: 15px;
  text-decoration: none;
`;

const drawing = {
  viewBox: "0 0 160 110",
  fill: "none",
  stroke: ds.colors.accent,
  strokeWidth: 1.6,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

/** La table vue du dessus, une carte projetée, six places autour. */
const TableDrawing = () => (
  <svg {...drawing}>
    <rect x="20" y="19" width="120" height="72" rx="8" />
    <g strokeOpacity="0.7">
      <rect x="44" y="5" width="22" height="8" rx="4" />
      <rect x="94" y="5" width="22" height="8" rx="4" />
      <rect x="44" y="97" width="22" height="8" rx="4" />
      <rect x="94" y="97" width="22" height="8" rx="4" />
      <rect x="6" y="44" width="8" height="22" rx="4" />
      <rect x="146" y="44" width="8" height="22" rx="4" />
    </g>
    <path
      strokeOpacity="0.2"
      strokeWidth="1"
      d="M32 31h96M32 43h96M32 55h96M32 67h96M32 79h96M32 31v48M44 31v48M56 31v48M68 31v48M80 31v48M92 31v48M104 31v48M116 31v48M128 31v48"
    />
    {/* deux salles et leur couloir */}
    <path d="M68 49V37H38v36h30V61h20v12h34V37H88v12z" />
    <g fill={ds.colors.accent} stroke="none">
      <circle cx="50" cy="49" r="4" />
      <circle cx="50" cy="61" r="4" />
      <circle cx="110" cy="55" r="4" />
    </g>
  </svg>
);

/** Un téléphone : son personnage, ses actions, et un dé à vingt faces. */
const PhoneDrawing = () => (
  <svg {...drawing}>
    <rect x="42" y="5" width="54" height="100" rx="9" />
    <path d="M64 12h10" strokeOpacity="0.7" />
    <circle cx="69" cy="43" r="16" strokeOpacity="0.7" />
    <g fill={ds.colors.accent} stroke="none">
      <circle cx="69" cy="38.5" r="4.6" />
      <path d="M59.6 51.5a9.4 7.4 0 0 1 18.8 0a13 13 0 0 1-18.8 0z" />
    </g>
    <path d="M54 68h30M59 74h20" strokeOpacity="0.45" />
    <g strokeOpacity="0.7">
      <rect x="50" y="87" width="10" height="10" rx="2.5" />
      <rect x="64" y="87" width="10" height="10" rx="2.5" />
      <rect x="78" y="87" width="10" height="10" rx="2.5" />
    </g>
    <path fill={ds.colors.bg} d="M112 47l19.9 11.5v23L112 93 92.1 81.5v-23z" />
    <path d="M112 58.5l10.4 18h-20.8z" />
    <path
      strokeOpacity="0.7"
      d="M112 47v11.5M92.1 58.5l19.9 0 19.9 0M92.1 81.5l9.5-5 10.4 16.5 10.4-16.5 9.5 5M92.1 58.5l9.5 18M131.9 58.5l-9.5 18"
    />
  </svg>
);

type Side = "west" | "east";

const CHOICES: Array<{
  side: Side;
  mode: ViewMode;
  name: string;
  description: string;
  Drawing: () => React.ReactElement;
}> = [
  {
    side: "west",
    mode: "board",
    name: "Afficher le plateau",
    description:
      "Pour l'écran projeté sur la table. En plein écran, avec la carte et rien d'autre.",
    Drawing: TableDrawing,
  },
  {
    side: "east",
    mode: "player",
    name: "Rejoindre en tant que joueur",
    description:
      "Pour jouer à distance ou depuis son téléphone, avec son personnage, les dés et le chat.",
    Drawing: PhoneDrawing,
  },
];

const shadeToward = (side: Side) =>
  `linear-gradient(to ${side === "west" ? "right" : "left"}, transparent 50%, ${
    ds.colors.bg
  }cc calc(50% + 4vmin))`;

/**
 * Première question posée à un appareil : montrer le plateau, ou jouer ?
 * L'aiguille hésite entre les deux, puis montre le choix qu'on regarde.
 */
export const WelcomeScreen = (props: {
  onChoose: (mode: ViewMode) => void;
  onLogout: () => void;
  /** Entré avec le mot de passe du MJ : son écran est à un clic. */
  isGameMaster: boolean;
}): React.ReactElement => {
  const [side, setSide] = React.useState<Side | null>(null);
  const [hasLooked, setHasLooked] = React.useState(false);
  const lookAt = (nextSide: Side) => {
    setSide(nextSide);
    setHasLooked(true);
  };
  const lookAway = () => setSide(null);

  return (
    <Stage>
      <Center>
        <SmallRose>
          <CompassRose />
        </SmallRose>
      </Center>
      <Content>
        <Center>
          <EmblemSpot>
            <Emblem
              size={EMBLEM_SIZE}
              needle={side ?? (hasLooked ? "north" : "search")}
            />
          </EmblemSpot>
        </Center>
        {CHOICES.map((choice) => (
          <Shade
            key={choice.side}
            data-is-on={side === choice.side}
            style={{ background: shadeToward(choice.side) }}
          />
        ))}
        <Question>Que fait cet écran ?</Question>
        <Choices>
          {CHOICES.map(({ mode, name, description, Drawing, ...choice }) => (
            <Choice
              key={mode}
              type="button"
              data-side={choice.side}
              data-is-aside={side !== null && side !== choice.side}
              onPointerEnter={() => lookAt(choice.side)}
              onPointerLeave={lookAway}
              onFocus={() => lookAt(choice.side)}
              onBlur={lookAway}
              onClick={() => {
                if (mode === "board") enterFullscreen();
                props.onChoose(mode);
              }}
            >
              <Drawing />
              <ChoiceName>{name}</ChoiceName>
              <span>{description}</span>
            </Choice>
          ))}
        </Choices>
        <Bottom>
          {props.isGameMaster ? (
            <Lead big href={buildTableUrl("/mj")}>
              <Icon.Crown boxSize="18px" />
              Mener la partie
            </Lead>
          ) : (
            <Remark>
              Cet appareil s'en souviendra. Vous êtes {nameGameMaster()} ?{" "}
              <a href={buildTableUrl("/mj")}>Mener la partie</a>
            </Remark>
          )}
          <Exits onLogout={props.onLogout} />
        </Bottom>
      </Content>
    </Stage>
  );
};
