import * as THREE from "three";

export type DieKind =
  | "d4"
  | "d6"
  | "d8"
  | "d10"
  | "d12"
  | "d20"
  /** dé des dizaines d'un d100 : 00, 10… 90 */
  | "tens"
  /** dé des unités d'un d100 : 0 à 9 */
  | "units";

export type DieFace = {
  /** Sommets dans l'ordre, vus de l'extérieur. */
  vertices: THREE.Vector3[];
  center: THREE.Vector3;
  normal: THREE.Vector3;
  /** Haut du chiffre écrit sur la face. */
  up: THREE.Vector3;
  label: string;
  /** d4 seulement : un chiffre par coin, dans l'ordre des sommets. */
  cornerLabels: string[] | null;
};

export type DieShape = {
  kind: DieKind;
  faces: DieFace[];
  /** Pose dans laquelle chaque valeur est lisible, face à la caméra. */
  poses: Map<string, THREE.Quaternion>;
};

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const getVertices = (kind: DieKind): THREE.Vector3[] => {
  const phi = (1 + Math.sqrt(5)) / 2;
  const signs = [-1, 1];
  const vertices: THREE.Vector3[] = [];
  switch (kind) {
    case "d4":
      return [v(1, 1, 1), v(-1, -1, 1), v(-1, 1, -1), v(1, -1, -1)];
    case "d6":
      for (const x of signs)
        for (const y of signs) for (const z of signs) vertices.push(v(x, y, z));
      return vertices;
    case "d8":
      for (const s of signs) vertices.push(v(s, 0, 0), v(0, s, 0), v(0, 0, s));
      return vertices;
    case "d12":
      for (const x of signs)
        for (const y of signs) for (const z of signs) vertices.push(v(x, y, z));
      for (const a of signs)
        for (const b of signs)
          vertices.push(
            v(0, a / phi, b * phi),
            v(a / phi, b * phi, 0),
            v(a * phi, 0, b / phi)
          );
      return vertices;
    case "d20":
      for (const a of signs)
        for (const b of signs)
          vertices.push(v(0, a, b * phi), v(a, b * phi, 0), v(a * phi, 0, b));
      return vertices;
    case "d10":
    case "tens":
    case "units": {
      const height = 1.08;
      // hauteur de la ceinture pour que les faces soient bien planes
      const cos = Math.cos(Math.PI / 5);
      const belt = (height * (1 - cos)) / (1 + cos);
      for (let i = 0; i < 10; i++) {
        const angle = (i * Math.PI) / 5;
        vertices.push(
          v(Math.cos(angle), i % 2 === 0 ? belt : -belt, Math.sin(angle))
        );
      }
      return [v(0, height, 0), v(0, -height, 0), ...vertices];
    }
  }
};

const RADIUS: Record<DieKind, number> = {
  d4: 0.78,
  d6: 0.74,
  d8: 0.72,
  d10: 0.72,
  d12: 0.7,
  d20: 0.74,
  tens: 0.68,
  units: 0.68,
};

/** Faces d'un solide convexe, retrouvées à partir de ses seuls sommets. */
const getFaces = (
  points: THREE.Vector3[]
): Array<{ normal: THREE.Vector3; vertices: THREE.Vector3[] }> => {
  const faces: Array<{ normal: THREE.Vector3; vertices: THREE.Vector3[] }> = [];
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++)
      for (let k = j + 1; k < points.length; k++) {
        const normal = points[j]
          .clone()
          .sub(points[i])
          .cross(points[k].clone().sub(points[i]));
        if (normal.lengthSq() < 1e-9) continue;
        normal.normalize();
        // les solides sont centrés : la normale sortante s'éloigne de l'origine
        if (normal.dot(points[i]) < 0) normal.negate();
        const offset = normal.dot(points[i]);
        if (points.some((p) => normal.dot(p) > offset + 1e-5)) continue;
        if (faces.some((face) => face.normal.dot(normal) > 1 - 1e-5)) continue;

        const vertices = points.filter(
          (p) => Math.abs(normal.dot(p) - offset) < 1e-5
        );
        const center = getCenter(vertices);
        const axisX = vertices[0].clone().sub(center).normalize();
        const axisY = normal.clone().cross(axisX);
        const angleOf = (p: THREE.Vector3) => {
          const d = p.clone().sub(center);
          return Math.atan2(d.dot(axisY), d.dot(axisX));
        };
        vertices.sort((a, b) => angleOf(a) - angleOf(b));
        faces.push({ normal, vertices });
      }
  return faces;
};

