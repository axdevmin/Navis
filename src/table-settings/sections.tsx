import * as React from "react";
import styled from "@emotion/styled/macro";
import * as Button from "../button";
import { ds } from "../design-system";
import { nameGameMaster, ofGameMaster } from "../game-master";
import { formatLastPlayed } from "../home/format-last-played";
import { buildTableUrl } from "../public-url";
import {
  Checkbox,
  CopyList,
  CopyRow,
  FormActions,
  NewPasswordInput,
  Notice,
  Paragraph,
  SectionTitle,
  TextArea,
  TextInput,
  useTask,
} from "./fields";
import { formatBytes, formatDay, formatHours } from "./format";
import type { SectionProps, TableSettingsData } from "./types";

/** Le formulaire repart des valeurs du serveur quand elles changent. */
const useDraft = <T extends Record<string, unknown>>(saved: T) => {
  const [draft, setDraft] = React.useState(saved);
  const key = JSON.stringify(saved);
  const savedKey = React.useRef(key);
  React.useEffect(() => {
    if (savedKey.current === key) return;
    savedKey.current = key;
    setDraft(JSON.parse(key));
  }, [key]);
  const set =
    <K extends keyof T>(name: K) =>
    (value: T[K]) =>
      setDraft((current) => ({ ...current, [name]: value }));
  return { draft, set, isChanged: JSON.stringify(draft) !== key };
};

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString("fr-FR")} ${count > 1 ? many : one}`;

// --- Table -----------------------------------------------------------------

const Stats = ({ data }: { data: TableSettingsData }) => {
  const { stats, presence } = data;
  const rows: Array<[string, string]> = [];
  if (presence) {
    rows.push([
      "En ce moment",
      presence.players + presence.boards === 0
        ? "Personne"
        : [
            presence.players ? plural(presence.players, "joueur") : null,
            presence.boards
              ? plural(presence.boards, "écran de plateau", "écrans de plateau")
              : null,
          ]
            .filter(Boolean)
            .join(", "),
    ]);
  }
  rows.push(["Activité", formatLastPlayed(data.lastPlayedAt)]);
  if (stats) {
    rows.push(
      ["Cartes", stats.mapCount.toLocaleString("fr-FR")],
      ["Personnages", stats.characterCount.toLocaleString("fr-FR")],
      ["Images du carnet", stats.imageCount.toLocaleString("fr-FR")],
      [
        "Séances enregistrées",
        stats.sessionCount === 0
          ? "Aucune"
          : `${stats.sessionCount} (${formatHours(stats.recordedSeconds)})`,
      ],
      ["Place occupée", formatBytes(stats.diskBytes)]
    );
  }
  rows.push(["Créée le", formatDay(data.createdAt)]);
  return (
    <StatList>
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </StatList>
  );
};

const StatList = styled.dl`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
  gap: 0 32px;
  margin: 0 0 28px;
  font-size: 13.5px;
  line-height: 1.45;

  > div {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    padding: 8px 0;
    border-bottom: 1px solid ${ds.colors.border};
  }

  dt {
    color: ${ds.colors.textSecondary};
  }

  dd {
    margin: 0;
    text-align: right;
    font-variant-numeric: tabular-nums;
    color: ${ds.colors.textPrimary};
  }
