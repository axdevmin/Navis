import * as React from "react";
import styled from "@emotion/styled/macro";
import * as Button from "../button";
import { ds } from "../design-system";
import * as Icon from "../feather-icons";
import { controlBase } from "../ui";
import { suggestPassword } from "./suggest-password";

const Wrapper = styled.div`
  min-width: 0;
  margin-bottom: 16px;
`;

const Label = styled.label`
  display: block;
  margin-bottom: 6px;
  font-size: 13px;
  font-weight: 500;
  color: ${ds.colors.textPrimary};
`;

export const Hint = styled.p`
  max-width: 68ch;
  margin: 6px 0 0;
  font-size: 12.5px;
  line-height: 1.5;
  color: ${ds.colors.textMuted};
`;

const inputStyle = `
  display: block;
  box-sizing: border-box;
  width: 100%;
  height: 36px;
  padding: 0 12px;
  border: 1px solid ${ds.colors.borderStrong};
  border-radius: ${ds.radii.md};
  background: ${ds.colors.bg};
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 14px;
  caret-color: ${ds.colors.accent};
  transition: border-color ${ds.transitions.fast};

  &::placeholder {
    color: ${ds.colors.textMuted};
  }

  &:hover:not(:disabled) {
    border-color: rgba(255, 255, 255, 0.22);
  }

  &:focus {
    outline: none;
    border-color: ${ds.colors.accent};
  }

  &:disabled {
    opacity: 0.55;
  }

  /* en dessous de 16 px, iOS agrandit la page à la saisie */
  @media (pointer: coarse) {
    font-size: 16px;
  }
`;

const InputElement = styled.input`
  ${inputStyle}
`;

const TextAreaElement = styled.textarea`
  ${inputStyle}
  height: auto;
  min-height: 64px;
  padding: 8px 12px;
  line-height: 1.5;
  resize: vertical;
`;

let nextId = 0;
const useId = () => React.useState(() => `field-${nextId++}`)[0];

type FieldProps = {
  label: string;
  hint?: React.ReactNode;
  value: string;
  onChange: (value: string) => void;
};

/** Les raccourcis de la carte n'ont pas à réagir à ce qu'on tape ici. */
const stopKeys = (ev: React.KeyboardEvent) => {
  if (ev.key !== "Escape") ev.stopPropagation();
};

export const TextInput = ({
  label,
  hint,
  value,
  onChange,
  prefix,
  ...props
}: FieldProps & {
  /** Début imposé, comme celui d'une adresse. */
  prefix?: string;
} & Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    "onChange" | "value" | "prefix"
  >): React.ReactElement => {
  const id = useId();
  const input = (
    <InputElement
      {...props}
      id={id}
      value={value}
      aria-describedby={hint ? `${id}-hint` : undefined}
      onKeyDown={stopKeys}
      onChange={(ev) => onChange(ev.target.value)}
    />
  );
  return (
    <Wrapper>
      <Label htmlFor={id}>{label}</Label>
      {prefix ? (
        <Prefixed>
          <span>{prefix}</span>
          {input}
        </Prefixed>
      ) : (
        input
      )}
      {hint ? <Hint id={`${id}-hint`}>{hint}</Hint> : null}
    </Wrapper>
  );
};

const Prefixed = styled.div`
  display: flex;
  align-items: center;
  gap: 2px;

  > span {
    flex-shrink: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 14px;
    color: ${ds.colors.textMuted};
  }

  > input {
    flex: 1 1 140px;
    width: auto;
    min-width: 120px;
  }
`;

export const TextArea = ({
  label,
  hint,
  value,
  onChange,
  ...props
}: FieldProps &
  Omit<
    React.TextareaHTMLAttributes<HTMLTextAreaElement>,
    "onChange" | "value"
  >): React.ReactElement => {
  const id = useId();
  return (
    <Wrapper>
      <Label htmlFor={id}>{label}</Label>
      <TextAreaElement
        {...props}
        id={id}
        value={value}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onKeyDown={stopKeys}
        onChange={(ev) => onChange(ev.target.value)}
      />
      {hint ? <Hint id={`${id}-hint`}>{hint}</Hint> : null}
    </Wrapper>
  );
};

/** Un nouveau mot de passe, lisible : on va le donner à quelqu'un. */
export const NewPasswordInput = (props: {
  label: string;
  hint?: React.ReactNode;
  value: string;
  onChange: (value: string) => void;
}): React.ReactElement => {
  const id = useId();
  return (
    <Wrapper>
      <Label htmlFor={id}>{props.label}</Label>
      <Side>
        <InputElement
          id={id}
          type="text"
          value={props.value}
          minLength={6}
          // ce n'est pas le mot de passe de la personne qui écrit
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          aria-describedby={props.hint ? `${id}-hint` : undefined}
          onKeyDown={stopKeys}
          onChange={(ev) => props.onChange(ev.target.value)}
        />
        <Button.Secondary
          type="button"
          onClick={() => props.onChange(suggestPassword())}
        >
          Proposer
        </Button.Secondary>
      </Side>
      {props.hint ? <Hint id={`${id}-hint`}>{props.hint}</Hint> : null}
    </Wrapper>
  );
};

const Side = styled.div`
  display: flex;
  gap: 8px;

  > input {
    flex: 1;
    min-width: 0;
  }

  > button {
    flex-shrink: 0;
    height: 36px;
  }
`;

