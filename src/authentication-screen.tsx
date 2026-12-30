import * as React from "react";
import styled from "@emotion/styled/macro";
import { ApiError } from "./api";
import {
  CompassGate,
  FieldLabel,
  Footnote,
  TextField,
} from "./brand/compass-gate";
import * as Button from "./button";
import { ds } from "./design-system";
import { nameGameMaster, ofGameMaster } from "./game-master";
import { buildTableUrl, buildUrl } from "./public-url";
import { getCurrentTable } from "./table";
import { AccessScreen, logIn, Pass } from "./table-access";

const Form = styled.form`
  max-width: 380px;

  button {
    width: 100%;
    justify-content: center;
    margin-top: 16px;
  }
`;

const Subtitle = styled.p`
  max-width: 52ch;
  margin: -12px 0 28px;
  font-size: 16px;
  line-height: 1.5;
  color: ${ds.colors.textSecondary};
`;

const ErrorMessage = styled.p`
  margin: 10px 0 0;
  font-size: 14px;
  line-height: 1.5;
  color: #f87171;
`;

/** Pour le gestionnaire de mots de passe : un compte par table et par rôle. */
const AccountName = styled.input`
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
`;

const getCopy = () => ({
  DM: {
    label: `Mot de passe ${ofGameMaster()}`,
    question: "Vous êtes joueur ?",
    link: "Aller à l'écran des joueurs",
    path: "",
  },
  PC: {
    label: "Mot de passe des joueurs",
    question: `Vous êtes ${nameGameMaster()} ?`,
    link: "Mener la partie",
    path: "/mj",
  },
});

export const AuthenticationScreen: React.FC<{
  screen: AccessScreen;
  onAuthenticate: (pass: Pass) => void;
  /** Pourquoi on redemande le mot de passe. */
  notice?: string;
}> = ({ screen, onAuthenticate, notice }) => {
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [isLoading, setIsLoading] = React.useState(false);
  const copy = getCopy()[screen];
  const table = getCurrentTable();
  const name = table?.name ?? "Navis";

  return (
    <CompassGate
      title={name}
      // l'aiguille s'affole tant que le mot de passe n'est pas corrigé
      needle={isLoading ? "search" : error ? "lost" : "drift"}
    >
      <Subtitle>
        {screen === "DM"
          ? `Écran ${ofGameMaster()}`
          : table?.gameMaster
          ? `Table menée par ${table.gameMaster}`
          : "Entrer à la table"}
      </Subtitle>
      {notice ? <Subtitle role="status">{notice}</Subtitle> : null}
      <Form
        onSubmit={async (ev) => {
          ev.preventDefault();
          setError(null);
          setIsLoading(true);
          try {
            // cet écran disparaît : plus rien à mettre à jour ici
            onAuthenticate(await logIn(screen, password));
          } catch (err) {
            setError((err as ApiError).message);
            setIsLoading(false);
          }
        }}
      >
        <AccountName
          type="text"
          autoComplete="username"
          value={screen === "DM" ? `${name} (MJ)` : name}
          readOnly
          tabIndex={-1}
          aria-hidden="true"
        />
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
          {isLoading ? "Connexion…" : "Entrer"}
        </Button.Primary>
      </Form>
      <Footnote>
        {copy.question} <a href={buildTableUrl(copy.path)}>{copy.link}</a>
        <br />
        Une autre partie ? <a href={buildUrl("/")}>Voir toutes les tables</a>
      </Footnote>
    </CompassGate>
  );
};
