import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import { controlBase } from "../../ui";
import { HitPointsBar } from "../../hit-points";
import { ToggleRow } from "../../token-inspector";

const parseAmount = (raw: string): number | null => {
  const value = parseInt(raw, 10);
  return Number.isNaN(value) || value <= 0 ? null : value;
};

/**
 * Points de vie d'un token ou d'un participant. Facultatifs : à la table,
 * beaucoup de groupes les suivent sur papier.
 */
export const HitPointsEditor = (props: {
  hp: number | null;
  hpMax: number | null;
  /** Les joueurs voient toujours les PV des héros. */
  isHero: boolean;
  isShownToPlayers: boolean;
  onChange: (hitPoints: { hp?: number; hpMax?: number }) => void;
  onShowToPlayers: (isShown: boolean) => void;
}): React.ReactElement => {
  const { hp, hpMax } = props;
  const [amount, setAmount] = React.useState("");
  const [isEditingMax, setIsEditingMax] = React.useState(false);

  if (hp === null || hpMax === null || isEditingMax) {
    return (
      <MaxForm
        initialValue={hpMax}
        onCancel={isEditingMax ? () => setIsEditingMax(false) : null}
        onSubmit={(value) => {
          setIsEditingMax(false);
          // un nouveau suivi commence en pleine forme
          props.onChange(
            hpMax === null ? { hp: value, hpMax: value } : { hpMax: value }
          );
        }}
        onStop={
          isEditingMax
            ? () => {
                setIsEditingMax(false);
                // les PV du moment, pour que « Annuler » les rende
                props.onChange({ ...(hp !== null ? { hp } : {}), hpMax: 0 });
              }
            : null
        }
      />
    );
  }

  const value = parseAmount(amount);
  const apply = (sign: 1 | -1) => {
    if (value === null) return;
    props.onChange({ hp: Math.min(hpMax, Math.max(0, hp + sign * value)) });
    setAmount("");
    // rend le clavier à la carte : → passe au tour suivant
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  };

  return (
    <Container>
      <Line>
        <span>Points de vie</span>
        <Total
          type="button"
          title="Changer le maximum"
          onClick={() => setIsEditingMax(true)}
        >
          <strong>{hp}</strong> / {hpMax}
        </Total>
      </Line>
      <HitPointsBar hp={hp} hpMax={hpMax} height={6} />
      <Amounts
        onSubmit={(ev) => {
          ev.preventDefault();
          apply(-1);
        }}
      >
        <AmountButton tone="danger" type="submit" disabled={value === null}>
          Dégâts
        </AmountButton>
        <AmountInput
          value={amount}
          inputMode="numeric"
          placeholder="0"
          aria-label="Nombre de points de vie"
          onChange={(ev) =>
            setAmount(ev.target.value.replace(/\D/g, "").slice(0, 4))
          }
        />
        <AmountButton
          tone="success"
          type="button"
          disabled={value === null}
          onClick={() => apply(1)}
        >
          Soin
        </AmountButton>
      </Amounts>
      {props.isHero ? null : (
        <ToggleRow
          label="Montrer ses PV aux joueurs"
          checked={props.isShownToPlayers}
          onChange={props.onShowToPlayers}
        />
      )}
    </Container>
  );
};

const MaxForm = (props: {
  initialValue: number | null;
  onSubmit: (value: number) => void;
  onCancel: (() => void) | null;
  onStop: (() => void) | null;
}) => {
  const [draft, setDraft] = React.useState(
    props.initialValue === null ? "" : String(props.initialValue)
  );
  const value = parseAmount(draft);
  return (
    <Container
      as="form"
      onSubmit={(ev: React.FormEvent) => {
        ev.preventDefault();
        if (value !== null) props.onSubmit(value);
      }}
    >
      <Line>
        <label>
          Points de vie maximum
          <AmountInput
            autoFocus={props.onCancel !== null}
            value={draft}
            inputMode="numeric"
            placeholder="—"
            onChange={(ev) =>
              setDraft(ev.target.value.replace(/\D/g, "").slice(0, 4))
            }
          />
        </label>
        <PlainButton type="submit" disabled={value === null}>
          {props.initialValue === null ? "Suivre" : "Valider"}
        </PlainButton>
      </Line>
      {props.onCancel && props.onStop ? (
        <Line>
          <PlainButton type="button" onClick={props.onStop}>
            Ne plus suivre
          </PlainButton>
          <PlainButton type="button" onClick={props.onCancel}>
            Annuler
          </PlainButton>
        </Line>
      ) : null}
    </Container>
  );
};

const Container = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-family: ${ds.font.sans};
  font-size: 13px;
`;

const Line = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: ${ds.colors.textSecondary};

  > label {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  > label > input {
    flex: none;
    width: 72px;
    height: 32px;
    font-size: 14px;
  }
`;

const Total = styled.button`
  padding: 0;
  border: none;
  background: none;
  color: ${ds.colors.textSecondary};
  font: inherit;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
  cursor: pointer;

  strong {
    font-size: 22px;
    font-weight: 700;
    color: ${ds.colors.textPrimary};
  }

  &:hover {
    color: ${ds.colors.textPrimary};
  }
`;

const Amounts = styled.form`
  display: flex;
  gap: 8px;
`;

const AmountButton = styled.button<{ tone: "danger" | "success" }>`
  ${controlBase}
  flex: 1;
  height: 40px;
  justify-content: center;
  font-size: 14px;
  font-weight: 600;
  color: ${(p) => (p.tone === "danger" ? "#ff8f92" : "#6fd99a")};
  background: ${(p) =>
    p.tone === "danger" ? ds.colors.dangerMuted : ds.colors.successMuted};

  &:hover:not(:disabled) {
    color: ${ds.colors.textPrimary};
    background: ${(p) =>
      p.tone === "danger" ? "rgba(229,72,77,0.3)" : "rgba(70,193,122,0.28)"};
  }
`;

const AmountInput = styled.input`
  flex: 1;
  min-width: 0;
  height: 40px;
  border: 1px solid ${ds.colors.borderStrong};
  border-radius: ${ds.radii.md};
  outline: none;
  background: rgba(0, 0, 0, 0.3);
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 17px;
  font-weight: 600;
  text-align: center;
  font-variant-numeric: tabular-nums;

  &::placeholder {
    color: ${ds.colors.textMuted};
  }

  &:focus {
    border-color: ${ds.colors.accentBorder};
  }
`;

const PlainButton = styled.button`
  ${controlBase}
  background: ${ds.colors.hover};

  &:hover:not(:disabled) {
    background: ${ds.colors.selected};
  }
`;
