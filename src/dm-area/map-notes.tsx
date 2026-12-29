import * as React from "react";
import styled from "@emotion/styled/macro";
import graphql from "babel-plugin-relay/macro";
import { useFragment, useMutation } from "relay-hooks";
import * as Icon from "../feather-icons";
import { ds } from "../design-system";
import { controlBase, isSearchShortcut } from "../ui";
import { OPEN_WIKI_SPACE_EVENT } from "./wiki/wiki-panel";
import { mapNotes_MapFragment$key } from "./__generated__/mapNotes_MapFragment.graphql";
import { mapNotes_MapUpdateDescriptionMutation } from "./__generated__/mapNotes_MapUpdateDescriptionMutation.graphql";

const MapNotesFragment = graphql`
  fragment mapNotes_MapFragment on Map {
    id
    description
  }
`;

const MapUpdateDescriptionMutation = graphql`
  mutation mapNotes_MapUpdateDescriptionMutation(
    $input: MapUpdateDescriptionInput!
  ) {
    mapUpdateDescription(input: $input) {
      updatedMap {
        id
        description
      }
    }
  }
`;

/** Délai sans frappe avant l'enregistrement automatique. */
const AUTOSAVE_DELAY_MS = 700;

type SaveState = "saved" | "pending" | "error";

/** Notes du MJ sur la carte affichée, enregistrées au fil de la frappe. */
export const MapNotesPanel = (props: {
  map: mapNotes_MapFragment$key;
  autoFocus?: boolean;
}): React.ReactElement => {
  const map = useFragment(MapNotesFragment, props.map);
  const [mutate] = useMutation<mapNotes_MapUpdateDescriptionMutation>(
    MapUpdateDescriptionMutation
  );
  return (
    <NotesEditor
      // la clé remet le brouillon à zéro quand on change de carte
      key={map.id}
      text={map.description}
      save={(newDescription) =>
        mutate({ variables: { input: { mapId: map.id, newDescription } } })
      }
      autoFocus={props.autoFocus}
      placeholder="Ce qu'il faut avoir sous les yeux pour cette carte : pièges, PNJ, descriptions à lire…"
    />
  );
};

/** Un texte enregistré tout seul. Une `key` par texte : le brouillon suit. */
export const NotesEditor = (props: {
  text: string;
  save: (text: string) => Promise<unknown>;
  placeholder: string;
  autoFocus?: boolean;
}): React.ReactElement => {
  const [draft, setDraft] = React.useState(props.text);
  const mutateRef = React.useRef(props.save);
  React.useEffect(() => {
    mutateRef.current = props.save;
  });
  const [saveState, setSaveState] = React.useState<SaveState>("saved");

  // Dernière valeur connue du serveur et dernière valeur saisie, lisibles
  // depuis les minuteries et le démontage.
  const savedRef = React.useRef(props.text);
  const draftRef = React.useRef(draft);
  const timeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const save = React.useCallback(() => {
    if (timeoutRef.current !== null) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    const value = draftRef.current;
    if (value === savedRef.current) {
      return;
    }
    savedRef.current = value;
    mutateRef
      .current(value)
      .then(() => {
        if (draftRef.current === value) {
          setSaveState("saved");
        }
      })
      .catch(() => {
        // on retentera à la prochaine frappe ou à la fermeture
        savedRef.current = props.text;
        setSaveState("error");
      });
  }, [props.text]);

  // Une modification venue d'ailleurs (fenêtre Cartes) remplace le texte
  // seulement si rien n'est en cours de saisie ici.
  React.useEffect(() => {
    if (draftRef.current === savedRef.current) {
      savedRef.current = props.text;
      draftRef.current = props.text;
      setDraft(props.text);
    }
  }, [props.text]);

  // Rien ne se perd à la fermeture du panneau ou au changement de carte.
  const saveRef = React.useRef(save);
  React.useEffect(() => {
    saveRef.current = save;
  });
  React.useEffect(() => () => saveRef.current(), []);

  return (
    <Panel
      onKeyDown={(ev) => {
        if (isSearchShortcut(ev)) return;
        // la saisie ne doit déclencher aucun raccourci de la carte
        ev.stopPropagation();
      }}
    >
      <Header>
        <SaveStatus state={saveState} aria-live="polite">
          {saveState === "saved"
            ? "Enregistré"
            : saveState === "pending"
            ? "Enregistrement…"
            : "Non enregistré"}
        </SaveStatus>
        <WikiLink
          type="button"
          onClick={() => window.dispatchEvent(new Event(OPEN_WIKI_SPACE_EVENT))}
        >
          <Icon.Book boxSize="14px" />
          Page dans le wiki
        </WikiLink>
      </Header>
      <TextArea
        autoFocus={props.autoFocus}
        value={draft}
        placeholder={props.placeholder}
        spellCheck={false}
        onChange={(ev) => {
          const value = ev.target.value;
          draftRef.current = value;
          setDraft(value);
          setSaveState("pending");
          if (timeoutRef.current !== null) {
            clearTimeout(timeoutRef.current);
          }
          timeoutRef.current = setTimeout(save, AUTOSAVE_DELAY_MS);
        }}
        onBlur={save}
      />
    </Panel>
  );
};

const Panel = styled.div`
  display: flex;
  flex-direction: column;
  height: 100%;
`;

const Header = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 8px 0 16px;
`;

const SaveStatus = styled.span<{ state: SaveState }>`
  flex-shrink: 0;
  font-size: 12px;
  color: ${(p) =>
    p.state === "error" ? ds.colors.danger : ds.colors.textMuted};
`;

const WikiLink = styled.button`
  ${controlBase}
`;

const TextArea = styled.textarea`
  display: block;
  width: 100%;
  flex: 1;
  min-height: 120px;
  padding: 8px 16px 16px;
  border: none;
  outline: none !important;
  resize: none;
  background: transparent;
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 14px;
  line-height: 1.55;

  &::placeholder {
    color: ${ds.colors.textMuted};
  }
`;
