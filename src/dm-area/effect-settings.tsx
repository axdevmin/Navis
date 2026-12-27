import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import styled from "@emotion/styled/macro";
import { useMutation } from "relay-hooks";
import { ds } from "../design-system";
import { controlBase } from "../ui";
import * as Icon from "../feather-icons";
import { ToggleRow } from "../token-inspector";
import { useErrorToast } from "../hooks/use-error-toast";
import { useOptimisticValue } from "../hooks/use-optimistic-value";
import { randomHash } from "../utilities/random-hash";
import {
  DEFAULT_SEAL_COLOR,
  MapEffect,
  MapEffectType,
  MAX_MAP_EFFECTS,
} from "../../server/map-effects";
import type { EffectToolContextValue } from "../map-tools/effect-map-tool";
import { effectSettings_UpdateMutation } from "./__generated__/effectSettings_UpdateMutation.graphql";

const UpdateMutation = graphql`
  mutation effectSettings_UpdateMutation($input: MapUpdateEffectsInput!) {
    mapUpdateEffects(input: $input) {
      updatedMap {
        id
        effects {
          id
          type
          x
          y
          radius
          intensity
          color
          isVisibleForPlayers
        }
      }
    }
  }
`;

const TYPES: Array<{
  id: MapEffectType;
  label: string;
  icon: typeof Icon.Flame;
}> = [
  { id: "fire", label: "Feu", icon: Icon.Flame },
  { id: "explosion", label: "Explosion", icon: Icon.Burst },
  { id: "lightning", label: "Foudre", icon: Icon.CloudLightning },
  { id: "water", label: "Eau", icon: Icon.Droplet },
  { id: "seal", label: "Sceau", icon: Icon.Seal },
];

const SEAL_COLORS: Array<{ color: string; label: string }> = [
  { color: DEFAULT_SEAL_COLOR, label: "Violet" },
  { color: "#4da3ff", label: "Bleu" },
  { color: "#3ddc97", label: "Vert" },
  { color: "#ffc857", label: "Or" },
  { color: "#ff4d4d", label: "Rouge" },
];

const round = (value: number) => Math.round(value * 10) / 10;

const getKey = (effects: ReadonlyArray<MapEffect>): string =>
  JSON.stringify(
    effects.map((it) => [
      it.id,
      it.type,
      it.x,
      it.y,
      it.radius,
      it.intensity,
      it.color,
      it.isVisibleForPlayers,
    ])
  );

export type EffectsEditor = EffectToolContextValue & {
  type: MapEffectType;
  setType: (type: MapEffectType) => void;
  /** Montre une valeur sans l'enregistrer : le curseur est encore tenu. */
  tryOut: (id: string, patch: Partial<MapEffect>) => void;
  remove: (id: string) => void;
  cellSize: number;
};

/** Les effets de la carte ouverte, et de quoi les modifier. */
export const useEffectsEditor = (map: {
  id: string;
  effects: ReadonlyArray<MapEffect> | undefined;
  cellSize: number;
}): EffectsEditor => {
  const [mutate] = useMutation<effectSettings_UpdateMutation>(UpdateMutation);
  const showError = useErrorToast();
  const [saved, saveLater] = useOptimisticValue<ReadonlyArray<MapEffect>>(
    // une autre requête peut annoncer la carte avant ses effets
    map.effects ?? [],
    getKey,
    map.id
  );
  const [type, setType] = React.useState<MapEffectType>("fire");
  const [selectedId, select] = React.useState<string | null>(null);
  const [trial, setTrial] = React.useState<{
    id: string;
    patch: Partial<MapEffect>;
  } | null>(null);
  React.useEffect(() => {
    select(null);
    setTrial(null);
  }, [map.id]);

  const save = (effects: ReadonlyArray<MapEffect>) => {
    setTrial(null);
    saveLater(
      effects,
      mutate({
        variables: {
          input: {
            mapId: map.id,
            effects: effects.map((it) => ({
              id: it.id,
              type: it.type,
              x: it.x,
              y: it.y,
              radius: it.radius,
              intensity: it.intensity,
              color: it.color,
              isVisibleForPlayers: it.isVisibleForPlayers,
            })),
          },
        },
      })
    ).catch(showError("Les effets n'ont pas été enregistrés."));
  };

  const effects = React.useMemo(
    () =>
      trial
        ? saved.map((it) =>
            it.id === trial.id ? { ...it, ...trial.patch } : it
          )
        : saved,
    [saved, trial]
  );

  return {
    effects,
    selectedId: effects.some(({ id }) => id === selectedId) ? selectedId : null,
    select,
    type,
    setType: (type) => {
      setType(type);
      select(null);
    },
    cellSize: map.cellSize,
    createDraft: (x, y, radius) => ({
      id: "nouveau",
      type,
      x: round(x),
      y: round(y),
      radius: round(Math.max(map.cellSize / 4, radius ?? map.cellSize * 2)),
      intensity: 0.7,
      color: DEFAULT_SEAL_COLOR,
      isVisibleForPlayers: true,
    }),
    add: (effect) => {
      if (saved.length >= MAX_MAP_EFFECTS) {
        showError(
          `${MAX_MAP_EFFECTS} effets au plus par carte : retirez-en un d'abord.`
        )(new Error("too many effects"));
        return;
      }
      const id = randomHash();
      save([...saved, { ...effect, id }]);
      select(id);
    },
    update: (id, patch) =>
      save(
        saved.map((it) =>
          it.id === id
            ? {
                ...it,
                ...patch,
                x: round(patch.x ?? it.x),
                y: round(patch.y ?? it.y),
                radius: round(patch.radius ?? it.radius),
              }
            : it
        )
      ),
    tryOut: (id, patch) => setTrial({ id, patch }),
    remove: (id) => {
      select(null);
      save(saved.filter((it) => it.id !== id));
    },
  };
};

