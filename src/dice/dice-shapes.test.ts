import * as THREE from "three";
import { DieKind, getDiceForRoll, getDieShape } from "./dice-shapes";

const FACES: Record<DieKind, [count: number, sides: number]> = {
  d4: [4, 3],
  d6: [6, 4],
  d8: [8, 3],
  d10: [10, 4],
  d12: [12, 5],
  d20: [20, 3],
  tens: [10, 4],
  units: [10, 4],
};
const kinds = Object.keys(FACES) as DieKind[];
const camera = new THREE.Vector3(0, 0, 1);

it.each(kinds)("%s a le bon nombre de faces, toutes numérotées", (kind) => {
  const { faces, poses } = getDieShape(kind);
  const [count, sides] = FACES[kind];
  expect(faces).toHaveLength(count);
  expect(poses.size).toBe(count);
  for (const face of faces) expect(face.vertices).toHaveLength(sides);
});

it.each(kinds.filter((kind) => kind !== "d4"))(
  "%s présente la face du résultat à la caméra, chiffre à l'endroit",
  (kind) => {
    const { faces, poses } = getDieShape(kind);
    poses.forEach((pose, value) => {
      const facing = faces.reduce((a, b) =>
        b.normal.clone().applyQuaternion(pose).z >
        a.normal.clone().applyQuaternion(pose).z
          ? b
          : a
      );
      expect(facing.label).toBe(value);
      expect(facing.normal.clone().applyQuaternion(pose).z).toBeCloseTo(1);
      expect(facing.up.clone().applyQuaternion(pose).y).toBeCloseTo(1);
    });
  }
);

it.each(["d6", "d8", "d10", "d12", "d20"] as DieKind[])(
  "%s : deux faces opposées ont toujours la même somme",
  (kind) => {
    const { faces } = getDieShape(kind);
    for (const face of faces) {
      const opposite = faces.find((f) => f.normal.dot(face.normal) < -0.999)!;
      expect(Number(face.label) + Number(opposite.label)).toBe(
        faces.length + 1
      );
    }
  }
);

it("d4 : les trois faces visibles portent le résultat à la pointe", () => {
  const { faces, poses } = getDieShape("d4");
  poses.forEach((pose, value) => {
    const visible = faces.filter(
      (f) => f.normal.clone().applyQuaternion(pose).dot(camera) > 0
    );
    expect(visible).toHaveLength(3);
    for (const face of visible) {
      const tip = face.vertices.findIndex(
        (p) => p.clone().normalize().applyQuaternion(pose).dot(camera) > 0.999
      );
      expect(face.cornerLabels![tip]).toBe(value);
    }
  });
});

it("un d100 se lance avec deux dés à dix faces", () => {
  const read = (n: number) => getDiceForRoll("d100", n).map((d) => d.value);
  expect(read(100)).toEqual(["00", "0"]);
  expect(read(7)).toEqual(["00", "7"]);
  expect(read(10)).toEqual(["10", "0"]);
  expect(read(99)).toEqual(["90", "9"]);
});
