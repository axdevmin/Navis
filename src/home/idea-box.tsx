import * as React from "react";
import styled from "@emotion/styled/macro";
import { requestApi } from "../api";
import { FieldLabel, TextField } from "../brand/compass-gate";
import * as Button from "../button";
import { ds } from "../design-system";

export type Ideas = { text: string; version: string };

const MAX_LENGTH = 1000;
const AUTHOR_KEY = "navis.ideaAuthor";

/** Le fichier d'idées partagé : tout le monde le lit et y ajoute. */
export const IdeaBox = (): React.ReactElement => {
  const [ideas, setIdeas] = React.useState<string | null>(null);
  const [text, setText] = React.useState("");
  const [author, setAuthor] = React.useState(
    () => window.localStorage.getItem(AUTHOR_KEY) ?? ""
  );
  const [error, setError] = React.useState<string | null>(null);
  const [isSending, setIsSending] = React.useState(false);
  const [isSent, setIsSent] = React.useState(false);
  const listRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    requestApi<Ideas>("/ideas").then(
      (result) => setIdeas(result.text),
      (err: Error) => setError(err.message)
    );
  }, []);

  // les plus récentes sont à la fin
  React.useLayoutEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [ideas]);

  const send = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setError(null);
    setIsSending(true);
    try {
      const result = await requestApi<Ideas>("/ideas", {
        method: "POST",
        body: { text, author },
      });
      window.localStorage.setItem(AUTHOR_KEY, author.trim());
      setIdeas(result.text);
      setText("");
      setIsSent(true);
    } catch (err) {
      setError((err as Error).message);
    }
    setIsSending(false);
  };

  return (
    <>
      <Intro>
        Une envie, un truc qui coince en séance ? Notez-le ici : tout le monde
        peut lire et ajouter, à toutes les tables.
      </Intro>
      <List ref={listRef} tabIndex={0} aria-label="Idées déjà notées">
        {ideas === null
          ? error
            ? "Les idées n'ont pas pu être chargées."
            : "Chargement…"
          : ideas.trim() || "Aucune idée pour l'instant. À vous l'honneur."}
      </List>
      <form onSubmit={send}>
        <FieldLabel htmlFor="idea">Votre idée</FieldLabel>
        <TextArea
          id="idea"
          as="textarea"
          rows={3}
          maxLength={MAX_LENGTH}
          value={text}
          onChange={(ev) => {
            setText(ev.target.value);
            setIsSent(false);
          }}
        />
        <Bottom>
          <TextField
            type="text"
            aria-label="Votre prénom, facultatif"
            placeholder="Votre prénom (facultatif)"
            maxLength={40}
            autoComplete="given-name"
            value={author}
            onChange={(ev) => setAuthor(ev.target.value)}
          />
          <Button.Primary
            big
            type="submit"
            disabled={isSending || text.trim() === ""}
          >
            {isSending ? "Envoi…" : "Ajouter l'idée"}
          </Button.Primary>
        </Bottom>
        <Feedback role="status" data-is-error={error !== null}>
          {error ?? (isSent ? "C'est noté, merci !" : "")}
        </Feedback>
      </form>
    </>
  );
};

const Intro = styled.p`
  max-width: 52ch;
  margin: 0 0 20px;
  font-size: 15px;
  line-height: 1.55;
  color: ${ds.colors.textSecondary};
`;

const List = styled.div`
  max-height: min(34vh, 320px);
  margin-bottom: 24px;
  padding: 14px 16px;
  overflow-y: auto;
  border: 1px solid ${ds.colors.border};
  border-radius: ${ds.radii.md};
  background: ${ds.colors.surface};
  font-size: 14px;
  line-height: 1.6;
  color: ${ds.colors.textPrimary};
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  touch-action: pan-y;

  &:focus-visible {
    outline: 2px solid ${ds.colors.accentBorder};
    outline-offset: 2px;
  }
`;

const TextArea = styled(TextField)<{ rows?: number }>`
  display: block;
  height: auto;
  min-height: 84px;
  padding: 10px 14px;
  line-height: 1.5;
  resize: vertical;
` as React.FC<
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & { as: string }
>;

const Bottom = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 10px;

  > input {
    flex: 1 1 200px;
    width: auto;
  }

  > button {
    height: 46px;
    flex: 0 0 auto;
  }
`;

const Feedback = styled.p`
  min-height: 21px;
  margin: 10px 0 0;
  font-size: 14px;
  line-height: 1.5;
  color: ${ds.colors.success};

  &[data-is-error="true"] {
    color: #f87171;
  }
`;
