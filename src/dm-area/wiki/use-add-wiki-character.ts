import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useMutation, useQuery } from "relay-hooks";
import type { CombatFaction } from "../../map-typings";
import { buildApiUrl } from "../../public-url";
import { FACTION_META } from "../combat/combat-faction";
import { useTokenImageUpload } from "../token-image-upload";
import { useWikiRequest } from "./use-wiki";
import type { useAddWikiCharacter_LibraryQuery } from "./__generated__/useAddWikiCharacter_LibraryQuery.graphql";
import type { useAddWikiCharacter_SaveMutation } from "./__generated__/useAddWikiCharacter_SaveMutation.graphql";
import type { useAddWikiCharacter_AddToMapMutation } from "./__generated__/useAddWikiCharacter_AddToMapMutation.graphql";

export type WikiCharacter = {
  id: string;
  name: string;
  isAlive: boolean;
  group: string;
  faction: CombatFaction;
};

const LibraryQuery = graphql`
  query useAddWikiCharacter_LibraryQuery {
    libraryCharacters {
      id
      name
      tokenImage {
        id
        url
      }
    }
  }
`;

const SaveMutation = graphql`
  mutation useAddWikiCharacter_SaveMutation(
    $input: LibraryCharacterCreateInput!
  ) {
    libraryCharacterCreate(input: $input) {
      id
      name
      tokenImage {
        id
        url
      }
    }
  }
`;

const AddToMapMutation = graphql`
  mutation useAddWikiCharacter_AddToMapMutation($input: MapTokenAddManyInput!) {
    mapTokenAddMany(input: $input)
  }
`;

const IMAGE = /!\[[^\]]*\]\((\/outline\/images\/[^)\s]+)\)/;

const isSameName = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Pose un personnage du wiki sur la carte. Son portrait vient, dans l'ordre,
 * de la bibliothèque Navis ou de l'image de sa fiche, que le MJ cadre une
 * seule fois : le personnage rejoint alors la bibliothèque.
 */
export const useAddWikiCharacter = (props: {
  mapId: string;
  getDropPoint: () => [number, number];
}) => {
  const { data, retry } =
    useQuery<useAddWikiCharacter_LibraryQuery>(LibraryQuery);
  const [save] = useMutation<useAddWikiCharacter_SaveMutation>(SaveMutation);
  const [addToMap] =
    useMutation<useAddWikiCharacter_AddToMapMutation>(AddToMapMutation);
  const [cropperNode, showCropper] = useTokenImageUpload();
  const request = useWikiRequest();
  const [pendingId, setPendingId] = React.useState<string | null>(null);
  const addedCountRef = React.useRef(0);

  const getPortrait = (character: WikiCharacter) =>
    data?.libraryCharacters.find(
      (item) => item.tokenImage && isSameName(item.name, character.name)
    )?.tokenImage ?? null;

  const place = (character: WikiCharacter, tokenImageId: string | null) => {
    const [x, y] = props.getDropPoint();
    // en décalé, pour que plusieurs ajouts de suite ne s'empilent pas
    const offset = (addedCountRef.current++ % 6) * 45;
    return addToMap({
      variables: {
        input: {
          mapId: props.mapId,
          tokens: [
            {
              color: FACTION_META[character.faction].color,
              x: x + offset,
              y: y + offset,
              rotation: 0,
              label: character.name,
              isVisibleForPlayers: false,
              isMovableByPlayers: character.faction === "hero",
              isLocked: false,
              tokenType: "character",
              isAlive: character.isAlive,
              tokenImageId,
            },
          ],
        },
      },
    });
  };

  const add = async (character: WikiCharacter): Promise<void> => {
    const portrait = getPortrait(character);
    if (portrait) {
      await place(character, portrait.id);
      return;
    }
    setPendingId(character.id);
    try {
      const page = await request<{ markdown: string }>(
        `/documents/${encodeURIComponent(character.id)}`
      );
      const imagePath = IMAGE.exec(page.markdown)?.[1];
      const response = imagePath
        ? await fetch(buildApiUrl(imagePath)).catch(() => null)
        : null;
      if (!response?.ok) {
        await place(character, null);
        return;
      }
      const blob = await response.blob();
      showCropper(
        new File([blob], `${character.name}.png`, { type: blob.type }),
        [],
        async ({ tokenImageId }) => {
          await place(character, tokenImageId);
          await save({
            variables: {
              input: {
                name: character.name,
                faction: character.faction,
                color: FACTION_META[character.faction].color,
                tokenImageId,
              },
            },
          });
          retry();
        }
      );
    } finally {
      setPendingId(null);
    }
  };

  return { add, cropperNode, getPortrait, pendingId };
};
