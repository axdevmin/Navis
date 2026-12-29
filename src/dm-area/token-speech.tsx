import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import styled from "@emotion/styled/macro";
import { useMutation } from "relay-hooks";
import { ds } from "../design-system";
import { controlBase } from "../ui";
import { useErrorToast } from "../hooks/use-error-toast";
import { usePersistedState } from "../hooks/use-persisted-state";
import { MAX_BUBBLE_LENGTH } from "../../server/token-bubble-limits";
import { tokenSpeech_SayMutation } from "./__generated__/tokenSpeech_SayMutation.graphql";

const SayMutation = graphql`
  mutation tokenSpeech_SayMutation($input: TokenSayInput!) {
    tokenSay(input: $input)
  }
`;

/** En secondes ; 0 : jusqu'à ce que le MJ l'efface. */
const DURATIONS = [
  { value: 5, label: "5 s" },
  { value: 10, label: "10 s" },
  { value: 20, label: "20 s" },
  { value: 0, label: "Sans limite" },
];

const useBubbleSeconds = () =>
  usePersistedState<number>("navis.bubbleSeconds", {
    encode: String,
    decode: (raw) =>
      DURATIONS.find(({ value }) => String(value) === raw)?.value ?? 10,
  });

export type BubbleDuration = {
  seconds: number;
  setSeconds: (seconds: number) => void;
};

/** Combien de temps restent les bulles : un choix gardé d'un token à l'autre. */
export const useBubbleDuration = (): BubbleDuration => {
  const [seconds, setSeconds] = useBubbleSeconds();
  return { seconds, setSeconds };
};

/** Fait parler un token : une bulle au-dessus de lui, sur tous les écrans. */
export const TokenSpeech = (props: {
  mapId: string;
  tokenId: string;
  name: string;
  /** Durée de la bulle, en secondes. */
  seconds: number;
  /** Ce qu'il dit en ce moment. */
  spoken: string | null;
  isVisibleForPlayers: boolean;
}): React.ReactElement => {
  const [say] = useMutation<tokenSpeech_SayMutation>(SayMutation);
  const showError = useErrorToast();
  const [draft, setDraft] = React.useState("");
  const { seconds } = props;

  const send = (text: string) =>
    say({
      variables: {
        input: { mapId: props.mapId, tokenId: props.tokenId, text, seconds },
      },
    });

  return (
    <Container
      onSubmit={(ev) => {
        ev.preventDefault();
        const text = draft.trim();
        if (text === "") return;
        setDraft("");
        send(text).catch((error) => {
          // rend la réplique, sauf si la suivante est déjà commencée
          setDraft((current) => (current === "" ? text : current));
          showError("La bulle n'a pas été affichée.")(error);
        });
      }}
    >
      <Line>
        <Text
          value={draft}
          maxLength={MAX_BUBBLE_LENGTH}
          placeholder={`Faire parler ${props.name.trim() || "ce token"}`}
          aria-label="Ce que dit le token"
          onChange={(ev) => setDraft(ev.target.value)}
        />
        <Say type="submit" disabled={draft.trim() === ""}>
          Dire
        </Say>
      </Line>
      {props.spoken !== null ? (
        <Spoken>
          <span>« {props.spoken} »</span>
          <Clear
            type="button"
            onClick={() => {
              send("").catch(showError("La bulle n'a pas été effacée."));
            }}
          >
            Effacer
          </Clear>
        </Spoken>
      ) : null}
      {props.isVisibleForPlayers ? null : (
        <Hint>Token masqué : vous seul verrez la bulle.</Hint>
      )}
    </Container>
  );
};

export const BubbleDurationPicker = ({
  seconds,
  setSeconds,
}: BubbleDuration): React.ReactElement => (
  <DurationRow>
    <span>Durée des bulles</span>
    <Durations role="radiogroup" aria-label="Durée de la bulle">
      {DURATIONS.map(({ value, label }) => (
        <Duration
          key={value}
          type="button"
          role="radio"
          aria-checked={seconds === value}
          onClick={() => setSeconds(value)}
        >
          {label}
        </Duration>
      ))}
    </Durations>
  </DurationRow>
);

const Container = styled.form`
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-family: ${ds.font.sans};
  font-size: 13px;
`;

const Line = styled.div`
  display: flex;
  gap: 8px;
`;

const Text = styled.input`
  flex: 1;
  min-width: 0;
  height: 36px;
  padding: 0 10px;
  border: 1px solid ${ds.colors.borderStrong};
  border-radius: ${ds.radii.md};
  outline: none;
  background: rgba(0, 0, 0, 0.3);
  color: ${ds.colors.textPrimary};
  font: inherit;

  &::placeholder {
    color: ${ds.colors.textSecondary};
  }

  &:focus {
    border-color: ${ds.colors.accent};
  }
`;

const Say = styled.button`
  ${controlBase}
  height: 36px;
  font-weight: 600;

  &:not(:disabled) {
    background: ${ds.colors.accentMuted};
    color: ${ds.colors.accent};
  }
`;

const DurationRow = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px 0;
  color: ${ds.colors.textSecondary};
  font-size: 13px;
`;

const Durations = styled.div`
  display: flex;
  gap: 2px;
`;

const Duration = styled.button`
  ${controlBase}
  flex: 1 1 auto;
  justify-content: center;
  height: 28px;
  padding: 0 6px;
  font-size: 12px;

  &[aria-checked="true"] {
    background: ${ds.colors.accentMuted};
    color: ${ds.colors.accent};
  }
`;

const Spoken = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  color: ${ds.colors.textPrimary};

  > span {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
`;

const Clear = styled.button`
  ${controlBase}
  flex: none;
  height: 28px;
  font-size: 12px;
`;

const Hint = styled.p`
  margin: 0;
  color: ${ds.colors.textSecondary};
  font-size: 12px;
`;
