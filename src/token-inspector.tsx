import * as React from "react";
import styled from "@emotion/styled/macro";
import type { StoreType } from "leva/dist/declarations/src/types";
import { ds } from "./design-system";
import { Range } from "./range";
import * as Icon from "./feather-icons";
import { controlBase } from "./ui";
import { usePersistedState } from "./hooks/use-persisted-state";
import { TokenImageControl } from "./leva-plugin/leva-plugin-token-image";
import { LIGHT_SOURCES, getLightSource } from "./light-sources";
import {
  ConditionToggleGrid,
  parseConditions,
  resolveConditions,
  serializeConditions,
  TokenCondition,
} from "./token-conditions";

/**
 * Réglages d'un token (ou de plusieurs). Les valeurs vivent dans le « store »
 * de chaque token (créé dans map-view) ; seuls les champs présents dans le
 * store s'affichent, ce qui sert aussi à la sélection multiple.
 */

type AnyData = Record<string, any>;

const TOKEN_TYPES: ReadonlyArray<{ value: string; label: string }> = [
  { value: "character", label: "Personnage" },
  { value: "creature", label: "Créature" },
  { value: "object", label: "Objet" },
  { value: "hazard", label: "Danger" },
  { value: "light", label: "Lumière" },
  { value: "marker", label: "Marqueur" },
];

const SAVE_AS_CHARACTER_KEY = "Enregistrer comme personnage";

const toNumber = (raw: string, fallback: number): number => {
  const value = parseFloat(raw);
  return Number.isNaN(value) ? fallback : value;
};

/** Accepte la position sous forme de tableau ou d'objet {x, y}. */
const readVector = (value: unknown): [number, number] => {
  if (Array.isArray(value)) return [Number(value[0]), Number(value[1])];
  const vector = value as { x?: number; y?: number } | null;
  return [Number(vector?.x ?? 0), Number(vector?.y ?? 0)];
};