export const EffectsEditorContext = React.createContext<EffectsEditor>(
  undefined as any
);

export const EffectSettings = (): React.ReactElement => {
  const editor = React.useContext(EffectsEditorContext);
  const selected =
    editor.effects.find(({ id }) => id === editor.selectedId) ?? null;
  return (
    <Panel onKeyDown={(ev) => ev.stopPropagation()}>
      <Types role="radiogroup" aria-label="Effet à poser">
        {TYPES.map(({ id, label, icon: TypeIcon }) => (
          <Type
            key={id}
            type="button"
            role="radio"
            aria-checked={editor.type === id}
            onClick={() => editor.setType(id)}
          >
            <TypeIcon boxSize="18px" />
            {label}
          </Type>
        ))}
      </Types>
      {selected ? (
        <Selected key={selected.id} effect={selected} editor={editor} />
      ) : (
        <Hint>
          Cliquez sur la carte pour poser l'effet, ou glissez depuis son centre
          pour choisir sa taille. Cliquez sur un effet posé pour le régler,
          glissez-le pour le déplacer.
        </Hint>
      )}
    </Panel>
  );
};

const Selected = (props: { effect: MapEffect; editor: EffectsEditor }) => {
  const { effect, editor } = props;
  const cells = (effect.radius * 2) / editor.cellSize;
  return (
    <>
      <Title>
        {TYPES.find(({ id }) => id === effect.type)?.label} sélectionné
        {effect.type === "explosion" ||
        effect.type === "lightning" ||
        effect.type === "water"
          ? "e"
          : ""}
      </Title>
      <Slider
        label="Taille"
        value={cells}
        min={0.5}
        max={Math.max(20, Math.ceil(cells))}
        step={0.5}
        format={(value) =>
          `${value.toLocaleString("fr", { maximumFractionDigits: 1 })} ${
            value >= 2 ? "cases" : "case"
          }`
        }
        onMove={(value) =>
          editor.tryOut(effect.id, { radius: (value * editor.cellSize) / 2 })
        }
        onRelease={(value) =>
          editor.update(effect.id, { radius: (value * editor.cellSize) / 2 })
        }
      />
      <Slider
        label="Intensité"
        value={effect.intensity}
        min={0.1}
        max={1}
        step={0.05}
        format={(value) => `${Math.round(value * 100)} %`}
        onMove={(intensity) => editor.tryOut(effect.id, { intensity })}
        onRelease={(intensity) => editor.update(effect.id, { intensity })}
      />
      {effect.type === "seal" ? (
        <Colors role="radiogroup" aria-label="Couleur du sceau">
          {SEAL_COLORS.map(({ color, label }) => (
            <Swatch
              key={color}
              type="button"
              role="radio"
              aria-checked={effect.color === color}
              aria-label={label}
              title={label}
              style={{ background: color }}
              onClick={() => editor.update(effect.id, { color })}
            />
          ))}
          <CustomColor
            aria-label="Autre couleur"
            title="Autre couleur"
            value={effect.color}
            onMove={(color) => editor.tryOut(effect.id, { color })}
            onRelease={(color) => editor.update(effect.id, { color })}
          />
        </Colors>
      ) : null}
      <ToggleRow
        label="Visible par les joueurs"
        checked={effect.isVisibleForPlayers}
        onChange={(isVisibleForPlayers) =>
          editor.update(effect.id, { isVisibleForPlayers })
        }
      />
      <Actions>
        <Action
          type="button"
          data-danger=""
          onClick={() => editor.remove(effect.id)}
        >
          <Icon.Trash boxSize="14px" />
          Retirer
        </Action>
        <Action type="button" onClick={() => editor.select(null)}>
          Terminé
        </Action>
      </Actions>
    </>
  );
};

