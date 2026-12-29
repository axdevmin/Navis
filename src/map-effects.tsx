import * as React from "react";
import * as THREE from "three";
import { useFrame } from "react-three-fiber";
import type { MapEffect, MapEffectType } from "../server/map-effects";
import { PlayerPreviewContext } from "./player-preview-context";
import type { LightSource } from "./light-sources";

/**
 * Chez le MJ, les effets tels qu'il vient de les modifier, sans attendre le
 * serveur ; null ailleurs.
 */
export const MapEffectsContext =
  React.createContext<ReadonlyArray<MapEffect> | null>(null);

const NO_EFFECTS: ReadonlyArray<MapEffect> = [];

/** Les effets à dessiner sur cet écran. */
export const useShownEffects = (
  /** Absents un instant quand une autre requête annonce la carte d'abord. */
  saved: ReadonlyArray<MapEffect> | undefined
): ReadonlyArray<MapEffect> => {
  const edited = React.useContext(MapEffectsContext);
  const preview = React.useContext(PlayerPreviewContext);
  const effects = edited ?? saved ?? NO_EFFECTS;
  return React.useMemo(
    () =>
      preview
        ? effects.filter((effect) => effect.isVisibleForPlayers)
        : effects,
    [preview, effects]
  );
};

/** Ce qui brûle ou brille éclaire aussi la nuit ; null : l'eau. */
export const getEffectLight = (effect: MapEffect): LightSource | null => {
  const base = { id: "magic" as const, label: "", defaultRadius: 0 };
  switch (effect.type) {
    case "fire":
      return { ...base, color: [1, 0.5, 0.18], flicker: 0.14, flickerSpeed: 8 };
    case "explosion":
      return { ...base, color: [1, 0.55, 0.25], flicker: 0.1, flickerSpeed: 3 };
    case "lightning":
      return { ...base, color: [0.55, 0.7, 1], flicker: 0.1, flickerSpeed: 5 };
    case "seal": {
      const { r, g, b } = new THREE.Color(effect.color);
      return { ...base, color: [r, g, b], flicker: 0.06, flickerSpeed: 1.6 };
    }
    default:
      return null;
  }
};

const SHADER_IDS: Record<MapEffectType, number> = {
  fire: 0,
  explosion: 1,
  lightning: 2,
  water: 3,
  seal: 4,
};

/** Le dessin déborde un peu du rayon : flammes, lueur. */
const OVERFLOW = 1.25;