export const Checkbox = (props: {
  label: string;
  hint?: React.ReactNode;
  isChecked: boolean;
  isDisabled?: boolean;
  onChange: (isChecked: boolean) => void;
}): React.ReactElement => {
  const id = useId();
  return (
    <CheckRow>
      <input
        id={id}
        type="checkbox"
        checked={props.isChecked}
        disabled={props.isDisabled}
        aria-describedby={props.hint ? `${id}-hint` : undefined}
        onChange={(ev) => props.onChange(ev.target.checked)}
      />
      <div>
        <label htmlFor={id}>{props.label}</label>
        {props.hint ? (
          <Hint id={`${id}-hint`} style={{ marginTop: 2 }}>
            {props.hint}
          </Hint>
        ) : null}
      </div>
    </CheckRow>
  );
};

const CheckRow = styled.div`
  display: flex;
  gap: 10px;
  margin-bottom: 16px;

  > input {
    flex-shrink: 0;
    width: 18px;
    height: 18px;
    margin: 1px 0 0;
    accent-color: ${ds.colors.accent};
    cursor: pointer;
  }

  label {
    font-size: 13.5px;
    font-weight: 500;
    line-height: 1.5;
    color: ${ds.colors.textPrimary};
    cursor: pointer;
  }
`;

/** Une valeur à transmettre, avec son bouton « Copier ». */
export const CopyRow = (props: {
  label: string;
  value: string;
}): React.ReactElement => {
  const [isCopied, setIsCopied] = React.useState(false);
  React.useEffect(() => {
    if (!isCopied) return;
    const timeout = setTimeout(() => setIsCopied(false), 2000);
    return () => clearTimeout(timeout);
  }, [isCopied]);
  return (
    <CopyLine>
      <dt>{props.label}</dt>
      <dd>{props.value}</dd>
      {/* absent hors HTTPS, sur un réseau local */}
      {navigator.clipboard ? (
        <CopyButton
          type="button"
          aria-label={`Copier : ${props.label}`}
          onClick={() =>
            navigator.clipboard
              .writeText(props.value)
              .then(() => setIsCopied(true), console.error)
          }
        >
          {isCopied ? (
            <Icon.Check boxSize="14px" />
          ) : (
            <Icon.Clipboard boxSize="14px" />
          )}
          {isCopied ? "Copié" : "Copier"}
        </CopyButton>
      ) : null}
    </CopyLine>
  );
};

export const CopyList = styled.dl`
  margin: 0 0 24px;
  border-top: 1px solid ${ds.colors.border};
`;

const CopyLine = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0 12px;
  min-height: 44px;
  padding: 5px 0;
  border-bottom: 1px solid ${ds.colors.border};
  font-size: 13.5px;
  line-height: 1.45;

  > dt {
    flex: 0 0 150px;
    color: ${ds.colors.textSecondary};
  }

  > dd {
    flex: 1 1 180px;
    min-width: 0;
    margin: 0;
    color: ${ds.colors.textPrimary};
    overflow-wrap: anywhere;
    user-select: all;
  }

  /* l'étiquette passe au-dessus, le bouton reste au bout de sa valeur */
  @media (max-width: 560px) {
    padding: 8px 0;

    > dt {
      flex-basis: 100%;
    }

    > dd {
      flex-basis: 0;
    }
  }
`;

const CopyButton = styled.button`
  ${controlBase}
  flex-shrink: 0;
`;

export const SectionTitle = styled.h3`
  margin: 32px 0 12px;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.4;
  color: ${ds.colors.textPrimary};

  &:first-of-type {
    margin-top: 0;
  }
`;

export const Paragraph = styled.p`
  max-width: 68ch;
  margin: 0 0 16px;
  font-size: 13.5px;
  line-height: 1.55;
  color: ${ds.colors.textSecondary};
`;

const TONES = {
  info: { background: ds.colors.hover, border: ds.colors.border },
  success: {
    background: ds.colors.successMuted,
    border: "rgba(70,193,122,0.3)",
  },
  warning: {
    background: "rgba(245,165,36,0.1)",
    border: "rgba(245,165,36,0.32)",
  },
  danger: { background: ds.colors.dangerMuted, border: "rgba(229,72,77,0.36)" },
};

export type NoticeTone = keyof typeof TONES;

const NoticeBox = styled.div<{ tone: NoticeTone }>`
  margin: 0 0 16px;
  padding: 10px 14px;
  border: 1px solid ${(p) => TONES[p.tone].border};
  border-radius: ${ds.radii.md};
  background: ${(p) => TONES[p.tone].background};
  font-size: 13.5px;
  line-height: 1.5;
  color: ${ds.colors.textPrimary};
  overflow-wrap: anywhere;
`;

export const Notice: React.FC<{ tone: NoticeTone }> = ({ tone, children }) => (
  <NoticeBox tone={tone} role={tone === "danger" ? "alert" : "status"}>
    {children}
  </NoticeBox>
);

export const FormActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
`;

export type Message = { tone: NoticeTone; text: React.ReactNode } | null;

/** Une action à la fois par section, avec ce qu'elle a donné. */
export const useTask = () => {
  const [task, setTask] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<Message>(null);
  const isMounted = React.useRef(true);
  React.useEffect(
    () => () => {
      isMounted.current = false;
    },
    []
  );
  const run = async (name: string, process: () => Promise<Message>) => {
    setMessage(null);
    setTask(name);
    const result = await process().catch(
      (err: Error): Message => ({ tone: "danger", text: err.message })
    );
    if (!isMounted.current) return;
    setMessage(result);
    setTask(null);
  };
  return { task, message, setMessage, run };
};