const getCenter = (vertices: THREE.Vector3[]) =>
  vertices
    .reduce((sum, p) => sum.add(p), new THREE.Vector3())
    .divideScalar(vertices.length);

/** Pose où `direction` regarde la caméra (+Z) et `up` pointe vers le haut. */
const getPose = (direction: THREE.Vector3, up: THREE.Vector3) => {
  const z = direction.clone().normalize();
  const y = up.clone().addScaledVector(z, -up.dot(z)).normalize();
  const x = y.clone().cross(z);
  return new THREE.Quaternion()
    .setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z))
    .invert();
};

const getLabels = (kind: DieKind): string[] => {
  switch (kind) {
    case "tens":
      return Array.from({ length: 10 }, (_, i) => (i === 0 ? "00" : `${i}0`));
    case "units":
      return Array.from({ length: 10 }, (_, i) => String(i));
    default:
      return Array.from({ length: Number(kind.slice(1)) }, (_, i) =>
        String(i + 1)
      );
  }
};

const buildShape = (kind: DieKind): DieShape => {
  const raw = getVertices(kind);
  const scale = RADIUS[kind] / Math.max(...raw.map((p) => p.length()));
  const points = raw.map((p) => p.multiplyScalar(scale));
  const labels = getLabels(kind);
  const rawFaces = getFaces(points);
  const faceLabels = new Array<string>(rawFaces.length).fill("");
  const poses: DieShape["poses"] = new Map();

  if (kind !== "d4") {
    // comme sur un vrai dé, deux faces opposées ont toujours la même somme
    let rank = 0;
    rawFaces.forEach((face, index) => {
      if (faceLabels[index] !== "") return;
      const opposite = rawFaces.findIndex(
        (other) => other.normal.dot(face.normal) < -1 + 1e-5
      );
      const low = labels[rank];
      const high = labels[labels.length - 1 - rank];
      faceLabels[index] = rank % 2 === 0 ? low : high;
      faceLabels[opposite] = rank % 2 === 0 ? high : low;
      rank++;
    });
  }

  const faces = rawFaces.map(({ normal, vertices }, index): DieFace => {
    const center = getCenter(vertices);
    const isKite = vertices.length === 4 && kind !== "d6";
    const top =
      kind === "d6"
        ? vertices[0].clone().add(vertices[1]).multiplyScalar(0.5)
        : isKite
        ? // la pointe du d10 est son sommet le plus loin du centre de la face
          vertices.reduce((a, b) =>
            b.distanceTo(center) > a.distanceTo(center) ? b : a
          )
        : vertices[0];
    const up = top.clone().sub(center).normalize();
    if (kind !== "d4") poses.set(faceLabels[index], getPose(normal, up));
    return {
      vertices,
      center,
      normal,
      up,
      label: faceLabels[index],
      cornerLabels:
        kind === "d4"
          ? vertices.map((vertex) => labels[points.indexOf(vertex)])
          : null,
    };
  });

  if (kind === "d4") {
    // un d4 se lit à sa pointe : les trois faces visibles y portent le résultat
    points.forEach((point, index) =>
      poses.set(labels[index], getPose(point, points[(index + 1) % 4]))
    );
  }

  return { kind, faces, poses };
};

const shapes = new Map<DieKind, DieShape>();

export const getDieShape = (kind: DieKind): DieShape => {
  let shape = shapes.get(kind);
  if (!shape) {
    shape = buildShape(kind);
    shapes.set(kind, shape);
  }
  return shape;
};

/** Dés à lancer, et valeur sur laquelle chacun s'arrête. */
export const getDiceForRoll = (
  diceType: string,
  result: number
): Array<{ kind: DieKind; value: string }> => {
  if (diceType === "d100") {
    // 100 se lit « 00 » et « 0 »
    const tens = Math.floor((result % 100) / 10);
    return [
      { kind: "tens", value: tens === 0 ? "00" : `${tens}0` },
      { kind: "units", value: String(result % 10) },
    ];
  }
  return [{ kind: diceType as DieKind, value: String(result) }];
};

/** Suite pseudo-aléatoire tirée de l'id : même lancer chez tout le monde. */
export const createRandom = (seed: string) => {
  let state = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    state = Math.imul(state ^ seed.charCodeAt(i), 16777619);
  }
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
