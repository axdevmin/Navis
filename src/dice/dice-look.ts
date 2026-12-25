import * as THREE from "three";
import { DieKind, DieFace, getDieShape } from "./dice-shapes";

export const DICE_COLORS: Record<string, string> = {
  d4: "#16a34a",
  d6: "#2563eb",
  d8: "#9333ea",
  d10: "#ea580c",
  d12: "#db2777",
  d20: "#dc2626",
  d100: "#4f46e5",
};

const FONT = "'Inter Variable', Inter, 'Helvetica Neue', Arial, sans-serif";
const TILE = 256;
const COLUMNS = 8;
const ROWS = 4;

/** Rayon du plus grand cercle tenant dans la face : la place du chiffre. */
const getInnerRadius = ({ vertices, center }: DieFace) =>
  Math.min(
    ...vertices.map((a, i) => {
      const b = vertices[(i + 1) % vertices.length];
      return new THREE.Line3(a, b)
        .closestPointToPoint(center, true, new THREE.Vector3())
        .distanceTo(center);
    })
  );

const getOuterRadius = ({ vertices, center }: DieFace) =>
  Math.max(...vertices.map((p) => p.distanceTo(center)));

/** Position sur la face, en unités de tuile, y vers le haut. */
const toTile = (face: DieFace, point: THREE.Vector3): [number, number] => {
  const offset = point.clone().sub(face.center);
  const right = face.up.clone().cross(face.normal);
  const scale = 0.5 / getOuterRadius(face);
  return [offset.dot(right) * scale, offset.dot(face.up) * scale];
};

const createNumbersTexture = (faces: DieFace[]) => {
  const canvas = document.createElement("canvas");
  canvas.width = TILE * COLUMNS;
  canvas.height = TILE * ROWS;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";

  const write = (label: string, size: number) => {
    ctx.font = `800 ${size}px ${FONT}`;
    // centrage sur la hauteur réelle des chiffres
    ctx.fillText(label, 0, size * 0.36);
  };

  faces.forEach((face, index) => {
    const inner = (getInnerRadius(face) / getOuterRadius(face)) * TILE * 0.5;
    ctx.save();
    ctx.translate(
      ((index % COLUMNS) + 0.5) * TILE,
      (Math.floor(index / COLUMNS) + 0.5) * TILE
    );
    if (face.cornerLabels) {
      face.cornerLabels.forEach((label, corner) => {
        const [x, y] = toTile(face, face.vertices[corner]);
        ctx.save();
        ctx.rotate(Math.atan2(x, y));
        ctx.translate(0, -TILE * 0.23);
        write(label, 56);
        ctx.restore();
      });
    } else {
      const { label } = face;
      write(label, inner * (label.length > 1 ? 1.12 : 1.35));
      if (label === "6" || label === "9") {
        ctx.fillRect(-inner * 0.3, inner * 0.6, inner * 0.6, inner * 0.09);
      }
    }
    ctx.restore();
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 8;
  return texture;
};

const createGeometry = (faces: DieFace[]) => {
  const position: number[] = [];
  const normal: number[] = [];
  const corner: number[] = [];
  const uv: number[] = [];
  const edge: number[] = [];
  const faceIndex: number[] = [];

  faces.forEach((face, index) => {
    const push = (point: THREE.Vector3, edgeValue: number) => {
      const [x, y] = toTile(face, point);
      position.push(...point.toArray());
      normal.push(...face.normal.toArray());
      corner.push(...point.clone().normalize().toArray());
      uv.push(
        ((index % COLUMNS) + 0.5 + x) / COLUMNS,
        1 - (Math.floor(index / COLUMNS) + 0.5 - y) / ROWS
      );
      edge.push(edgeValue);
      faceIndex.push(index);
    };
    // en éventail depuis le centre : `edge` vaut 0 au centre et 1 sur les
    // arêtes, ce qui donne au shader la distance au bord
    face.vertices.forEach((a, i) => {
      push(face.center, 0);
      push(a, 1);
      push(face.vertices[(i + 1) % face.vertices.length], 1);
    });
  });

  const geometry = new THREE.BufferGeometry();
  const set = (name: string, values: number[], size: number) =>
    geometry.setAttribute(
      name,
      new THREE.BufferAttribute(new Float32Array(values), size)
    );
  set("position", position, 3);
  set("normal", normal, 3);
  set("corner", corner, 3);
  set("uv", uv, 2);
  set("edge", edge, 1);
  set("faceIndex", faceIndex, 1);
  return geometry;
};

type DieLook = { geometry: THREE.BufferGeometry; numbers: THREE.Texture };
const looks = new Map<DieKind, DieLook>();

/** Construit une fois par type de dé, puis gardé pour les lancers suivants. */
export const getDieLook = (kind: DieKind): DieLook => {
  let look = looks.get(kind);
  if (!look) {
    const { faces } = getDieShape(kind);
    look = {
      geometry: createGeometry(faces),
      numbers: createNumbersTexture(faces),
    };
    looks.set(kind, look);
  }
  return look;
};

/**
 * Le dé calcule son propre éclairage : la scène n'a qu'une lumière ambiante,
 * et en ajouter une changerait l'aspect des cartes.
 */
export const createDieMaterial = (
  kind: DieKind,
  color: string,
  value: string
) => {
  const { faces } = getDieShape(kind);
  // le d4 se lit à sa pointe, les autres sur une face
  let tip: THREE.Vector3 | null = null;
  for (const face of faces) {
    const corner = face.cornerLabels?.indexOf(value) ?? -1;
    if (corner !== -1) tip = face.vertices[corner];
  }
  return new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      color: { value: new THREE.Color(color) },
      numbers: { value: getDieLook(kind).numbers },
      winner: {
        value: tip ? -1 : faces.findIndex((face) => face.label === value),
      },
      tip: { value: tip ?? new THREE.Vector3() },
      // plus loin de la pointe, le chiffre appartient à un autre coin
      tipReach: { value: tip ? tip.length() * 0.8 : 0 },
      reveal: { value: 0 },
      opacity: { value: 1 },
    },
    vertexShader: `
      attribute vec3 corner;
      attribute float edge;
      attribute float faceIndex;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vCorner;
      varying vec3 vView;
      varying float vEdge;
      varying float vFace;
      varying vec3 vPosition;
      void main() {
        vPosition = position;
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        vUv = uv;
        vNormal = normalMatrix * normal;
        vCorner = normalMatrix * corner;
        vView = -viewPosition.xyz;
        vEdge = edge;
        vFace = faceIndex;
        gl_Position = projectionMatrix * viewPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 color;
      uniform sampler2D numbers;
      uniform float winner;
      uniform vec3 tip;
      uniform float tipReach;
      uniform float reveal;
      uniform float opacity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vCorner;
      varying vec3 vView;
      varying float vEdge;
      varying float vFace;
      varying vec3 vPosition;
      void main() {
        // les arêtes s'arrondissent : la normale y glisse vers l'extérieur
        float bevel = smoothstep(0.86, 1.0, vEdge);
        vec3 n = normalize(mix(normalize(vNormal), normalize(vCorner), bevel * 0.8));
        vec3 view = normalize(vView);
        vec3 light = normalize(vec3(-0.45, 0.75, 0.8));
        float diffuse = max(dot(n, light), 0.0);
        float shine = pow(max(dot(n, normalize(light + view)), 0.0), 48.0);
        float rim = pow(1.0 - max(dot(n, view), 0.0), 3.0);

        vec3 body = color * (0.38 + 0.78 * diffuse);
        body *= mix(1.1, 0.86, smoothstep(0.0, 0.85, vEdge));
        body = mix(body, color * 0.6 + 0.5, bevel * (0.2 + 0.45 * diffuse));

        float isWinner = 1.0 - step(0.5, abs(vFace - winner));
        body += isWinner * reveal * 0.12;
        float isWinningNumber = max(isWinner, 1.0 - step(tipReach, distance(vPosition, tip)));
        vec3 ink = mix(vec3(0.97) * (0.55 + 0.5 * diffuse), vec3(1.0, 0.88, 0.45), isWinningNumber * reveal);
        float number = texture2D(numbers, vUv).a;

        vec3 result = mix(body, ink, number);
        result += shine * 0.45 + rim * 0.18;
        gl_FragColor = vec4(result, opacity);
      }
    `,
  });
};

