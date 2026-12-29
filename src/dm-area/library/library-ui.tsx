import * as React from "react";
import styled from "@emotion/styled/macro";
import * as Icon from "../../feather-icons";
import { ds } from "../../design-system";
import { controlBase } from "../../ui";
import { Input } from "../../input";

/** Titre d'une grande fenêtre, avec sa croix. */
export const WindowHeader: React.FC<{
  title: string;
  /** Absent : la fenêtre ne peut pas être fermée (aucune carte chargée). */
  onClose?: () => void;
}> = (props) => (
  <Header>
    <Title>{props.title}</Title>
    {props.children}
    {props.onClose ? (
      <IconButton
        type="button"
        onClick={props.onClose}
        aria-label="Fermer"
        title="Fermer (Échap)"
        style={{ marginLeft: "auto" }}
      >
        <Icon.X boxSize="16px" />
      </IconButton>
    ) : null}
  </Header>
);

/** Recherche, bouton d'ajout et filtres : les mêmes dans les deux rayons. */
export const LibraryTools = (props: {
  search: string;
  setSearch: (search: string) => void;
  placeholder: string;
  addButton: React.ReactNode;
  /** Absent : le rayon est déjà en grand. */
  expand?: () => void;
  filters: ReadonlyArray<{ id: string | null; label: string }>;
  filter: string | null;
  setFilter: (filter: string | null) => void;
}): React.ReactElement => (
  <Tools>
    <ToolsRow>
      <Input
        type="search"
        placeholder={props.placeholder}
        aria-label={props.placeholder}
        value={props.search}
        onChange={(ev) => props.setSearch(ev.target.value)}
      />
      {props.addButton}
      {props.expand ? (
        <IconButton
          type="button"
          title="Ouvrir en grand"
          aria-label="Ouvrir en grand"
          onClick={props.expand}
        >
          <Icon.Maximize boxSize="16px" />
        </IconButton>
      ) : null}
    </ToolsRow>
    {props.filters.length > 1 ? (
      <Filters role="group" aria-label="Filtrer">
        {props.filters.map((filter) => (
          <Filter
            key={filter.id ?? ""}
            type="button"
            aria-pressed={filter.id === props.filter}
            onClick={() => props.setFilter(filter.id)}
          >
            {filter.label}
          </Filter>
        ))}
      </Filters>
    ) : null}
  </Tools>
);

export const Shelf = styled.div`
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
`;

export const ShelfList = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 4px 12px 16px;
`;

export const ShelfGrid = styled.div<{ minWidth: number }>`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(${(p) => p.minWidth}px, 1fr));
  gap: 8px;
`;

export const ShelfMessage = styled.p`
  margin: 0;
  padding: 28px 12px;
  color: ${ds.colors.textSecondary};
  font-size: 13px;
  line-height: 1.5;
  text-align: center;
`;

export const ShelfError = styled.p`
  margin: 0 12px 8px;
  padding: 8px 10px;
  border-radius: ${ds.radii.md};
  background: ${ds.colors.dangerMuted};
  color: ${ds.colors.danger};
  font-size: 13px;
`;

export const IconButton = styled.button`
  ${controlBase}
  flex-shrink: 0;
  justify-content: center;
  width: 32px;
  padding: 0;
`;

export const AddButton = styled.button`
  ${controlBase}
  flex-shrink: 0;
  gap: 6px;
  height: 36px;
  background: ${ds.colors.selected};
  color: ${ds.colors.textPrimary};
`;

const Header = styled.div`
  display: flex;
  align-items: center;
  gap: 16px;
  width: 100%;
  height: 52px;
  flex-shrink: 0;
  padding: 0 10px 0 16px;
  border-bottom: 1px solid ${ds.colors.border};
  font-family: ${ds.font.sans};
`;

const Title = styled.h2`
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: ${ds.colors.textPrimary};
`;

const Tools = styled.div`
  flex-shrink: 0;
  padding: 0 12px 8px;
`;

const ToolsRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;

  input {
    flex: 1;
    min-width: 0;
  }
`;

const Filters = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
  padding-top: 8px;
`;

const Filter = styled.button`
  ${controlBase}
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