/** Convertit n'importe quelle couleur CSS en #rrggbb pour le sélecteur natif. */
const toHexColor = (color: string): string => {
  if (/^#[0-9a-f]{6}$/i.test(color)) return color;
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return "#ffffff";
  context.fillStyle = color;
  const normalized = context.fillStyle;
  return /^#[0-9a-f]{6}$/i.test(normalized) ? normalized : "#ffffff";
};

/**
 * Le volet d'un token ou d'un combattant : le même pour les deux. Un token y
 * ajoute les réglages qui n'ont de sens que sur la carte.
 */
export const SettingsPanel = (props: {
  portrait?: React.ReactNode;
  name: React.ReactNode;
  /** Sous le nom : « C'est son tour ». */
  subtitle?: React.ReactNode;
  visibility: {
    isVisible: boolean;
    onChange: (isVisible: boolean) => void;
  } | null;
  /** À droite du nom : fermer le panneau. */
  actions?: React.ReactNode;
  hitPoints?: React.ReactNode;
  conditions: {
    value: ReadonlyArray<string>;
    onChange: (ids: Array<string>) => void;
    /** Sous les états : leur durée. */
    timers?: React.ReactNode;
  } | null;
  speech?: React.ReactNode;
  /** Ce qui ne vaut que pendant un combat ; absent hors combat. */
  combat?: {
    initiative: React.ReactNode;
    aliveToggle: React.ReactNode;
    actions: React.ReactNode;
  } | null;
  children?: React.ReactNode;
}): React.ReactElement => {
  const { visibility } = props;
  return (
    <div>
      <Header>
        {props.portrait}
        <HeaderText>
          {props.name}
          {props.subtitle ? <Subtitle>{props.subtitle}</Subtitle> : null}
        </HeaderText>
        {visibility ? (
          <VisibilityButton
            type="button"
            role="switch"
            aria-checked={visibility.isVisible}
            aria-label="Visible par les joueurs"
            title={
              visibility.isVisible
                ? "Visible par les joueurs. Cliquer pour masquer"
                : "Masqué aux joueurs. Cliquer pour montrer"
            }
            onClick={() => visibility.onChange(!visibility.isVisible)}
          >
            {visibility.isVisible ? (
              <Icon.Eye boxSize="16px" />
            ) : (
              <>
                <Icon.EyeOff boxSize="16px" />
                Masqué
              </>
            )}
          </VisibilityButton>
        ) : null}
        {props.actions}
      </Header>

      {props.hitPoints ? <Section>{props.hitPoints}</Section> : null}

      {props.conditions ? (
        <Section>
          <ConditionPicker
            value={[...props.conditions.value]}
            onChange={props.conditions.onChange}
          />
          {props.conditions.timers}
        </Section>
      ) : null}

      {props.speech ? <Section>{props.speech}</Section> : null}

      {props.combat ? (
        <Foldable id="combat" title="Dans le combat">
          <Pair>
            {props.combat.initiative}
            {props.combat.aliveToggle}
          </Pair>
          {props.combat.actions}
        </Foldable>
      ) : null}

      {props.children}
    </div>
  );
};

export const TokenInspector = (props: {
  store: StoreType;
  title: string;
  portrait?: React.ReactNode;
  /** Sous le nom : « C'est son tour ». */
  subtitle?: React.ReactNode;
  /** À droite du nom : fermer le panneau. */
  actions?: React.ReactNode;
  /** Points de vie. */
  children?: React.ReactNode;
  /** Sous les états : leur durée. */
  conditionTimers?: React.ReactNode;
  speech?: React.ReactNode;
  /** Ce qui ne vaut que pendant un combat ; absent hors combat. */
  combat?: { initiative: React.ReactNode; actions: React.ReactNode } | null;
}): React.ReactElement => {
  const { store } = props;
  // leva modifie `data` sur place : on s'abonne à l'état entier, dont la
  // référence change à chaque écriture, pour voir aussi les changements venus
  // d'ailleurs (annulation, autre écran, joueur).
  const data = store.useStore((state) => state).data as AnyData;

  const has = (key: string) => key in data;
  const valueOf = (key: string) => data[key]?.value;
  const set = (key: string, value: unknown) => {
    try {
      store.setValueAtPath(key, value, true);
    } catch (error) {
      // leva refuse une valeur identique à l'actuelle : rien à faire
    }
  };
  // Pendant une saisie, le token ignore les valeurs qui reviennent du serveur.
  const editProps = (key: string) => ({
    onFocus: () => store.emitOnEditStart(key),
    onBlur: () => store.emitOnEditEnd(key),
  });

  const [positionX, positionY] = readVector(valueOf("position"));
  // leva range le groupe de boutons sous { label, opts: { "×1": fn, … } }
  const rawPresets = data["radiusOptions"]?.opts;
  const sizePresets: Record<string, () => void> | null =
    rawPresets && typeof rawPresets.opts === "object"
      ? rawPresets.opts
      : rawPresets ?? null;

  const cells = (count: number) => `${count} case${count > 1 ? "s" : ""}`;
  // plusieurs tokens choisis : peu de réglages, tous montrés
  const isGroup = !has("lightType");
  const visionRadius = Number(valueOf("visionRadius") ?? 0);
  const lightSource = getLightSource(String(valueOf("lightType") ?? ""));

  const aliveToggle = has("isAlive") ? (
    <ToggleRow
      label="Vivant"
      checked={valueOf("isAlive") === true}
      onChange={(checked) => set("isAlive", checked)}
    />
  ) : null;

  const movableToggle = has("isMovableByPlayers") ? (
    <ToggleRow
      label="Déplaçable par les joueurs"
      checked={valueOf("isMovableByPlayers") === true}
      onChange={(checked) => set("isMovableByPlayers", checked)}
    />
  ) : null;

  const appearance = (
    <>
      {has("color") ? (
        <Row>
          <RowLabel>Couleur</RowLabel>
          <ColorSwatch
            type="color"
            aria-label="Couleur du token"
            value={toHexColor(String(valueOf("color") ?? "#ffffff"))}
            onChange={(ev) => set("color", ev.target.value)}
            {...editProps("color")}
          />
        </Row>
      ) : null}
      {has("tokenType") ? (
        <Row>
          <RowLabel>Type</RowLabel>
          <Select
            aria-label="Type de token"
            value={String(valueOf("tokenType"))}
            onChange={(ev) => set("tokenType", ev.target.value)}
          >
            {TOKEN_TYPES.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </Select>
        </Row>
      ) : null}
      {has("tokenImageId") ? (
        <Row>
          <RowLabel>Image</RowLabel>
          <TokenImageControl
            value={valueOf("tokenImageId") ?? null}
            setValue={(value) => set("tokenImageId", value)}
          />
        </Row>
      ) : null}
    </>
  );

  return (
    <SettingsPanel
      portrait={props.portrait}
      name={
        has("text") ? (
          <NameInput
            value={valueOf("text") ?? ""}
            placeholder="Nom du token"
            aria-label="Nom du token"
            onChange={(ev) => set("text", ev.target.value)}
          />
        ) : (
          <HeaderTitle>{props.title}</HeaderTitle>
        )
      }
      subtitle={props.subtitle}
      visibility={
        has("isVisibleForPlayers")
          ? {
              isVisible: valueOf("isVisibleForPlayers") === true,
              onChange: (isVisible) => set("isVisibleForPlayers", isVisible),
            }
          : null
      }
      actions={props.actions}
      hitPoints={props.children}
      conditions={
        has("conditions")
          ? {
              value: parseConditions(valueOf("conditions")),
              onChange: (ids) => set("conditions", serializeConditions(ids)),
              timers: props.conditionTimers,
            }
          : null
      }
      speech={props.speech}
      combat={props.combat ? { ...props.combat, aliveToggle } : null}
    >
      {isGroup ? (
        <Section>
          {movableToggle}
          {appearance}
        </Section>
      ) : (
        <>
          <Foldable id="settings" title="Réglages du token">
            {movableToggle}
            {props.combat ? null : aliveToggle}
            {has("radius") ? (
              <Row>
                <RowLabel title="Au clavier : + et −">Taille</RowLabel>
                {sizePresets ? (
                  <Segmented
                    role="group"
                    aria-label="Taille en cases de la grille"
                  >
                    {Object.entries(sizePresets).map(([label, apply]) => (
                      <SegmentButton
                        key={label}
                        onClick={apply}
                        title={`${label.replace("×", "")} case(s) de la grille`}
                      >
                        {label}
                      </SegmentButton>
                    ))}
                  </Segmented>
                ) : null}
                <NumberInput
                  type="number"
                  min={1}
                  step={1}
                  aria-label="Taille du token"
                  value={Math.round(Number(valueOf("radius")) * 10) / 10}
                  onChange={(ev) =>
                    set("radius", Math.max(1, toNumber(ev.target.value, 1)))
                  }
                  {...editProps("radius")}
                />
              </Row>
            ) : null}
          </Foldable>
          <Foldable
            id="more"
            title="Plus de réglages"
            summary={
              [
                lightSource?.label,
                visionRadius > 0 ? `voit à ${cells(visionRadius)}` : null,
                valueOf("isLocked") === true ? "verrouillé" : null,
              ]
                .filter(Boolean)
                .join(", ") || "Apparence, lumière, position"
            }
            isFoldedAtFirst
          >
            {appearance}
            <Divider />
            <Row>
              <RowLabel>Lumière</RowLabel>
              <Select
                aria-label="Lumière portée"
                value={String(valueOf("lightType") ?? "")}
                onChange={(ev) => {
                  const source = getLightSource(ev.target.value);
                  set("lightType", ev.target.value);
                  // chaque type a sa portée habituelle
                  if (source) set("lightRadius", source.defaultRadius);
                }}
              >
                <option value="">Aucune</option>
                {LIGHT_SOURCES.map((source) => (
                  <option key={source.id} value={source.id}>
                    {source.label}
                  </option>
                ))}
              </Select>
            </Row>
            {valueOf("lightType") ? (
              <Row>
                <RowLabel>Portée</RowLabel>
                <RangeInput
                  aria-label="Portée de la lumière"
                  min={1}
                  max={15}
                  step={0.5}
                  value={Number(valueOf("lightRadius") ?? 4)}
                  onChange={(ev) =>
                    set("lightRadius", parseFloat(ev.target.value))
                  }
                />
                <ValueHint>
                  {cells(Number(valueOf("lightRadius") ?? 4))}
                </ValueHint>
              </Row>
            ) : null}
            <Row>
              <RowLabel title="Le brouillard de guerre s'efface autour du token quand il avance.">
                Vision
              </RowLabel>
              <RangeInput
                aria-label="Portée de vision"
                min={0}
                max={12}
                step={0.5}
                value={visionRadius}
                onChange={(ev) =>
                  set("visionRadius", parseFloat(ev.target.value))
                }
              />
              <ValueHint>
                {visionRadius === 0 ? "Aucune" : cells(visionRadius)}
              </ValueHint>
            </Row>
            {visionRadius > 0 ? (
              <ToggleRow
                label="Garder la zone révélée"
                checked={valueOf("visionMemory") !== false}
                onChange={(checked) => set("visionMemory", checked)}
              />
            ) : null}
            <Divider />
            <ToggleRow
              label="Position verrouillée"
              checked={valueOf("isLocked") === true}
              onChange={(checked) => set("isLocked", checked)}
            />
            <Row>
              <RowLabel>Rotation</RowLabel>
              <RangeInput
                min={0}
                max={360}
                step={1}
                aria-label="Rotation du token"
                value={Number(valueOf("rotation")) || 0}
                onChange={(ev) => set("rotation", toNumber(ev.target.value, 0))}
                onPointerDown={() => store.emitOnEditStart("rotation")}
                onPointerUp={() => store.emitOnEditEnd("rotation")}
                onBlur={() => store.emitOnEditEnd("rotation")}
              />
              <ValueHint>{Math.round(Number(valueOf("rotation")))}°</ValueHint>
            </Row>
            <Row>
              <RowLabel>Position</RowLabel>
              <PairInputs>
                <NumberInput
                  type="number"
                  step={1}
                  aria-label="Position horizontale"
                  value={Math.round(positionX)}
                  onChange={(ev) =>
                    set("position", [
                      toNumber(ev.target.value, positionX),
                      positionY,
                    ])
                  }
                  {...editProps("position")}
                />
                <NumberInput
                  type="number"
                  step={1}
                  aria-label="Position verticale"
                  value={Math.round(positionY)}
                  onChange={(ev) =>
                    set("position", [
                      positionX,
                      toNumber(ev.target.value, positionY),
                    ])
                  }
                  {...editProps("position")}
                />
              </PairInputs>
            </Row>
            {has(SAVE_AS_CHARACTER_KEY) ? (
              <SaveButton
                type="button"
                onClick={() => data[SAVE_AS_CHARACTER_KEY].onClick?.()}
              >
                Enregistrer dans la bibliothèque
              </SaveButton>
            ) : null}
          </Foldable>
        </>
      )}
    </SettingsPanel>
  );
};

/** Ligne « libellé + interrupteur », réutilisée par le panneau Météo. */
export const ToggleRow = (props: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}): React.ReactElement => (
  <ToggleLabel>
    <span>{props.label}</span>
    <ToggleInput
      type="checkbox"
      role="switch"
      checked={props.checked}
      onChange={(ev) => props.onChange(ev.target.checked)}
    />
  </ToggleLabel>
);

const Header = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 10px 12px 16px;
`;

const HeaderText = styled.div`
  flex: 1;
  margin-left: 4px;
  min-width: 0;
`;

/** Masqué, il le dit en toutes lettres : l'oublier gâche une surprise. */
const VisibilityButton = styled.button`
  ${controlBase}
  flex-shrink: 0;
  gap: 6px;
  padding: 0 8px;
  background: ${ds.colors.hover};
  color: ${ds.colors.textPrimary};

  &[aria-checked="false"] {
    background: ${ds.colors.accentMuted};
    color: ${ds.colors.accent};
  }
`;

const HeaderTitle = styled.div`
  font-size: 16px;
  font-weight: 600;
`;

const Subtitle = styled.div`
  padding-left: 2px;
  font-size: 13px;
  font-weight: 500;
  color: ${ds.colors.accent};
`;

const fieldBase = `
  height: 28px;
  padding: 0 8px;
  border-radius: ${ds.radii.sm};
  border: 1px solid ${ds.colors.borderStrong};
  background: rgba(255, 255, 255, 0.04);
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 13px;
  outline: none;

  &:hover {
    border-color: rgba(255, 255, 255, 0.2);
  }

  &:focus {
    border-color: ${ds.colors.accentBorder};
    box-shadow: 0 0 0 3px rgba(227, 181, 101, 0.16);
  }
`;

export const NameInput = styled.input`
  ${fieldBase}
  width: 100%;
  height: 32px;
  margin-left: -8px;
  border-color: transparent;
  background: transparent;
  font-size: 17px;
  font-weight: 600;
`;

/**
 * États du token : une grille d'icônes à cocher. Un état actif prend sa
 * couleur ; au-dessus, les noms des états actifs, ou celui que l'on vise.
 */
const ConditionPicker = (props: {
  value: Array<string>;
  onChange: (ids: Array<string>) => void;
}): React.ReactElement => {
  const activeConditions = resolveConditions(props.value);
  const [pointed, setPointed] = React.useState<TokenCondition | null>(null);
  return (
    <>
      <Row>
        <RowLabel>États</RowLabel>
        {pointed ? (
          <ConditionSummary>
            {props.value.includes(pointed.id) ? "Retirer" : "Mettre"} :{" "}
            {pointed.label}
          </ConditionSummary>
        ) : activeConditions.length > 0 ? (
          <ConditionSummary>
            {activeConditions.map((c) => c.label).join(", ")}
          </ConditionSummary>
        ) : (
          <ConditionSummary muted>Aucun</ConditionSummary>
        )}
      </Row>
      <ConditionToggleGrid
        columns={9}
        onPoint={setPointed}
        value={props.value}
        onChange={props.onChange}
      />
    </>
  );
};

const ConditionSummary = styled.span<{ muted?: boolean }>`
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: ${(p) => (p.muted ? ds.colors.textMuted : ds.colors.textPrimary)};
`;

const Section = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 16px;
  border-top: 1px solid ${ds.colors.border};
  font-size: 13px;
`;

const Row = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 32px;
`;

const RowLabel = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  color: ${ds.colors.textSecondary};
`;

const NumberInput = styled.input`
  ${fieldBase}
  width: 64px;
  text-align: right;
  font-variant-numeric: tabular-nums;
`;

const PairInputs = styled.div`
  display: flex;
  gap: 6px;

  > input {
    width: 72px;
  }
`;

const Segmented = styled.div`
  display: flex;
  gap: 2px;
  padding: 2px;
  border-radius: ${ds.radii.md};
  background: rgba(255, 255, 255, 0.05);
`;

const SegmentButton = styled.button`
  ${controlBase}
  flex: 1;
  min-width: 30px;
  justify-content: center;
  height: 28px;
  padding: 0;
  border-radius: ${ds.radii.sm};
  font-variant-numeric: tabular-nums;

  &:hover {
    background: ${ds.colors.selected};
  }
`;

const ToggleLabel = styled.label`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 32px;
  color: ${ds.colors.textSecondary};
  cursor: pointer;
`;

/** Interrupteur : une case à cocher native habillée, donc accessible. */
const ToggleInput = styled.input`
  appearance: none;
  -webkit-appearance: none;
  flex-shrink: 0;
  position: relative;
  width: 34px;
  height: 20px;
  margin: 0;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.14);
  cursor: pointer;
  transition: background ${ds.transitions.fast};

  &::after {
    content: "";
    position: absolute;
    top: 2px;
    left: 2px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: ${ds.colors.textPrimary};
    transition: transform ${ds.transitions.fast};
  }

  &:checked {
    background: ${ds.colors.accent};
  }

  &:checked::after {
    transform: translateX(14px);
    background: ${ds.colors.onAccent};
  }
`;

const ColorSwatch = styled.input`
  width: 44px;
  height: 28px;
  padding: 0;
  border: 1px solid ${ds.colors.borderStrong};
  border-radius: ${ds.radii.sm};
  background: transparent;
  cursor: pointer;

  &::-webkit-color-swatch-wrapper {
    padding: 2px;
  }

  &::-webkit-color-swatch {
    border: none;
    border-radius: 4px;
  }
`;

const Select = styled.select`
  ${fieldBase}
  min-width: 132px;
  cursor: pointer;
`;

const RangeInput = styled(Range)`
  flex: 1;
  min-width: 0;
`;

const ValueHint = styled.span`
  flex-shrink: 0;
  min-width: 56px;
  white-space: nowrap;
  text-align: right;
  color: ${ds.colors.textMuted};
  font-variant-numeric: tabular-nums;
`;

/** Une partie du volet ; pliée ou non, elle le reste d'un token à l'autre. */
const Foldable = (props: {
  id: string;
  title: string;
  /** Repliée : ce qu'elle contient. */
  summary?: string;
  isFoldedAtFirst?: boolean;
  children: React.ReactNode;
}): React.ReactElement => {
  const [isOpen, setIsOpen] = usePersistedState<boolean>(
    `navis.tokenPanel.${props.id}`,
    {
      encode: String,
      decode: (raw) => (raw === null ? !props.isFoldedAtFirst : raw === "true"),
    }
  );
  return (
    <Details
      open={isOpen}
      onToggle={(ev) =>
        setIsOpen((ev.currentTarget as HTMLDetailsElement).open)
      }
    >
      <summary>
        <Icon.ChevronRight boxSize="14px" />
        {props.title}
        {props.summary ? <small>{props.summary}</small> : null}
      </summary>
      <DetailsBody>{props.children}</DetailsBody>
    </Details>
  );
};

const Details = styled.details`
  border-top: 1px solid ${ds.colors.border};
  font-size: 13px;

  > summary {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 38px;
    padding: 0 16px;
    color: ${ds.colors.textPrimary};
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    user-select: none;
    list-style: none;

    &::-webkit-details-marker {
      display: none;
    }

    &:hover {
      background: ${ds.colors.hover};
    }

    > svg {
      flex-shrink: 0;
      color: ${ds.colors.textMuted};
      transition: transform ${ds.transitions.fast};
    }

    > small {
      min-width: 0;
      margin-left: auto;
      overflow: hidden;
      text-overflow: ellipsis;
      font-size: 12px;
      font-weight: 400;
      color: ${ds.colors.textMuted};
    }
  }

  &[open] > summary > svg {
    transform: rotate(90deg);
  }

  /* ouvert, on le voit déjà */
  &[open] > summary > small {
    display: none;
  }
`;

const DetailsBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 0 16px 10px;
`;

/** Deux réglages courts sur la même ligne. */
const Pair = styled.div`
  display: flex;
  justify-content: space-between;
  gap: 16px;
`;

const Divider = styled.hr`
  width: 100%;
  margin: 6px 0;
  border: none;
  border-top: 1px solid ${ds.colors.border};
`;

const SaveButton = styled.button`
  ${controlBase}
  flex-shrink: 0;
  height: 40px;
  margin-top: 8px;
  justify-content: center;
  background: ${ds.colors.hover};
  color: ${ds.colors.textPrimary};

  &:hover {
    background: ${ds.colors.selected};
  }
`;
