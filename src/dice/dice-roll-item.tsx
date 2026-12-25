import * as React from "react";
import * as THREE from "three";
import { useFrame, useThree } from "react-three-fiber";
import { createRandom, getDiceForRoll, getDieShape } from "./dice-shapes";
import {
  createDieMaterial,
  createLabelTexture,
  DICE_COLORS,
  getDieLook,
  getGlowTexture,
  LABEL_RATIO,
} from "./dice-look";

export type DiceRollEventData = {
  id: string;
  diceType: string;
  result: number;
};

const ROLL_MS = 1900;
const HOLD_MS = 3000;
const FADE_MS = 450;
const TOTAL_MS = ROLL_MS + HOLD_MS + FADE_MS;

/** Position de la caméra de la carte, fixe : c'est la carte qui bouge. */
const CAMERA_Z = 5;
const TABLE_Z = 1.2;
const RENDER_ORDER = 1000;
const SPARKS = 26;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

const prefersReducedMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** Hauteur du dé au-dessus de la table : trois rebonds de plus en plus bas. */
const getBounce = (t: number) => {
  const bounces: Array<[start: number, end: number, height: number]> = [
    [-0.3, 0.3, 1.1],
    [0.3, 0.58, 0.45],
    [0.58, 0.76, 0.15],
  ];
  for (const [start, end, height] of bounces) {
    if (t < end) {
      const x = (t - start) / (end - start);
      return 4 * height * x * (1 - x);
    }
  }
  return 0;
};

/**
 * Un lancer. Le résultat est connu d'avance (le serveur l'a tiré) : on part de
 * la pose finale et on déroule la rotation à l'envers, si bien que le dé roule
 * naturellement et s'arrête pile sur la bonne face.
 */