`;

export const DetailsSection = ({
  data,
  request,
  onChange,
}: SectionProps): React.ReactElement => {
  const { draft, set, isChanged } = useDraft({
    name: data.name,
    gameMaster: data.gameMaster,
    description: data.description,
    isListed: data.isListed,
    slug: data.slug,
  });
  const { task, message, run } = useTask();
  return (
    <>
      <Stats data={data} />
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          run("save", async () => {
            onChange(await request("", { method: "PATCH", body: draft }));
            return { tone: "success", text: "Enregistré." };
          });
        }}
      >
        <TextInput
          label="Nom de la table"
          value={draft.name}
          onChange={set("name")}
          maxLength={60}
          required
        />
        <TextInput
          label="Nom du MJ"
          hint="Affiché à l'accueil, et partout où Navis parle du MJ."
          value={draft.gameMaster}
          onChange={set("gameMaster")}
          maxLength={60}
        />
        <TextArea
          label="Présentation"
          hint="Une phrase, affichée sous le nom à l'accueil."
          value={draft.description}
          onChange={set("description")}
          maxLength={200}
          rows={2}
        />
        <TextInput
          label="Adresse"
          prefix={`${window.location.host}/table-`}
          hint="Les liens déjà partagés continueront de marcher."
          value={draft.slug}
          onChange={(value) => set("slug")(value.toLowerCase())}
          maxLength={40}
          autoCapitalize="off"
          spellCheck={false}
          required
        />
        <Checkbox
          label="Affichée à l'accueil de Navis"
          hint="Décochée, la table reste ouverte à qui connaît son adresse."
          isChecked={draft.isListed}
          onChange={set("isListed")}
        />
        {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
        <FormActions>
          <Button.Primary type="submit" disabled={!isChanged || task !== null}>
            {task === "save" ? "Enregistrement…" : "Enregistrer"}
          </Button.Primary>
        </FormActions>
      </form>
    </>
  );
};

// --- Accès -----------------------------------------------------------------

const PasswordForm = (props: {
  label: string;
  hint: string;
  submitLabel: string;
  save: (password: string) => Promise<void>;
}) => {
  const [password, setPassword] = React.useState("");
  const { task, message, setMessage, run } = useTask();
  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault();
        run("save", async () => {
          await props.save(password.trim());
          setPassword("");
          return {
            tone: "success",
            text: (
              <>
                Changé. Nouveau mot de passe :{" "}
                <strong>{password.trim()}</strong>
              </>
            ),
          };
        });
      }}
    >
      <NewPasswordInput
        label={props.label}
        hint={props.hint}
        value={password}
        onChange={(value) => {
          setPassword(value);
          setMessage(null);
        }}
      />
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
      <FormActions>
        <Button.Primary
          type="submit"
          disabled={password.trim() === "" || task !== null}
        >
          {task ? "Changement…" : props.submitLabel}
        </Button.Primary>
      </FormActions>
    </form>
  );
};

const toAddress = (path: string, slug: string) =>
  new URL(buildTableUrl(path, slug), window.location.href).href;

export const AccessSection = ({
  data,
  request,
  onChange,
  isAdmin,
  changeOwnPassword,
}: SectionProps & {
  /** Pour le MJ : son écran doit rester ouvert avec le nouveau. */
  changeOwnPassword?: (
    request: Promise<TableSettingsData & { token?: string }>
  ) => Promise<TableSettingsData>;
}): React.ReactElement => {
  const save = (role: "pc" | "dm") => async (password: string) => {
    const sent = request<TableSettingsData & { token?: string }>(
      `/passwords/${role}`,
      { method: "PUT", body: { password } }
    );
    onChange(
      await (role === "dm" && changeOwnPassword
        ? changeOwnPassword(sent)
        : sent)
    );
  };
  return (
    <>
      <SectionTitle>Adresses à partager</SectionTitle>
      <CopyList>
        <CopyRow label="Joueurs" value={toAddress("", data.slug)} />
        <CopyRow
          label={data.gameMaster ? nameGameMaster(data.gameMaster) : "MJ"}
          value={toAddress("/mj", data.slug)}
        />
        <CopyRow
          label="Plateau projeté"
          value={toAddress("?map_only", data.slug)}
        />
      </CopyList>

      <SectionTitle>Mot de passe des joueurs</SectionTitle>
      {data.pcPassword !== null ? (
        <CopyList>
          <CopyRow label="Actuel" value={data.pcPassword} />
        </CopyList>
      ) : data.hasPcPassword ? (
        <Notice tone="warning">
          Le mot de passe actuel ne peut plus être relu. Il marche encore ;
          choisissez-en un nouveau pour pouvoir le donner.
        </Notice>
      ) : (
        <Notice tone="warning">
          Pas de mot de passe : quiconque a l'adresse entre comme joueur.
        </Notice>
      )}
      <PasswordForm
        label="Nouveau mot de passe des joueurs"
        hint="Six caractères au moins. Les joueurs connectés seront coupés et devront saisir le nouveau."
        submitLabel="Changer celui des joueurs"
        save={save("pc")}
      />

      <SectionTitle>Mot de passe {ofGameMaster(data.gameMaster)}</SectionTitle>
      {data.hasDmPassword ? (
        <Paragraph>
          Il n'est affiché nulle part, pas même à l'administrateur. S'il est
          oublié, choisissez-en un nouveau.
        </Paragraph>
      ) : (
        <Notice tone="danger">
          Pas de mot de passe : quiconque a l'adresse entre comme MJ, voit tout
          et peut tout effacer.
        </Notice>
      )}
      <PasswordForm
        label="Nouveau mot de passe du MJ"
        hint={
          isAdmin
            ? "Différent de celui des joueurs. Les écrans de MJ ouverts devront le saisir."
            : "Différent de celui des joueurs. Cet écran reste ouvert ; vos autres écrans de MJ devront le saisir."
        }
        submitLabel="Changer celui du MJ"
        save={save("dm")}
      />
    </>
  );
};

// --- Outline ---------------------------------------------------------------

export const OutlineSection = ({
  data,
  request,
  onChange,
}: SectionProps): React.ReactElement => {
  const { outline } = data;
  const { draft, set, isChanged } = useDraft({
    url: outline?.url ?? "",
    token: "",
    charactersCollection: outline?.charactersCollection ?? "",
    heroesFolder: outline?.heroesFolder ?? "",
    isMirrored: outline?.isMirrored ?? false,
  });
  const { task, message, run } = useTask();
  const isReady =
    draft.url.trim() !== "" && (draft.token !== "" || !!outline?.hasToken);
  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault();
        run("save", async () => {
          onChange(await request("/outline", { method: "PUT", body: draft }));
          try {
            await request("/outline/test", { method: "POST", body: draft });
          } catch (error) {
            return {
              tone: "warning",
              text: `Enregistré, mais la connexion ne marche pas : ${
                (error as Error).message
              }`,
            };
          }
          return { tone: "success", text: "Enregistré. Le wiki est relié." };
        });
      }}
    >
      <Paragraph>
        Le wiki Outline de votre monde : ses pages s'ouvrent à côté de la carte
        et ses personnages deviennent des tokens.
      </Paragraph>
      <TextInput
        label="Adresse du wiki"
        placeholder="https://wiki.exemple.fr"
        type="url"
        value={draft.url}
        onChange={set("url")}
        required
      />
      <TextInput
        label="Clé d'API"
        type="password"
        autoComplete="off"
        placeholder={
          outline?.hasToken
            ? `Gardée${
                outline.tokenHint ? `, finit par ${outline.tokenHint}` : ""
              }`
            : ""
        }
        hint="Dans Outline : Paramètres, puis API. Les droits de cette clé sont ceux du compte qui la crée."
        value={draft.token}
        onChange={set("token")}
      />
      <TextInput
        label="Collection des personnages"
        placeholder="Personnages"
        hint="Le nom exact de la collection où chaque personnage a sa page."
        value={draft.charactersCollection}
        onChange={set("charactersCollection")}
      />
      <TextInput
        label="Dossier du groupe"
        hint="La page qui range les personnages des joueurs dans cette collection. Vide si vous n'en avez pas."
        value={draft.heroesFolder}
        onChange={set("heroesFolder")}
      />
      {data.canMirror ? (
        <Checkbox
          label="Tenir à jour une page Navis dans le wiki"
          hint="Navis y recopie les cartes et les notes de la table."
          isChecked={draft.isMirrored}
          onChange={set("isMirrored")}
        />
      ) : null}
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
      <FormActions>
        <Button.Primary
          type="submit"
          disabled={!isReady || !isChanged || task !== null}
        >
          {task === "save" ? "Enregistrement…" : "Enregistrer"}
        </Button.Primary>
        <Button.Secondary
          type="button"
          disabled={!isReady || task !== null}
          onClick={() =>
            run("test", async () => {
              const { collections, hasCharacters } = await request<{
                collections: string[];
                hasCharacters: boolean;
              }>("/outline/test", { method: "POST", body: draft });
              const names = collections.join(", ") || "aucune";
              return hasCharacters
                ? {
                    tone: "success",
                    text: `La clé marche. Collections visibles : ${names}.`,
                  }
                : {
                    tone: "warning",
                    text: `La clé marche, mais la collection des personnages n'y est pas. Collections visibles : ${names}.`,
                  };
            })
          }
        >
          {task === "test" ? "Essai…" : "Tester"}
        </Button.Secondary>
        {outline ? (
          <Button.Tertiary
            type="button"
            danger
            disabled={task !== null}
            onClick={() =>
              run("remove", async () => {
                onChange(await request("/outline", { method: "DELETE" }));
                return {
                  tone: "info",
                  text: "Le wiki n'est plus relié. Rien n'y a été effacé.",
                };
              })
            }
          >
            Ne plus relier
          </Button.Tertiary>
        ) : null}
      </FormActions>
    </form>
  );
};

