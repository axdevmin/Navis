import * as React from "react";
import styled from "@emotion/styled/macro";
import {
  CompassGate,
  FieldLabel,
  Footnote,
  TextField,
} from "./brand/compass-gate";
import * as Button from "./button";
import { ds } from "./design-system";

const Form = styled.form`
  max-width: 380px;

  button {
    width: 100%;
    justify-content: center;
    margin-top: 16px;
  }
`;

const ErrorMessage = styled.p`
  margin: 10px 0 0;
  font-size: 14px;
  line-height: 1.5;
  color: #f87171;
`;

const COPY = {
  DM: {
    title: "Écran du MJ",
    label: "Mot de passe du MJ",
    question: "Vous êtes joueur ?",
    link: "Aller à l'écran des joueurs",
    href: "/",
  },
  PC: {
    title: "Entrer à la table",
    label: "Mot de passe des joueurs",
    question: "Vous êtes le MJ ?",
    link: "Ouvrir l'écran du MJ",
    href: "/mj",
  },
};

export const AuthenticationScreen: React.FC<{
  onAuthenticate: (password: string) => void;
  requiredRole: "DM" | "PC";
  fetch: typeof fetch;
}> = ({ onAuthenticate, requiredRole = "DM", fetch }) => {
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [isLoading, setIsLoading] = React.useState(false);
  const copy = COPY[requiredRole];

  return (
    <CompassGate
      title={copy.title}
      // l'aiguille s'affole tant que le mot de passe n'est pas corrigé
      needle={isLoading ? "search" : error ? "lost" : "drift"}
    >
      <Form
        onSubmit={async (ev) => {
          ev.preventDefault();
          setError(null);
          setIsLoading(true);
          try {
            const result = await fetch("/auth", {
              headers: {
                Authorization: `Bearer ${password}`,
              },
            }).then((res) => res.json());
            if (
              result.data.role === requiredRole ||
              result.data.role === "DM"
            ) {
              // cet écran disparaît : plus rien à mettre à jour ici
              onAuthenticate(password);
              return;
            }
            setError("Ce n'est pas le bon mot de passe. Réessayez.");
          } catch {
            setError("Impossible de se connecter. Vérifiez votre réseau.");
          }
          setIsLoading(false);
        }}
      >
        <FieldLabel htmlFor="password">{copy.label}</FieldLabel>
        <TextField
          id="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(ev) => {
            setPassword(ev.target.value);
            setError(null);
          }}
          aria-invalid={error !== null}
          aria-describedby={error ? "password-error" : undefined}
          autoFocus
        />
        {error ? (
          <ErrorMessage id="password-error" role="alert">
            {error}
          </ErrorMessage>
        ) : null}
        <Button.Primary big type="submit" disabled={isLoading}>
          {isLoading ? "Connexion…" : "Se connecter"}
        </Button.Primary>
      </Form>
      <Footnote>
        {copy.question} <a href={copy.href}>{copy.link}</a>
      </Footnote>
    </CompassGate>
  );
};