export const DiceRollItem = ({
  event,
  slot,
  onRemove,
}: {
  event: DiceRollEventData;
  /** Emplacement sur la table quand plusieurs lancers sont affichés. */
  slot: readonly [x: number, y: number];
  onRemove: () => void;
}): React.ReactElement => {
  const { invalidate } = useThree();
  const onRemoveRef = React.useRef(onRemove);
  onRemoveRef.current = onRemove;

  const tone =
    event.diceType !== "d20"
      ? "normal"
      : event.result === 20
      ? "critical"
      : event.result === 1
      ? "fumble"
      : "normal";

  const scene = React.useMemo(() => {
    const random = createRandom(event.id);
    const color = DICE_COLORS[event.diceType] ?? DICE_COLORS.d20;
    const root = new THREE.Group();
    root.position.set(slot[0], slot[1], TABLE_Z);
    // three trie d'abord par groupe : c'est lui qui place les dés devant la
    // météo, la nuit et le brouillard, eux aussi rangés dans des groupes
    root.renderOrder = RENDER_ORDER;
    const plane = new THREE.PlaneBufferGeometry(1, 1);
    const disposables: Array<{ dispose: () => void }> = [plane];

    const addPlane = (
      map: THREE.Texture,
      tint: string,
      order: number,
      additive = false
    ) => {
      const material = new THREE.MeshBasicMaterial({
        map,
        color: tint,
        transparent: true,
        opacity: 0,
        depthTest: false,
        depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(plane, material);
      mesh.renderOrder = RENDER_ORDER + order;
      root.add(mesh);
      disposables.push(material);
      return { mesh, material };
    };

    const accent = tone === "fumble" ? "#ef4444" : "#f5c451";
    const halo =
      tone === "normal" ? null : addPlane(getGlowTexture(), accent, 1);

    const rolled = getDiceForRoll(event.diceType, event.result);
    const side = random() < 0.5 ? -1 : 1;
    const dice = rolled.map(({ kind, value }, index) => {
      const shadow = addPlane(getGlowTexture(), "#000000", 0);
      const material = createDieMaterial(kind, color, value);
      disposables.push(material);
      const mesh = new THREE.Mesh(getDieLook(kind).geometry, material);
      mesh.renderOrder = RENDER_ORDER + 2 + index;
      root.add(mesh);

      const end = new THREE.Vector2(
        (index - (rolled.length - 1) / 2) * 1.35,
        0
      );
      const travel = new THREE.Vector2(
        -side * (3.6 + random()),
        1.2 + random() * 1.2
      );
      const direction = travel.clone().normalize();
      // un corps qui roule tourne autour de l'axe perpendiculaire à sa course
      const axis = new THREE.Vector3(-direction.y, direction.x, 0);
      // la face gagnante regarde le spectateur, où que le dé s'arrête, avec
      // une légère inclinaison pour qu'on voie aussi les faces voisines
      const toCamera = new THREE.Vector3(
        -slot[0] - end.x,
        -slot[1] - end.y,
        CAMERA_Z - TABLE_Z
      ).normalize();
      const rest = new THREE.Quaternion()
        .setFromUnitVectors(new THREE.Vector3(0, 0, 1), toCamera)
        .multiply(
          new THREE.Quaternion().setFromEuler(
            new THREE.Euler(
              0.1,
              (random() - 0.5) * 0.24,
              (random() - 0.5) * 0.3
            )
          )
        )
        .multiply(getDieShape(kind).poses.get(value) ?? new THREE.Quaternion());
      return {
        shadow,
        material,
        mesh,
        end,
        travel,
        axis,
        rest,
        turns: (2.4 + random() * 0.8) * Math.PI * 2,
      };
    });

    const sparks =
      tone === "critical"
        ? Array.from({ length: SPARKS }, () => ({
            ...addPlane(getGlowTexture(), accent, 6, true),
            angle: random() * Math.PI * 2,
            distance: 0.9 + random() * 1.3,
            size: 0.06 + random() * 0.1,
          }))
        : [];

    const labelTexture = createLabelTexture(
      event.diceType.toUpperCase(),
      event.result,
      tone
    );
    disposables.push(labelTexture);
    const label = addPlane(labelTexture, "#ffffff", 7);

    return { root, dice, halo, sparks, label, disposables };
    // un lancer ne change jamais une fois reçu
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(
    () => () => scene.disposables.forEach((item) => item.dispose()),
    [scene]
  );

  const startRef = React.useRef<number | null>(null);
  const isStill = React.useMemo(prefersReducedMotion, []);

  React.useEffect(() => {
    const timer = setTimeout(() => onRemoveRef.current(), TOTAL_MS);
    return () => clearTimeout(timer);
  }, []);

  useFrame(() => {
    const now = performance.now();
    startRef.current = startRef.current ?? now;
    const elapsed = now - startRef.current + (isStill ? ROLL_MS : 0);
    const t = clamp01(elapsed / ROLL_MS);
    const left = Math.pow(1 - t, 2.4);
    const reveal = clamp01((elapsed - ROLL_MS) / 260);
    const opacity = 1 - clamp01((elapsed - ROLL_MS - HOLD_MS) / FADE_MS);

    for (const die of scene.dice) {
      const height = getBounce(t);
      const x = die.end.x - die.travel.x * left;
      const y = die.end.y - die.travel.y * left;
      die.mesh.position.set(x, y, height);
      die.mesh.quaternion
        .setFromAxisAngle(die.axis, -die.turns * left)
        .multiply(die.rest);
      // petit sursaut au moment où le résultat se dévoile
      die.mesh.scale.setScalar(1 + 0.08 * Math.sin(reveal * Math.PI));
      die.material.uniforms.reveal.value = reveal;
      die.material.uniforms.opacity.value = opacity;
      // plus le dé est haut, plus son ombre s'éloigne et s'estompe
      die.shadow.mesh.position.set(
        x + 0.1 + height * 0.35,
        y - 0.14 - height * 0.4,
        0
      );
      die.shadow.mesh.scale.setScalar(2.05 + height * 0.7);
      die.shadow.material.opacity = (0.75 / (1 + height * 1.4)) * opacity;
    }

    if (scene.halo) {
      const pulse = 1 + 0.06 * Math.sin((elapsed - ROLL_MS) / 180);
      scene.halo.mesh.scale.setScalar(3.4 * (0.5 + 0.5 * reveal) * pulse);
      scene.halo.material.opacity = 0.85 * reveal * opacity;
    }

    const burst = clamp01((elapsed - ROLL_MS) / 1100);
    for (const spark of scene.sparks) {
      const reach = 0.5 + spark.distance * (1 - Math.pow(1 - burst, 3));
      spark.mesh.position.set(
        Math.cos(spark.angle) * reach,
        Math.sin(spark.angle) * reach - burst * burst * 0.35,
        0.2
      );
      spark.mesh.scale.setScalar(spark.size * (1.6 - burst));
      spark.material.opacity = burst > 0 ? 1 - burst : 0;
    }

    const rise = 1 - Math.pow(1 - reveal, 3);
    scene.label.mesh.position.set(0, -1.12 - 0.12 * (1 - rise), 0.2);
    scene.label.mesh.scale.set(0.42 * LABEL_RATIO, 0.42, 1);
    scene.label.material.opacity = rise * opacity;

    // le canvas ne se redessine qu'à la demande
    invalidate();
  });

  return <primitive object={scene.root} />;
};
