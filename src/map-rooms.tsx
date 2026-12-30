import * as React from "react";
import * as THREE from "three";
import { useFrame } from "react-three-fiber";
import { Point, roomVertices } from "./room-geometry";

/**
 * Pièce tracée par le MJ : un polygone qu'il peut révéler d'un clic et qui
 * peut être abritée de la météo (intérieur d'un bâtiment).
 */
export type MapRoom = {
  id: string;
  name: string;
  /** Sommets à plat : [x1, y1, x2, y2, …] en pixels de l'image. */
  points: ReadonlyArray<number>;
  hasWeather: boolean;
  /** La pièce est éclairée de l'intérieur (visible la nuit). */
  hasLight?: boolean;
  /** Porte fermée : la vision des tokens n'entre pas dans la pièce. */
  blocksVision?: boolean;
};

/**
 * Masque de polygones (repère de la scène) pour un shader : blanc dedans,
 * noir dehors, bords légèrement adoucis. `null` s'il n'y a rien.
 */
export const createPolygonMaskTexture = (
  polygons: ReadonlyArray<ReadonlyArray<readonly [number, number]>>,
  dimensions: { width: number; height: number },
  softness = 4
): THREE.CanvasTexture | null => {
  if (polygons.length === 0) return null;
  const width = 512;
  const height = Math.max(
    1,
    Math.round((512 * dimensions.height) / dimensions.width)
  );
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "#ffffff";
  ctx.shadowBlur = softness;
  for (const polygon of polygons) {
    ctx.beginPath();
    polygon.forEach(([x, y], index) => {
      const cx = (x / dimensions.width + 0.5) * width;
      const cy = (0.5 - y / dimensions.height) * height;
      if (index === 0) ctx.moveTo(cx, cy);
      else ctx.lineTo(cx, cy);
    });
    ctx.closePath();
    ctx.fill();
  }
  return new THREE.CanvasTexture(canvas);
};

const WEATHER_STENCIL_REF = 1;

/**
 * Empêche la météo de s'afficher dans les pièces abritées.
 *
 * Les polygones abrités sont écrits dans le tampon « stencil » (sans rien
 * dessiner à l'écran), puis chaque matériau de la météo est réglé pour ne
 * dessiner que là où ce tampon est vide. Tokens, carte et brouillard ne sont
 * pas concernés.
 */
export const WeatherShelter = (props: {
  rooms: ReadonlyArray<Pick<MapRoom, "id" | "points" | "hasWeather">>;
  /** Conversion des coordonnées image vers le repère de la scène. */
  toScene: (point: Point) => Point;
  /** Ordre de rendu juste avant celui de la météo. */
  renderOrder: number;
  children: React.ReactNode;
}): React.ReactElement => {
  const weatherGroupRef = React.useRef<THREE.Group | null>(null);

  const shelteredRooms = props.rooms.filter((room) => !room.hasWeather);
  const hasShelter = shelteredRooms.length > 0;

  const shapes = React.useMemo(
    () =>
      shelteredRooms.map((room) => {
        const shape = new THREE.Shape();
        roomVertices(room.points).forEach((vertex, index) => {
          const [x, y] = props.toScene(vertex);
          if (index === 0) shape.moveTo(x, y);
          else shape.lineTo(x, y);
        });
        shape.closePath();
        return { id: room.id, shape };
      }),
    // la géométrie ne dépend que des sommets
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shelteredRooms.map((room) => room.id + room.points.join(",")).join("|")]
  );

  // Les matériaux de la météo sont créés au fil de l'eau (changement de
  // type, d'intensité…) : on les règle à chaque image, c'est quelques objets.
  // Toute la météo est dessinée dans une même tranche, juste au-dessus des
  // tokens et sous le brouillard de guerre : ses voiles (ordre 7) se
  // mêlaient sinon aux tokens, dont le contour a le même ordre.
  const weatherOrder = props.renderOrder + 0.5;
  useFrame(() => {
    weatherGroupRef.current?.traverse((object) => {
      const data = object.userData as { baseRenderOrder?: number };
      if (data.baseRenderOrder === undefined) {
        data.baseRenderOrder = object.renderOrder;
      }
      const order = weatherOrder + data.baseRenderOrder / 100;
      if (object.renderOrder !== order) {
        object.renderOrder = order;
      }
      const material = (object as THREE.Mesh).material as
        | THREE.Material
        | Array<THREE.Material>
        | undefined;
      if (!material) return;
      for (const item of Array.isArray(material) ? material : [material]) {
        if (item.stencilWrite !== hasShelter) {
          item.stencilWrite = hasShelter;
          item.stencilRef = WEATHER_STENCIL_REF;
          item.stencilFunc = THREE.NotEqualStencilFunc;
          item.needsUpdate = true;
        }
      }
    });
  });

  return (
    <>
      {shapes.map(({ id, shape }) => (
        <mesh key={id} renderOrder={props.renderOrder}>
          <shapeBufferGeometry attach="geometry" args={[shape]} />
          <meshBasicMaterial
            attach="material"
            colorWrite={false}
            depthWrite={false}
            depthTest={false}
            stencilWrite
            stencilRef={WEATHER_STENCIL_REF}
            stencilFunc={THREE.AlwaysStencilFunc}
            stencilZPass={THREE.ReplaceStencilOp}
          />
        </mesh>
      ))}
      <group ref={weatherGroupRef}>{props.children}</group>
    </>
  );
};