// --- Nextcloud -------------------------------------------------------------

export const NextcloudSection = ({
  data,
  request,
  onChange,
}: SectionProps): React.ReactElement => {
  const { nextcloud } = data;
  const { draft, set, isChanged } = useDraft({
    url: nextcloud?.url ?? "",
    user: nextcloud?.user ?? "",
    password: "",
    directory: nextcloud?.directory ?? data.suggestedDirectory,
  });
  const { task, message, run } = useTask();
  const isReady =
    draft.url.trim() !== "" &&
    draft.user.trim() !== "" &&
    draft.directory.trim() !== "" &&
    (draft.password !== "" || !!nextcloud?.hasPassword);
  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault();
        run("save", async () => {
          onChange(await request("/nextcloud", { method: "PUT", body: draft }));
          try {
            await request("/nextcloud/test", { method: "POST", body: draft });
          } catch (error) {
            return {
              tone: "warning",
              text: `Enregistré, mais la connexion ne marche pas : ${
                (error as Error).message
              }`,
            };
          }
          return { tone: "success", text: "Enregistré. Nextcloud est relié." };
        });
      }}
    >
      <Paragraph>
        Les séances enregistrées y sont envoyées, avec une copie de chaque
        sauvegarde de la table.
      </Paragraph>
      <TextInput
        label="Adresse de Nextcloud"
        placeholder="https://nuage.exemple.fr"
        type="url"
        value={draft.url}
        onChange={set("url")}
        required
      />
      <TextInput
        label="Utilisateur"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        value={draft.user}
        onChange={set("user")}
        required
      />
      <TextInput
        label="Mot de passe d'application"
        type="password"
        autoComplete="off"
        placeholder={nextcloud?.hasPassword ? "Gardé" : ""}
        hint="Dans Nextcloud : Paramètres personnels, puis Sécurité. N'utilisez pas votre mot de passe habituel."
        value={draft.password}
        onChange={set("password")}
      />
      <TextInput
        label="Dossier de la table"
        hint="Chaque table a le sien. Navis le crée s'il n'existe pas."
        value={draft.directory}
        onChange={set("directory")}
        required
      />
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
      <FormActions>
        <Button.Primary
          type="submit"
          disabled={!isReady || !isChanged || task !== null}
        >
          {task === "save" ? "Enregistrement…" : "Enregistrer"}
        </Button.Primary>
        <Button.Secondary
          type="button"
          disabled={!isReady || task !== null}
          onClick={() =>
            run("test", async () => {
              const { hasDirectory } = await request<{
                hasDirectory: boolean;
              }>("/nextcloud/test", { method: "POST", body: draft });
              return {
                tone: "success",
                text: hasDirectory
                  ? "La connexion marche et le dossier existe."
                  : "La connexion marche. Le dossier sera créé au premier envoi.",
              };
            })
          }
        >
          {task === "test" ? "Essai…" : "Tester"}
        </Button.Secondary>
        {nextcloud ? (
          <Button.Tertiary
            type="button"
            danger
            disabled={task !== null}
            onClick={() =>
              run("remove", async () => {
                onChange(await request("/nextcloud", { method: "DELETE" }));
                return {
                  tone: "info",
                  text: "Nextcloud n'est plus relié. Rien n'y a été effacé.",
                };
              })
            }
          >
            Ne plus relier
          </Button.Tertiary>
        ) : null}
      </FormActions>
    </form>
  );
};
