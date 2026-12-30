import { createTypesFactory } from "gqtx";
import type { Socket as IOSocket, Server as IOServer } from "socket.io";
import type { ChatPubSubConfig, createChat } from "../chat";
import type { createUser, UserPubSubConfig } from "../user";
import type { PubSub } from "@graphql-yoga/subscription";
import type { TokenImageUploadRegister } from "../token-image-lib";
import type { MapImageUploadRegister, MapPubSubConfig } from "../map-lib";
import type { NotesPubSubConfig } from "../notes-lib";

import type { SocketSessionRecord } from "../socket-session-store";
import type { Database } from "sqlite";
import type { InMemoryLiveQueryStore } from "@n1ru4l/in-memory-live-query-store";
import type { SplashImageState } from "../splash-image-state";
import type { SharedTextState } from "../shared-text-state";
import type { Maps } from "../maps";
import type { Settings } from "../settings";
import type { SessionRecordings } from "../session-recordings";
import type { Sounds } from "../sounds";
import type { GetMediaToken } from "../auth";
import type { Integrations } from "./modules/integrations";

export type PubSubConfig = MapPubSubConfig &
  UserPubSubConfig &
  NotesPubSubConfig &
  ChatPubSubConfig;

export type GraphQLContextType = {
  chat: ReturnType<typeof createChat>;
  user: ReturnType<typeof createUser>;
  db: Database;
  session: SocketSessionRecord;
  liveQueryStore: InMemoryLiveQueryStore;
  splashImageState: SplashImageState;
  sharedTextState: SharedTextState;
  socket: IOSocket;
  socketServer: IOServer;
  pubSub: PubSub<PubSubConfig>;
  /** Adresse de la table, à mettre devant « /api » et « /files ». */
  publicUrl: string;
  getMediaToken: GetMediaToken;
  tokenImageUploadRegister: TokenImageUploadRegister;
  mapImageUploadRegister: MapImageUploadRegister;
  fileStoragePath: string;
  maps: Maps;
  settings: Settings;
  sessionRecordings: SessionRecordings;
  sounds: Sounds;
  integrations: Integrations;
};

/** À part de `index`, que tous les modules importeraient en boucle. */
export const t = createTypesFactory<GraphQLContextType>();
