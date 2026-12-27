import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import styled from "@emotion/styled/macro";
import { ds } from "../design-system";
import { controlBase } from "../ui";
import { Input } from "../input";
import { useLiveQuery } from "../hooks/use-live-query";
import { mapFolders_Query } from "./__generated__/mapFolders_Query.graphql";

const FoldersQuery = graphql`
  query mapFolders_Query @live {
    mapFolders
  }
`;

const NO_FOLDERS: ReadonlyArray<string> = [];

/** Les dossiers qui contiennent au moins une carte. */
export const useMapFolders = (): ReadonlyArray<string> =>
  useLiveQuery<mapFolders_Query>(FoldersQuery).data?.mapFolders ?? NO_FOLDERS;

/** null : toutes les cartes ; vide : celles sans dossier. */
export type FolderFilter = string | null;

/** Le dossier affiché ; revient à « Toutes » quand il n'existe plus. */
export const useFolderFilter = (folders: ReadonlyArray<string>) => {
  const [folder, setFolder] = React.useState<FolderFilter>(null);
  const isGone = folder !== null && folder !== "" && !folders.includes(folder);
  React.useEffect(() => {
    if (isGone) setFolder(null);
  }, [isGone]);
  return [folder, setFolder] as const;
};

/** Rien tant qu'aucune carte n'est rangée. */
export const FolderFilters = (props: {
  folders: ReadonlyArray<string>;
  folder: FolderFilter;
  setFolder: (folder: FolderFilter) => void;
}): React.ReactElement | null =>
  props.folders.length === 0 ? null : (
    <Filters role="group" aria-label="Dossiers de cartes">
      {[
        { id: null, label: "Toutes" },
        ...props.folders.map((name) => ({ id: name, label: name })),
        { id: "", label: "Sans dossier" },
      ].map(({ id, label }) => (
        <Filter
          key={id ?? "toutes"}
          type="button"
          title={label}
          aria-pressed={id === props.folder}
          onClick={() => props.setFolder(id)}
        >
          {label}
        </Filter>
      ))}
    </Filters>
  );

const NEW_FOLDER = "\u0000nouveau";

/** Range une carte : un dossier existant, un nouveau, ou aucun. */
export const FolderPicker = (props: {
  folder: string | null;
  folders: ReadonlyArray<string>;
  onChange: (folder: string) => void;
}): React.ReactElement => {
  const [isNaming, setIsNaming] = React.useState(false);
  const isCancelledRef = React.useRef(false);

  if (isNaming) {
    return (
      <Picker as="div">
        Dossier
        <Input
          autoFocus
          maxLength={60}
          placeholder="Nom du dossier, puis Entrée"
          aria-label="Nom du nouveau dossier"
          onKeyDown={(ev) => {
            if (ev.key === "Enter") {
              // la fenêtre est un formulaire
              ev.preventDefault();
              ev.currentTarget.blur();
            } else if (ev.key === "Escape") {
              // sans fermer la fenêtre derrière
              ev.stopPropagation();
              isCancelledRef.current = true;
              ev.currentTarget.blur();
            }
          }}
          onBlur={(ev) => {
            const name = ev.target.value.trim();
            if (!isCancelledRef.current && name !== "") props.onChange(name);
            isCancelledRef.current = false;
            setIsNaming(false);
          }}
        />
      </Picker>
    );
  }

  // le dossier vient d'être choisi : la liste commune ne le connaît pas encore
  const names =
    props.folder !== null && !props.folders.includes(props.folder)
      ? [...props.folders, props.folder]
      : props.folders;
  return (
    <Picker>
      Dossier
      <select
        value={props.folder ?? ""}
        onChange={(ev) => {
          if (ev.target.value === NEW_FOLDER) setIsNaming(true);
          else props.onChange(ev.target.value);
        }}
      >
        <option value="">Aucun</option>
        {names.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
        <option value={NEW_FOLDER}>Nouveau dossier…</option>
      </select>
    </Picker>
  );
};

const Filters = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
  /* beaucoup de dossiers ne doivent pas chasser les cartes */
  max-height: 92px;
  padding-top: 8px;
  overflow-y: auto;
`;

const Filter = styled.button`
  ${controlBase}
  display: block;
  max-width: 100%;
  height: 28px;
  padding: 0 8px;
  overflow: hidden;
  text-overflow: ellipsis;

  &[aria-pressed="true"] {
    background: ${ds.colors.selected};
    color: ${ds.colors.textPrimary};
  }
`;

const Picker = styled.label`
  display: flex;
  align-items: center;
  gap: 10px;
  color: ${ds.colors.textSecondary};
  font-family: ${ds.font.sans};
  font-size: 13px;

  > select {
    max-width: 260px;
    height: 32px;
    padding: 0 8px;
    border: 1px solid ${ds.colors.borderStrong};
    border-radius: ${ds.radii.md};
    background: ${ds.colors.surfaceHover};
    color: ${ds.colors.textPrimary};
    font-family: ${ds.font.sans};
    font-size: 13px;
  }

  > input {
    max-width: 260px;
  }
`;
