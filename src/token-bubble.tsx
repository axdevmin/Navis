import * as React from "react";
import * as THREE from "three";
import { ds } from "./design-system";
import { wrapText } from "./wrap-text";

/** Dimensions du dessin, rapportées à un texte de 1. */
const FONT_SIZE = 48;
const LINE_HEIGHT = 1.28;
const PADDING_X = 0.8;
const PADDING_Y = 0.55;
const TAIL = 0.75;
const MAX_LINE_WIDTH = 13;
const FONT = `600 ${FONT_SIZE}px ${ds.font.sans}`;

const drawBubble = (text: string, isBelow: boolean) => {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  ctx.font = FONT;
  const lines = wrapText(
    text,
    MAX_LINE_WIDTH * FONT_SIZE,
    (part) => ctx.measureText(part).width
  );
  const textWidth = Math.max(...lines.map((it) => ctx.measureText(it).width));
  // assez large pour que la pointe parte d'un bord droit
  const width = Math.ceil(
    Math.max(textWidth, FONT_SIZE * 1.4) + PADDING_X * 2 * FONT_SIZE
  );
  const boxHeight = Math.ceil(
    (lines.length * LINE_HEIGHT + PADDING_Y * 2) * FONT_SIZE
  );
  const tail = TAIL * FONT_SIZE;
  canvas.width = width;
  canvas.height = Math.ceil(boxHeight + tail);

  // changer la taille du canevas remet la police à zéro
  ctx.font = FONT;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const top = isBelow ? tail : 0;
  const radius = Math.min(FONT_SIZE * 0.8, boxHeight / 2);
  ctx.fillStyle = "#f7f1e3";
  ctx.beginPath();
  ctx.moveTo(radius, top);
  ctx.arcTo(width, top, width, top + boxHeight, radius);
  ctx.arcTo(width, top + boxHeight, 0, top + boxHeight, radius);
  ctx.arcTo(0, top + boxHeight, 0, top, radius);
  ctx.arcTo(0, top, width, top, radius);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  const base = isBelow ? top + 1 : boxHeight - 1;
  ctx.moveTo(width / 2 - tail * 0.55, base);
  ctx.lineTo(width / 2 + tail * 0.55, base);
  ctx.lineTo(width / 2, isBelow ? 0 : canvas.height);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#1c1917";
  lines.forEach((line, index) => {
    ctx.fillText(
      line,
      width / 2,
      top + (PADDING_Y + (index + 0.5) * LINE_HEIGHT) * FONT_SIZE
    );
  });

  const texture = new THREE.CanvasTexture(canvas);
  // pas une puissance de deux : sans mipmaps, WebGL 1 ne la redimensionne pas
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return {
    texture,
    width: width / FONT_SIZE,
    height: canvas.height / FONT_SIZE,
  };
};

const ignoreRaycast = () => null;

/** Ce que dit un token : la pointe de la bulle est à l'origine. */
export const TokenBubble = (props: {
  text: string;
  /** Hauteur du texte, dans le repère de la scène. */
  fontSize: number;
  /** Sous le token : au-dessus, elle sortirait de la carte. */
  isBelow: boolean;
  renderOrder: number;
}): React.ReactElement => {
  const drawing = React.useMemo(
    () => drawBubble(props.text, props.isBelow),
    [props.text, props.isBelow]
  );
  React.useEffect(() => () => drawing.texture.dispose(), [drawing]);

  const width = drawing.width * props.fontSize;
  const height = drawing.height * props.fontSize;
  return (
    <mesh
      position={[0, ((props.isBelow ? -1 : 1) * height) / 2, 0]}
      scale={[width, height, 1]}
      renderOrder={props.renderOrder}
      // le clic traverse : on peut attraper ce qui est dessous
      raycast={ignoreRaycast}
    >
      <planeBufferGeometry attach="geometry" args={[1, 1]} />
      <meshBasicMaterial
        attach="material"
        map={drawing.texture}
        transparent
        depthTest={false}
        depthWrite={false}
      />
    </mesh>
  );
};
