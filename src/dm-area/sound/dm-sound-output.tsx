import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useLiveQuery } from "../../hooks/use-live-query";
import { SoundOutput } from "../../sound/sound-output";
import { dmSoundOutput_Query } from "./__generated__/dmSoundOutput_Query.graphql";

const Query = graphql`
  query dmSoundOutput_Query @live {
    activeMap {
      id
      ...soundOutput_MapFragment
    }
  }
`;

/** Le son chez le MJ : la météo entendue est celle de la carte projetée. */
export const DmSoundOutput = (): React.ReactElement => {
  const { data } = useLiveQuery<dmSoundOutput_Query>(Query);
  return <SoundOutput screen="dm" map={data?.activeMap ?? null} />;
};
