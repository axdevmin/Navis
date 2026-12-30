import * as React from "react";
import styled from "@emotion/styled/macro";
import graphql from "babel-plugin-relay/macro";
import { useFragment, useMutation } from "relay-hooks";
import * as Icon from "../feather-icons";
import { ds } from "../design-system";
import { useAutosave } from "../hooks/use-autosave";
import { useIntegrations } from "../hooks/use-integrations";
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
  const note = useAutosave(props.text, props.save);
  const { hasWiki } = useIntegrations();

  return (
    <Panel
      onKeyDown={(ev) => {
        if (isSearchShortcut(ev)) return;
        // la saisie ne doit déclencher aucun raccourci de la carte
        ev.stopPropagation();
      }}
    >
      <Header>
        <SaveStatus state={note.state} aria-live="polite">
          {note.state === "saved"
            ? "Enregistré"
            : note.state === "pending"
            ? "Enregistrement…"
            : "Non enregistré"}
        </SaveStatus>
        {hasWiki ? (
          <WikiLink
            type="button"
            onClick={() =>
              window.dispatchEvent(new Event(OPEN_WIKI_SPACE_EVENT))
            }
          >
            <Icon.Book boxSize="14px" />
            Page dans le wiki
          </WikiLink>
        ) : null}
      </Header>
      <TextArea
        autoFocus={props.autoFocus}
        value={note.draft}
        placeholder={props.placeholder}
        spellCheck={false}
        onChange={(ev) => note.change(ev.target.value)}
        onBlur={note.save}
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

const SaveStatus = styled.span<{ state: string }>`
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