/** Montre la valeur pendant le geste, ne l'enregistre qu'au lâcher. */
const Slider = (props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
  onMove: (value: number) => void;
  onRelease: (value: number) => void;
}) => {
  const heldRef = React.useRef<number | null>(null);
  const release = () => {
    if (heldRef.current === null) return;
    props.onRelease(heldRef.current);
    heldRef.current = null;
  };
  return (
    <SliderRow>
      <span>{props.label}</span>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        aria-valuetext={props.format(props.value)}
        onChange={(ev) => {
          heldRef.current = Number(ev.target.value);
          props.onMove(heldRef.current);
        }}
        onPointerUp={release}
        onKeyUp={release}
        onBlur={release}
      />
      <output>{props.format(props.value)}</output>
    </SliderRow>
  );
};

/** Le nuancier du navigateur envoie « input » en continu, « change » à la fin. */
const CustomColor = (
  props: {
    value: string;
    onMove: (color: string) => void;
    onRelease: (color: string) => void;
  } & Pick<React.ComponentProps<"input">, "aria-label" | "title">
) => {
  const { onMove, onRelease, ...rest } = props;
  const inputRef = React.useRef<HTMLInputElement>(null);
  const onReleaseRef = React.useRef(onRelease);
  onReleaseRef.current = onRelease;
  React.useEffect(() => {
    const input = inputRef.current!;
    // React confond les deux : l'événement du navigateur, lui, les distingue
    const onChange = () => onReleaseRef.current(input.value);
    input.addEventListener("change", onChange);
    return () => input.removeEventListener("change", onChange);
  }, []);
  return (
    <ColorInput
      {...rest}
      ref={inputRef}
      type="color"
      onChange={(ev) => onMove(ev.target.value)}
    />
  );
};

const Panel = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 300px;
  padding: 12px;
  font-size: 13px;
`;

const Types = styled.div`
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 2px;
`;

const Type = styled.button`
  ${controlBase}
  flex-direction: column;
  justify-content: center;
  gap: 5px;
  height: 54px;
  padding: 0;
  font-size: 12px;

  &[aria-checked="true"] {
    background: ${ds.colors.accentMuted};
    color: ${ds.colors.accent};
  }
`;

const Hint = styled.p`
  margin: 0;
  color: ${ds.colors.textSecondary};
  font-size: 12px;
  line-height: 1.5;
`;

const Title = styled.div`
  font-weight: 600;
`;

const SliderRow = styled.label`
  display: grid;
  grid-template-columns: 62px 1fr 62px;
  align-items: center;
  gap: 8px;
  color: ${ds.colors.textSecondary};

  > input {
    min-width: 0;
    height: 24px;
    margin: 0;
    accent-color: ${ds.colors.accent};
  }

  > output {
    color: ${ds.colors.textPrimary};
    font-variant-numeric: tabular-nums;
    text-align: right;
  }
`;

const Colors = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
`;

const Swatch = styled.button`
  width: 26px;
  height: 26px;
  padding: 0;
  border: 2px solid transparent;
  border-radius: 50%;
  background-clip: padding-box !important;
  cursor: pointer;

  &[aria-checked="true"] {
    border-color: ${ds.colors.textPrimary};
  }

  &:focus-visible {
    outline: 2px solid ${ds.colors.accent};
    outline-offset: 2px;
  }
`;

const ColorInput = styled.input`
  width: 36px;
  height: 26px;
  margin-left: auto;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
`;

const Actions = styled.div`
  display: flex;
  justify-content: space-between;
  margin: 0 -8px -4px;
`;

const Action = styled.button`
  ${controlBase}
  gap: 6px;

  &[data-danger] {
    color: ${ds.colors.danger};
  }
`;