const vertexShader = `
  varying vec2 vPoint;
  varying vec2 vOnMap;
  uniform vec3 uPlacement; // centre, côté
  uniform vec2 uMapHalfSize;
  void main() {
    // de -1 à 1 sur la carte : rien ne se dessine au-delà
    vOnMap = (uPlacement.xy + position.xy * uPlacement.z) / uMapHalfSize;
    // 1 : le rayon choisi par le MJ
    vPoint = (uv - 0.5) * 2.0 * ${OVERFLOW.toFixed(2)};
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = `
  precision highp float;
  uniform float uTime;
  uniform float uIntensity;
  uniform float uOpacity;
  uniform float uSeed;
  uniform vec3 uColor;
  varying vec2 vPoint;
  varying vec2 vOnMap;

  const float TAU = 6.28318;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }
  float fbm(vec2 p) {
    float sum = 0.0;
    float amplitude = 0.5;
    for (int i = 0; i < 4; i++) {
      sum += amplitude * noise(p);
      p = p * 2.03 + 17.0;
      amplitude *= 0.5;
    }
    return sum;
  }
  // 1 avant « from », 0 après « to »
  float fall(float from, float to, float x) {
    return 1.0 - smoothstep(from, to, x);
  }
  mat2 turn(float angle) {
    float c = cos(angle);
    float s = sin(angle);
    return mat2(c, -s, s, c);
  }

  vec3 flameColor(float heat) {
    vec3 color = mix(vec3(0.5, 0.05, 0.0), vec3(1.0, 0.38, 0.04), smoothstep(0.1, 0.45, heat));
    color = mix(color, vec3(1.0, 0.8, 0.28), smoothstep(0.45, 0.85, heat));
    return mix(color, vec3(1.0, 0.97, 0.82), smoothstep(0.85, 1.3, heat));
  }

  #if EFFECT == 0
  vec4 draw(vec2 p, float r, float t) {
    vec2 q = p * 3.0 + uSeed;
    float n = fbm(q + vec2(0.0, -t * 1.5) + 0.7 * fbm(q * 1.6 - vec2(t * 0.3, t * 0.8)));
    float heat = (1.0 - r) * 1.1 + (n - 0.5) * 1.7 + (uIntensity - 0.5) * 0.5;
    heat *= fall(0.7, 1.2, r);
    return vec4(flameColor(heat), smoothstep(0.08, 0.38, heat));
  }
  #elif EFFECT == 1
  vec4 draw(vec2 p, float r, float t) {
    // une déflagration, puis le calme : la suivante arrive 3,5 s plus tard
    float age = mod(t, 3.5) / 1.1;
    float front = 1.0 - pow(1.0 - clamp(age, 0.0, 1.0), 3.0);
    float n = fbm(p * 4.0 + uSeed + age * 0.4);
    float edge = r + (n - 0.5) * 0.5;
    float body = fall(front - 0.35, front, edge);
    float heat = body * fall(0.15, 0.95, age) * (0.7 + n);
    float smoke = body * fall(0.7, 2.1, age) * 0.6;
    float shock = fall(0.0, 0.07, abs(r - front * 1.1)) * fall(0.0, 0.8, age);
    float scorch = fall(0.2, 0.85, edge) * 0.8;
    vec3 color = mix(vec3(0.05, 0.04, 0.035), vec3(0.24, 0.21, 0.19), smoke);
    float alpha = max(scorch, smoke);
    float fire = smoothstep(0.08, 0.4, heat);
    color = mix(color, flameColor(heat * 1.2), fire);
    color = mix(color, vec3(1.0, 0.92, 0.75), shock * 0.8);
    return vec4(color, max(max(alpha, fire), shock * 0.7));
  }
  #elif EFFECT == 2
  float arcs(vec2 p, float r, float slot) {
    float total = 0.0;
    for (int i = 0; i < 6; i++) {
      float k = float(i);
      vec2 d = turn(TAU * (k / 6.0 + hash(vec2(k, slot)) * 0.16) + uSeed) * p;
      float wobble = (fbm(vec2(d.x * 5.0 + k * 7.0, slot * 3.1 + k)) - 0.47) * 0.8;
      wobble *= smoothstep(0.0, 0.35, d.x);
      float on = step(0.3, hash(vec2(slot, k + 3.0)));
      total += on * step(0.0, d.x) * fall(0.65, 1.0, d.x)
        * 0.014 / (abs(d.y - wobble) + 0.008);
    }
    return total;
  }
  vec4 draw(vec2 p, float r, float t) {
    // les éclairs se relaient en fondu, sans clignoter d'un bloc
    float slot = floor(t * 3.0);
    float blend = smoothstep(0.5, 1.0, fract(t * 3.0));
    float total = mix(arcs(p, r, slot), arcs(p, r, slot + 1.0), blend);
    float glow = fall(0.0, 1.0, r) * (0.34 + 0.06 * sin(t * 2.0));
    vec3 color = mix(vec3(0.3, 0.46, 1.0), vec3(0.93, 0.97, 1.0), clamp(total * 0.7, 0.0, 1.0));
    return vec4(color, clamp(total * 0.8 + glow, 0.0, 1.0) * fall(0.9, 1.15, r));
  }
  #elif EFFECT == 3
  vec4 draw(vec2 p, float r, float t) {
    float w = fbm(p * 2.6 + uSeed + t * 0.12);
    float edge = r + (w - 0.5) * 0.4;
    float a = noise(p * 5.0 + uSeed + vec2(t * 0.35, t * 0.2));
    float b = noise(p * 5.0 - vec2(t * 0.25, t * 0.3) + 10.0);
    float shine = pow(1.0 - abs(a - b), 9.0);
    float waves = 0.5 + 0.5 * sin(r * 20.0 - t * 2.2 + w * 5.0);
    vec3 color = mix(vec3(0.03, 0.2, 0.34), vec3(0.1, 0.46, 0.62), w * 1.2);
    color += shine * 0.24 + waves * 0.05;
    float foam = fall(0.0, 0.05, abs(edge - 0.86 - 0.02 * sin(t)));
    color = mix(color, vec3(0.85, 0.95, 1.0), foam * 0.55);
    return vec4(color, fall(0.86, 0.93, edge) * 0.84);
  }
  #else
  float stroke(float distance, float width) {
    return fall(width, width + 0.014, abs(distance));
  }
  float triangle(vec2 p, float r, float angle) {
    float seg = TAU / 3.0;
    float a = atan(p.x, p.y) + angle;
    float side = cos(floor(0.5 + a / seg) * seg - a) * r;
    return stroke(side - 0.305, 0.008) * fall(0.61, 0.63, r);
  }
  float runes(vec2 p, float r, float t) {
    float cells = 18.0;
    float a = (atan(p.y, p.x) / TAU + 0.5) * cells + t * 0.16;
    float id = mod(floor(a), cells);
    vec2 q = vec2(fract(a) - 0.5, (r - 0.66) / 0.18);
    if (q.y < 0.0 || q.y > 1.0) return 0.0;
    float width = 0.05;
    float lean = hash(vec2(id, uSeed)) > 0.5 ? 0.5 : -0.5;
    float glyph = stroke(q.x + 0.12, width);
    glyph = max(glyph, stroke(q.x + 0.12 - abs(q.y - 0.5) * lean, width));
    if (hash(vec2(id, 4.0)) > 0.4) {
      glyph = max(glyph, stroke(q.x - q.y * 0.4 + 0.12, width));
    }
    if (hash(vec2(id, 9.0)) > 0.6) {
      glyph = max(glyph, stroke(q.y - 0.5, 0.06) * step(abs(q.x), 0.25));
    }
    return glyph * step(abs(q.x), 0.36);
  }
  vec4 draw(vec2 p, float r, float t) {
    float pulse = 0.5 + 0.5 * sin(t * 1.3);
    float lines = stroke(r - 0.97, 0.012);
    lines = max(lines, stroke(r - 0.9, 0.005));
    lines = max(lines, stroke(r - 0.61, 0.008));
    lines = max(lines, stroke(r - 0.17, 0.007));
    lines = max(lines, triangle(p, r, t * 0.12));
    lines = max(lines, triangle(p, r, t * 0.12 + TAU / 6.0));
    lines = max(lines, runes(p, r, t));
    float halo = fall(0.0, 0.09, abs(r - 0.97)) * 0.5 + fall(0.1, 1.05, r) * 0.24;
    vec3 color = mix(uColor, vec3(1.0), lines * 0.45);
    return vec4(color, clamp(lines * (0.75 + 0.25 * pulse) + halo * (0.6 + 0.4 * pulse), 0.0, 1.0));
  }
  #endif

  void main() {
    if (max(abs(vOnMap.x), abs(vOnMap.y)) > 1.0) discard;
    vec4 color = draw(vPoint, length(vPoint), uTime);
    gl_FragColor = vec4(color.rgb, color.a * mix(0.4, 1.0, uIntensity) * uOpacity);
  }