const createTexture = (
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void
) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d")!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.encoding = THREE.sRGBEncoding;
  return texture;
};

let glow: THREE.Texture | null = null;

/** Tache ronde aux bords doux : ombre du dé, halo et étincelles. */
export const getGlowTexture = () => {
  if (!glow) {
    glow = createTexture(128, 128, (ctx) => {
      const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      gradient.addColorStop(0, "rgba(255,255,255,1)");
      gradient.addColorStop(0.45, "rgba(255,255,255,0.55)");
      gradient.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 128, 128);
    });
  }
  return glow;
};

export const LABEL_RATIO = 640 / 144;

/** Étiquette « D20  17 » sous le dé, lisible sur n'importe quelle carte. */
export const createLabelTexture = (
  name: string,
  result: number,
  tone: "normal" | "critical" | "fumble"
) =>
  createTexture(640, 144, (ctx) => {
    const accent =
      tone === "critical" ? "#f5c451" : tone === "fumble" ? "#f87171" : "#fff";
    const caption =
      tone === "critical"
        ? "Critique !"
        : tone === "fumble"
        ? "Échec critique"
        : name;
    const captionFont = `600 44px ${FONT}`;
    const resultFont = `800 84px ${FONT}`;
    ctx.font = captionFont;
    const captionWidth = ctx.measureText(caption).width;
    ctx.font = resultFont;
    const resultWidth = ctx.measureText(String(result)).width;
    const width = captionWidth + resultWidth + 28 + 72;
    const left = (640 - width) / 2;

    const radius = 60;
    ctx.beginPath();
    ctx.arc(left + radius, 72, radius, Math.PI / 2, -Math.PI / 2);
    ctx.arc(left + width - radius, 72, radius, -Math.PI / 2, Math.PI / 2);
    ctx.closePath();
    ctx.fillStyle = "rgba(14,14,17,0.88)";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = tone === "normal" ? "rgba(255,255,255,0.18)" : accent;
    ctx.stroke();

    ctx.fillStyle = tone === "normal" ? "rgba(255,255,255,0.7)" : accent;
    ctx.font = captionFont;
    ctx.fillText(caption, left + 36, 88);
    ctx.fillStyle = accent;
    ctx.font = resultFont;
    ctx.fillText(String(result), left + 36 + captionWidth + 28, 102);
  });