`;

const ignoreRaycast = () => null;

type Placed = {
  effect: MapEffect;
  /** Centre et rayon dans le repère de la scène. */
  position: [number, number];
  radius: number;
  /** La carte, dans le même repère : l'effet s'arrête à ses bords. */
  mapSize: { width: number; height: number };
  renderOrder: number;
  opacity?: number;
};

export const MapEffectMesh = (props: Placed): React.ReactElement => {
  const { effect, position, radius } = props;
  const material = React.useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        defines: { EFFECT: SHADER_IDS[effect.type] },
        uniforms: {
          uTime: { value: 0 },
          uIntensity: { value: 1 },
          uOpacity: { value: 1 },
          uSeed: { value: 0 },
          uPlacement: { value: new THREE.Vector3() },
          uMapHalfSize: { value: new THREE.Vector2() },
          uColor: { value: new THREE.Color() },
        },
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    [effect.type]
  );

  // deux feux voisins ne doivent pas danser à l'identique
  const seed = React.useMemo(
    () =>
      Array.from(effect.id).reduce(
        (sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 97,
        7
      ) / 10,
    [effect.id]
  );
  const side = radius * 2 * OVERFLOW;
  const { uniforms } = material;
  uniforms.uPlacement.value.set(position[0], position[1], side);
  uniforms.uMapHalfSize.value.set(
    props.mapSize.width / 2,
    props.mapSize.height / 2
  );
  uniforms.uIntensity.value = effect.intensity;
  uniforms.uOpacity.value = props.opacity ?? 1;
  uniforms.uSeed.value = seed;
  uniforms.uColor.value.set(effect.color);
  useFrame(({ clock }) => {
    uniforms.uTime.value = clock.getElapsedTime() + seed;
  });

  return (
    <mesh
      position={[position[0], position[1], 0]}
      scale={[side, side, 1]}
      renderOrder={props.renderOrder}
      // le clic traverse : la carte et les tokens restent maîtres du geste
      raycast={ignoreRaycast}
    >
      <planeBufferGeometry attach="geometry" args={[1, 1]} />
      <primitive attach="material" object={material} />
    </mesh>
  );
};
