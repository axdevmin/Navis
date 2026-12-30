import * as React from "react";
import styled from "@emotion/styled/macro";
import * as io from "io-ts";
import { pipe, identity } from "fp-ts/function";
import * as E from "fp-ts/Either";
import {
  Text,
  InputGroup,
  Stack,
  NumberInput,
  NumberInputField,
  NumberInputStepper,
  NumberIncrementStepper,
  NumberDecrementStepper,
  useToast,
} from "@chakra-ui/react";
import { loose } from "../chakra-loose";

const TextLoose = loose(Text);
const InputGroupLoose = loose(InputGroup);
const StackLoose = loose(Stack);
const NumberInputLoose = loose(NumberInput);
const NumberInputFieldLoose = loose(NumberInputField);
const NumberInputStepperLoose = loose(NumberInputStepper);
const NumberIncrementStepperLoose = loose(NumberIncrementStepper);
const NumberDecrementStepperLoose = loose(NumberDecrementStepper);
import graphql from "babel-plugin-relay/macro";
import { ReactRelayContext, useFragment, useMutation } from "relay-hooks";
import { SmallEmblem } from "../brand/emblem";
import * as Icon from "../feather-icons";
import { Range } from "../range";
import { Toolbar } from "../toolbar";
import type { MapTool } from "../map-tools/map-tool";
import { DragPanZoomMapTool } from "../map-tools/drag-pan-zoom-map-tool";
import {
  BrushMapTool,
  BrushToolContext,
  BrushToolContextProvider,
} from "../map-tools/brush-map-tool";
import {
  MarkAreaMapTool,
  MarkAreaToolContext,
} from "../map-tools/mark-area-map-tool";
import {
  ConfigureGridMapTool,
  ConfigureGridMapToolContext,
  ConfigureMapToolState,
} from "../map-tools/configure-grid-map-tool";
import type { MapControlInterface, MapInsets } from "../map-view";
import { BrushShape, FogMode } from "../canvas-draw-utilities";
import {
  AreaSelectContext,
  AreaSelectContextProvider,
  AreaSelectMapTool,
} from "../map-tools/area-select-map-tool";
import { useOnClickOutside } from "../hooks/use-on-click-outside";
import { useWindowDimensions } from "../hooks/use-window-dimensions";
import { useAsyncClipboardApi } from "../hooks/use-async-clipboard-api";
import { MapTokenEntity } from "../map-typings";
import { useConfirmationDialog } from "../hooks/use-confirmation-dialog";
import { RestDialog } from "./session/rest-dialog";
import { applyFogRectangle, midBetweenPoints } from "../canvas-draw-utilities";
import { useResetState } from "../hooks/use-reset-state";
import * as Button from "../button";
import { useDebounceCallback } from "../hooks/use-debounce-callback";
import {
  FlatContextProvider,
  ComponentWithPropsTuple,
} from "../flat-context-provider";
import {
  PersistedStateModel,
  usePersistedState,
} from "../hooks/use-persisted-state";
import {
  TokenMarkerContext,
  TokenMarkerContextProvider,
  TokenMarkerMapTool,
} from "../map-tools/token-marker-map-tool";
import { ColorPickerInput } from "../color-picker-input";
import { buttonGroup, useControls, useCreateStore, LevaInputs } from "leva";
import { levaPluginIconPicker } from "../leva-plugin/leva-plugin-icon-picker";
import { ThemedLevaPanel } from "../themed-leva-panel";
import {
  ContextMenuStoreProvider,
  ContextMenuStoreContext,
} from "../map-context-menu";
import { ContextMenuRenderer } from "../map-context-menu-renderer";
import {
  SharedTokenStateProvider,
  SharedTokenStateStoreContext,
} from "../shared-token-state";
import { BackupsModal } from "./backups-modal";
import { dmMap_DMMapFragment$key } from "./__generated__/dmMap_DMMapFragment.graphql";
import { dmMap_ShowGridSettingsPopupMapFragment$key } from "./__generated__/dmMap_ShowGridSettingsPopupMapFragment.graphql";
import { dmMap_ShowGridSettingsPopupGridFragment$key } from "./__generated__/dmMap_ShowGridSettingsPopupGridFragment.graphql";
import { dmMap_GridSettings_MapFragment$key } from "./__generated__/dmMap_GridSettings_MapFragment.graphql";
import { dmMap_VisionFragment$key } from "./__generated__/dmMap_VisionFragment.graphql";
import { dmMap_mapUpdateGridMutation } from "./__generated__/dmMap_mapUpdateGridMutation.graphql";
import { dmMap_GridConfigurator_MapFragment$key } from "./__generated__/dmMap_GridConfigurator_MapFragment.graphql";
import { dmMap_MapPingMutation } from "./__generated__/dmMap_MapPingMutation.graphql";
import { dmMap_CombatEndMutation } from "./__generated__/dmMap_CombatEndMutation.graphql";
import {
  WeatherControls,
  WEATHER_OPTIONS,
  TIME_OF_DAY_OPTIONS,
  MapUpdateWeatherMutation,
  getWeatherPatchForType,
} from "./weather-controls";
import { weatherControls_mapUpdateWeatherMutation } from "./__generated__/weatherControls_mapUpdateWeatherMutation.graphql";
import {
  CommandPalette,
  PaletteCommand,
  OPEN_COMMAND_PALETTE_EVENT,
} from "./command-palette";
import {
  Kbd,
  MOD_KEY,
  hasModKey,
  isSearchShortcut,
  controlBase,
  floatingSurface,
  translucentSurface,
} from "../ui";
import {
  DmDock,
  DockState,
  DockView,
  DOCK_WIDTH,
  getShownDockView,
  useNotebook,
} from "./dm-dock";
import { ChatToggleContext } from "../authenticated-app-shell";
import { MenuItem, MenuSeparator, MoreMenu } from "./more-menu";
import { TableSettingsModal } from "../table-settings/table-settings-modal";
import { buildUrl } from "../public-url";
import { SoundBar, SoundSection } from "./sound/sound-bar";
import { SoundBoundary } from "../sound/sound-boundary";
import { useSoundChange } from "./sound/use-sound-change";
import { useSoundCommands } from "./sound/use-sound-commands";
import { ToggleRow } from "../token-inspector";
import { PlayersScreen } from "./players-screen";
import type { SyncMode } from "./players-status";
import { Preparation } from "./preparation";
import { DicePicker, DICE_TYPES, useRollDice } from "../dice-picker";
import {
  CAPTURE_SESSION_EVENT,
  OPEN_SESSION_RECORDER_EVENT,
  SessionRecorderControls,
} from "./session-recorder/session-recorder-controls";
import {
  undoHistory,
  useUndoHistoryState,
  tokenSnapshots,
} from "../undo-history";
import { requestMapRender } from "../render-scheduler";
import { useErrorToast } from "../hooks/use-error-toast";
import { useOptimisticValue } from "../hooks/use-optimistic-value";
import { EffectMapTool, EffectToolContext } from "../map-tools/effect-map-tool";
import { MapEffectsContext } from "../map-effects";
import type { MapEffect } from "../../server/map-effects";
import {
  EffectsEditorContext,
  EffectSettings,
  useEffectsEditor,
} from "./effect-settings";
import { RoomMapTool, RoomToolContext } from "../map-tools/room-map-tool";
import {
  MapRoom,
  roomVertices,
  traceRoomPath,
  isPointInRoom,
} from "../map-rooms";
import { randomHash } from "../utilities/random-hash";
import { dmMap_MapUpdateRoomsMutation } from "./__generated__/dmMap_MapUpdateRoomsMutation.graphql";
import type { WeatherType } from "../weather-types";
import { ds } from "../design-system";
import { APP_VERSION } from "../version";
import { dmMap_WeatherButton_MapFragment$key } from "./__generated__/dmMap_WeatherButton_MapFragment.graphql";
import { CharacterShelf } from "./library/character-shelf";
import { ExpandableShelf } from "./library/expandable-shelf";
import {
  SharedWithPlayersCard,
  useSharedWithPlayers,
} from "../splash-share-image";
import { PanelBoundary } from "./panel-boundary";
import { ErrorBoundary } from "../error-boundary";
import { UpdateTokenContext } from "../update-token-context";
import { IsDungeonMasterContext } from "../is-dungeon-master-context";
import { LazyLoadedMapView } from "../lazy-loaded-map-view";
import { CombatBar } from "./combat/combat-bar";
import { useCombatLayout } from "../combat-strip";
import { CombatSetupModal } from "./combat/combat-setup-modal";
import { dmMap_CombatSetup_MapFragment$key } from "./__generated__/dmMap_CombatSetup_MapFragment.graphql";

type ToolMapRecord = {
  name: string;
  icon: React.ReactElement;
  tool: MapTool;
  MenuComponent: null | (() => React.ReactElement);
};

const BrushSettings = (): React.ReactElement => {
  const { state, setState } = React.useContext(BrushToolContext);
  const [size, setSize] = React.useState(() => state.brushSize.get());

  return (
    <>
      <FogRange>
        Taille
        <Range
          aria-label="Taille du pinceau"
          min={1}
          max={300}
          value={size}
          onChange={(ev) => {
            const value = parseInt(ev.target.value, 10);
            setSize(value);
            state.brushSize.set(value);
          }}
        />
        <span>{Math.round(size)}</span>
      </FogRange>
      <FogSwitch role="radiogroup" aria-label="Forme du pinceau">
        {(
          [
            [BrushShape.square, "Carré", Icon.Square],
            [BrushShape.circle, "Cercle", Icon.Circle],
          ] as const
        ).map(([brushShape, label, ShapeIcon]) => (
          <FogOption
            key={brushShape}
            type="button"
            role="radio"
            aria-checked={state.brushShape === brushShape}
            onClick={() => setState((state) => ({ ...state, brushShape }))}
          >
            <ShapeIcon boxSize="16px" />
            {label}
          </FogOption>
        ))}
      </FogSwitch>
    </>
  );
};

const AreaSelectSettings = (): React.ReactElement => {
  const { state, setState } = React.useContext(AreaSelectContext);
  return (
    <ToggleRow
      label="Aligner sur la grille"
      checked={state.snapToGrid}
      onChange={(snapToGrid) => setState((state) => ({ ...state, snapToGrid }))}
    />
  );
};

const FogRange = styled.label`
  display: flex;
  align-items: center;
  gap: 10px;
  height: 32px;
  padding: 0 4px;
  font-size: 13px;
  color: ${ds.colors.textSecondary};

  > input {
    flex: 1;
    min-width: 0;
  }

  > span {
    width: 26px;
    text-align: right;
    font-variant-numeric: tabular-nums;
    color: ${ds.colors.textPrimary};
  }
`;

/** Panneau « Brouillard » : que faire, avec quoi, et les deux raccourcis. */
const FogSettings = (props: {
  activeTool: MapTool;
  setActiveToolId: (
    id: typeof BrushMapTool.id | typeof AreaSelectMapTool.id
  ) => void;
  fillFog: (mode: FogMode) => void;
}): React.ReactElement => {
  const { state, setState } = React.useContext(BrushToolContext);
  const setFogMode = (fogMode: FogMode) =>
    setState((state) => ({ ...state, fogMode }));
  const isBrush = props.activeTool === BrushMapTool;
  return (
    <FogPanel>
      <FogSwitch role="radiogroup" aria-label="Effet sur le brouillard">
        <FogOption
          type="button"
          role="radio"
          aria-checked={state.fogMode === FogMode.clear}
          onClick={() => setFogMode(FogMode.clear)}
        >
          <Icon.Eye boxSize="16px" />
          Révéler
        </FogOption>
        <FogOption
          type="button"
          role="radio"
          aria-checked={state.fogMode === FogMode.shroud}
          onClick={() => setFogMode(FogMode.shroud)}
        >
          <Icon.EyeOff boxSize="16px" />
          Masquer
        </FogOption>
      </FogSwitch>
      <FogSwitch role="radiogroup" aria-label="Outil du brouillard">
        <FogOption
          type="button"
          role="radio"
          aria-checked={isBrush}
          onClick={() => props.setActiveToolId(BrushMapTool.id)}
        >
          <Icon.Pen boxSize="16px" />
          Pinceau
          <Kbd keys={["2"]} />
        </FogOption>
        <FogOption
          type="button"
          role="radio"
          aria-checked={!isBrush}
          onClick={() => props.setActiveToolId(AreaSelectMapTool.id)}
        >
          <Icon.Crop boxSize="16px" />
          Zone
          <Kbd keys={["3"]} />
        </FogOption>
      </FogSwitch>
      {isBrush ? <BrushSettings /> : <AreaSelectSettings />}
      <FogSwitch>
        <FogOption type="button" onClick={() => props.fillFog(FogMode.clear)}>
          Tout révéler
        </FogOption>
        <FogOption type="button" onClick={() => props.fillFog(FogMode.shroud)}>
          Tout masquer
        </FogOption>
      </FogSwitch>
    </FogPanel>
  );
};

const FogPanel = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 268px;
  padding: 10px;
`;

const FogSwitch = styled.div`
  display: flex;
  gap: 2px;
  padding: 2px;
  border-radius: ${ds.radii.md};
  background: rgba(255, 255, 255, 0.05);
`;

const FogOption = styled.button`
  ${controlBase}
  flex: 1;
  justify-content: center;
  border-radius: ${ds.radii.sm};

  &[aria-checked="true"] {
    background: ${ds.colors.selected};
    color: ${ds.colors.textPrimary};
  }
`;

const ShowGridSettingsPopupMapFragment = graphql`
  fragment dmMap_ShowGridSettingsPopupMapFragment on Map {
    id
    showGrid
    showGridToPlayers
  }
`;

const ShowGridSettingsPopupGridFragment = graphql`
  fragment dmMap_ShowGridSettingsPopupGridFragment on MapGrid {
    offsetX
    offsetY
    columnWidth
    columnHeight
    color
  }
`;

const MapUpdateGridMutation = graphql`
  mutation dmMap_mapUpdateGridMutation($input: MapUpdateGridInput!) {
    mapUpdateGrid(input: $input) {
      __typename
    }
  }
`;

const GridSettings = React.memo(
  (props: {
    map: dmMap_ShowGridSettingsPopupMapFragment$key;
    grid: dmMap_ShowGridSettingsPopupGridFragment$key;
    enterConfigureGridMode: () => void;
  }) => {
    const [mapUpdateGrid] = useMutation<dmMap_mapUpdateGridMutation>(
      MapUpdateGridMutation
    );
    const map = useFragment(ShowGridSettingsPopupMapFragment, props.map);
    const grid = useFragment(ShowGridSettingsPopupGridFragment, props.grid);

    const [gridColor, setGridColor] = useResetState(() => grid.color, []);
    const [showGrid, setShowGrid] = useResetState(map.showGrid, []);
    const [showGridToPlayers, setShowGridToPlayers] = useResetState(
      map.showGridToPlayers,
      []
    );

    const syncState = useDebounceCallback(() => {
      mapUpdateGrid({
        variables: {
          input: {
            mapId: map.id,
            grid: {
              ...grid,
              color: gridColor,
            },
            showGrid,
            showGridToPlayers,
          },
        },
      });
    }, 300);

    return (
      <GridSettingsContainer>
        <ToggleRow
          label="Me montrer la grille"
          checked={showGrid}
          onChange={(checked) => {
            setShowGrid(checked);
            syncState();
          }}
        />
        <ToggleRow
          label="La montrer aux joueurs"
          checked={showGridToPlayers}
          onChange={(checked) => {
            setShowGridToPlayers(checked);
            syncState();
          }}
        />
        <GridColor>
          <span>Couleur</span>
          <ColorPickerInput
            size="sm"
            width="190px"
            color={gridColor}
            onChange={(color) => {
              setGridColor(color);
              syncState();
            }}
          />
        </GridColor>
        <PlaceGridButton type="button" onClick={props.enterConfigureGridMode}>
          <Icon.Settings boxSize="14px" />
          Placer la grille sur la carte
        </PlaceGridButton>
      </GridSettingsContainer>
    );
  }
);

const GridSettingsContainer = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 300px;
  max-width: 100%;
  padding: 4px 10px 8px;
  font-size: 13px;
`;

const GridColor = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 32px;
  color: ${ds.colors.textSecondary};
`;

const PlaceGridButton = styled.button`
  ${controlBase}
  justify-content: center;
  height: 36px;
  margin-top: 6px;
  background: ${ds.colors.hover};
  color: ${ds.colors.textPrimary};
`;

const GridSettingsMapFragment = graphql`
  fragment dmMap_GridSettings_MapFragment on Map {
    ...dmMap_ShowGridSettingsPopupMapFragment
    grid {
      ...dmMap_ShowGridSettingsPopupGridFragment
    }
  }
`;

const TokenMarkerSettings = (): React.ReactElement => {
  const tokenMarkerContext = React.useContext(TokenMarkerContext);
  const configureGridContext = React.useContext(ConfigureGridMapToolContext);

  const updateRadiusRef = React.useRef<null | ((radius: number) => void)>(null);

  const store = useCreateStore();
  const [, set] = useControls(
    () => ({
      radius: {
        type: LevaInputs.NUMBER,
        label: "Taille",
        value: tokenMarkerContext.state.tokenRadius.get(),
        step: 1,
        onChange: (value) => {
          tokenMarkerContext.state.tokenRadius.set(value);
        },
      },
      radiusShortcuts: buttonGroup({
        label: null,
        opts: {
          "0.25x": () => updateRadiusRef.current?.(0.25),
          "0.5x": () => updateRadiusRef.current?.(0.5),
          "1x": () => updateRadiusRef.current?.(1),
          "2x": () => updateRadiusRef.current?.(2),
          "3x": () => updateRadiusRef.current?.(3),
        },
      }),
      color: {
        type: LevaInputs.COLOR,
        label: "Couleur",
        value: tokenMarkerContext.state.tokenColor ?? "rgb(255, 255, 255)",
        onChange: (color: string) => {
          tokenMarkerContext.setState((state) => ({
            ...state,
            tokenColor: color,
          }));
        },
      },
      label: {
        type: LevaInputs.STRING,
        label: "Étiquette",
        value: tokenMarkerContext.state.tokenText,
        optional: true,
        disabled: !tokenMarkerContext.state.includeTokenText,
        onChange: (tokenText, _, { initial, disabled, fromPanel }) => {
          if (initial || !fromPanel) {
            return;
          }

          tokenMarkerContext.setState((state) => ({
            ...state,
            includeTokenText: !disabled,
            tokenText: tokenText ?? state.tokenText,
          }));
        },
      },
      counter: {
        type: LevaInputs.NUMBER,
        label: "Compteur",
        step: 1,
        min: 0,
        value: tokenMarkerContext.state.tokenCounter,
        optional: true,
        disabled: !tokenMarkerContext.state.includeTokenCounter,
        onChange: (tokenCounter, _, { initial, disabled, fromPanel }) => {
          if (initial || !fromPanel) {
            return;
          }

          tokenMarkerContext.setState((state) => ({
            ...state,
            includeTokenCounter: !disabled,
            tokenCounter: tokenCounter ?? state.tokenCounter,
          }));
        },
      },
    }),
    { store },
    [tokenMarkerContext.state]
  );

  React.useEffect(() => {
    updateRadiusRef.current = (factor) => {
      tokenMarkerContext.state.tokenRadius.set(
        (configureGridContext.state.columnWidth / 2) * factor * 0.9
      );
      set({
        radius: tokenMarkerContext.state.tokenRadius.get(),
      });
    };
  });

  return (
    <div
      onKeyDown={(ev) => {
        ev.stopPropagation();
      }}
    >
      <ThemedLevaPanel
        fill={true}
        titleBar={false}
        store={store}
        oneLineLabels
        hideCopyButton
      />
    </div>
  );
};

/** Les personnages et les modèles que l'on pose sur la carte. */
const LibraryButton = (props: {
  mapId: string;
  getDropPoint: () => [number, number];
  isOpen: boolean;
  setIsOpen: React.Dispatch<React.SetStateAction<boolean>>;
}): React.ReactElement => {
  const { isOpen, setIsOpen } = props;
  const ref = React.useRef<HTMLLIElement>(null);
  const isBusyRef = React.useRef(false);
  useOnClickOutside(ref, () => {
    // un personnage en cours de création : on le garde
    if (!isBusyRef.current) setIsOpen(false);
  });

  return (
    <Toolbar.Item isOpen={isOpen} ref={ref}>
      <Toolbar.Button
        aria-expanded={isOpen}
        onClick={() => setIsOpen((value) => !value)}
      >
        <Icon.Plus boxSize="18px" />
        <Icon.Label>Ajouter</Icon.Label>
      </Toolbar.Button>
      {isOpen ? (
        <Toolbar.Popup>
          <LibraryWindow
            role="dialog"
            aria-label="Ajouter sur la carte"
            onKeyDown={(ev) => {
              if (ev.key === "Escape") setIsOpen(false);
            }}
          >
            <PanelBoundary close={() => setIsOpen(false)}>
              <ExpandableShelf title="Personnages">
                {(size) => (
                  <CharacterShelf
                    {...size}
                    mapId={props.mapId}
                    getDropPoint={props.getDropPoint}
                    isBusyRef={isBusyRef}
                  />
                )}
              </ExpandableShelf>
            </PanelBoundary>
          </LibraryWindow>
        </Toolbar.Popup>
      ) : null}
    </Toolbar.Item>
  );
};

const TOP_BAR_HEIGHT = 56;
const SOUND_BAR_HEIGHT = 48;
const RAIL_WIDTH = 84;
/** Le rail sans ses libellés, sur un écran étroit ou bas. */
const COMPACT_RAIL_WIDTH = 52;
const COMPACT_WIDTH = 720;
const COMPACT_HEIGHT = 700;
const LIBRARY_WIDTH = 348;
const LIBRARY_GAP = 26;
const COMBAT_STRIP_HEIGHT = 72;
const MIN_FREE_WIDTH = 80;

/** Ce que les barres couvrent en permanence. */
const useMapInsets = (): MapInsets => {
  const { width, height } = useWindowDimensions();
  const isCompact = width <= COMPACT_WIDTH || height <= COMPACT_HEIGHT;
  return React.useMemo(
    () => ({
      top: TOP_BAR_HEIGHT,
      right: 0,
      bottom: SOUND_BAR_HEIGHT,
      left: isCompact ? COMPACT_RAIL_WIDTH : RAIL_WIDTH,
    }),
    [isCompact]
  );
};

const LibraryWindow = styled.div`
  padding-top: 12px;
  width: ${LIBRARY_WIDTH}px;
  max-width: calc(100vw - var(--rail-width) - 24px);
  /* toute la hauteur entre la barre du haut et celle du son */
  height: min(
    640px,
    calc(100vh - ${TOP_BAR_HEIGHT}px - var(--sound-bar-height) - 26px)
  );
`;

/** Le chat, dans la barre du haut : il ouvre le panneau de droite. */
const ChatButton = (props: {
  isOpen: boolean;
  onClick: () => void;
}): React.ReactElement => {
  const { hasUnreadMessages } = React.useContext(ChatToggleContext);
  const isUnread = hasUnreadMessages && !props.isOpen;
  return (
    <ChatIconButton
      type="button"
      title={isUnread ? "Chat : nouveaux messages" : "Chat"}
      aria-label={isUnread ? "Chat, nouveaux messages" : "Chat"}
      aria-expanded={props.isOpen}
      data-unread={isUnread ? "" : undefined}
      onClick={props.onClick}
    >
      <Icon.MessageCircle boxSize="18px" />
    </ChatIconButton>
  );
};

const WeatherButtonMapFragment = graphql`
  fragment dmMap_WeatherButton_MapFragment on Map {
    weatherSettings {
      type
      timeOfDay
      timeIntensity
    }
    ...weatherControls_MapFragment
  }
`;

const WeatherButton = (props: {
  map: dmMap_WeatherButton_MapFragment$key;
}): React.ReactElement => {
  const map = useFragment(WeatherButtonMapFragment, props.map);
  const [isOpen, setIsOpen] = React.useState(false);
  const ref = React.useRef<HTMLLIElement>(null);
  useOnClickOutside(ref, () => setIsOpen(false));

  const weatherType = map.weatherSettings.type as WeatherType;
  const { timeOfDay, timeIntensity } = map.weatherSettings;
  const hasTimeEffect = timeOfDay !== "day" || timeIntensity > 0;
  // l'icône montre la météo si elle existe, sinon le moment de la journée
  const WeatherIcon =
    weatherType !== "none"
      ? WEATHER_ICONS[weatherType] ?? Icon.Cloud
      : timeOfDay === "night"
      ? Icon.Moon
      : timeOfDay === "morning"
      ? Icon.Sunrise
      : timeOfDay === "indoor"
      ? Icon.Lightbulb
      : hasTimeEffect
      ? Icon.Sun
      : Icon.Cloud;

  return (
    <Toolbar.Item
      isOpen={isOpen}
      hasIndicator={weatherType !== "none" || hasTimeEffect}
      ref={ref}
    >
      <Toolbar.Button onClick={() => setIsOpen((v) => !v)}>
        <WeatherIcon boxSize="18px" />
        <Icon.Label>Météo</Icon.Label>
      </Toolbar.Button>
      {isOpen ? <WeatherControls map={map} /> : null}
    </Toolbar.Item>
  );
};

const CombatSetupFragment = graphql`
  fragment dmMap_CombatSetup_MapFragment on Map {
    ...combatSetupModal_MapFragment
  }
`;

const CombatSetup = (props: {
  map: dmMap_CombatSetup_MapFragment$key;
  close: () => void;
}): React.ReactElement => {
  const map = useFragment(CombatSetupFragment, props.map);
  return <CombatSetupModal map={map} onClose={props.close} />;
};

const DiceButton = ({ mapId }: { mapId: string }): React.ReactElement => {
  const [isOpen, setIsOpen] = React.useState(false);
  const ref = React.useRef<HTMLLIElement>(null);
  useOnClickOutside(ref, () => setIsOpen(false));

  return (
    <Toolbar.Item isOpen={isOpen} ref={ref}>
      <Toolbar.Button onClick={() => setIsOpen((v) => !v)}>
        <Icon.Dice boxSize="18px" />
        <Icon.Label>Dés</Icon.Label>
      </Toolbar.Button>
      {isOpen ? (
        <Toolbar.Popup>
          <PopupTitle>Lancer un dé, visible par les joueurs</PopupTitle>
          <DicePicker mapId={mapId} onRoll={() => setIsOpen(false)} />
        </Toolbar.Popup>
      ) : null}
    </Toolbar.Item>
  );
};

const PopupTitle = styled.div`
  padding: 10px 12px 2px;
  font-size: 12px;
  font-weight: 500;
  color: ${ds.colors.textMuted};
  white-space: nowrap;
`;

const WEATHER_ICONS: Record<WeatherType, typeof Icon.Cloud> = {
  none: Icon.Cloud,
  sun: Icon.Sun,
  cloudy: Icon.Cloud,
  rain: Icon.CloudRain,
  storm: Icon.CloudLightning,
  snow: Icon.CloudSnow,
  wind: Icon.Wind,
  moon: Icon.Moon,
  fog: Icon.CloudFog,
  bloodRain: Icon.CloudBlood,
};

/** Menu « … » de la barre du haut : ce qui sert de temps en temps. */
const SessionMenu = (props: {
  /** null : la carte est cachée, il n'y a pas de grille à régler. */
  map: dmMap_GridSettings_MapFragment$key | null;
  enterConfigureGridMode: () => void;
  onRest: () => void;
  onCopy: null | (() => void);
  onLogout: () => void;
}): React.ReactElement => {
  const map = useFragment(GridSettingsMapFragment, props.map);
  const [isGridShown, setIsGridShown] = React.useState(false);
  // sur un téléphone, la barre n'a pas la place de son bouton
  const hasRecorderButton = useWindowDimensions().width > 480;
  const [isBackupsOpen, setIsBackupsOpen] = React.useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = React.useState(false);
  const [dialogNode, showDialog] = useConfirmationDialog();

  return (
    <>
      <MoreMenu label="Plus d'actions" onClose={() => setIsGridShown(false)}>
        {(close) => {
          const choose = (run: () => void) => () => {
            close();
            run();
          };
          if (isGridShown && map?.grid) {
            return (
              <GridSettings
                map={map}
                grid={map.grid}
                enterConfigureGridMode={choose(props.enterConfigureGridMode)}
              />
            );
          }
          return (
            <div role="menu" aria-label="Plus d'actions">
              {map ? (
                <MenuItem
                  icon={<Icon.Grid />}
                  hasMore={map.grid !== null}
                  onClick={
                    map.grid
                      ? () => setIsGridShown(true)
                      : choose(() =>
                          showDialog({
                            header: "Configurer la grille",
                            body: "Cette carte n'a pas encore de grille. Voulez-vous en ajouter une avec le configurateur ?",
                            onConfirm: props.enterConfigureGridMode,
                            confirmButtonText: "Ajouter",
                          })
                        )
                  }
                >
                  Régler la grille
                </MenuItem>
              ) : null}
              <MenuItem icon={<Icon.Moon />} onClick={choose(props.onRest)}>
                Repos du groupe
              </MenuItem>
              {hasRecorderButton ? null : (
                <MenuItem
                  icon={<Icon.Mic />}
                  onClick={choose(() =>
                    window.dispatchEvent(new Event(OPEN_SESSION_RECORDER_EVENT))
                  )}
                >
                  Enregistrer la séance
                </MenuItem>
              )}
              {map && props.onCopy ? (
                <MenuItem
                  icon={<Icon.Clipboard />}
                  onClick={choose(props.onCopy)}
                >
                  Copier l'image de la carte
                </MenuItem>
              ) : null}
              <MenuItem
                icon={<Icon.Save />}
                onClick={choose(() => setIsBackupsOpen(true))}
              >
                Sauvegardes
              </MenuItem>
              <MenuItem
                icon={<Icon.Settings />}
                onClick={choose(() => setIsSettingsOpen(true))}
              >
                Réglages de la table
              </MenuItem>
              <MenuSeparator />
              <MenuItem
                icon={<Icon.Compass />}
                onClick={choose(() => {
                  window.location.href = buildUrl("/");
                })}
              >
                Changer de table
              </MenuItem>
              <MenuItem
                icon={<Icon.LogOut />}
                isDanger
                onClick={choose(props.onLogout)}
              >
                Se déconnecter
              </MenuItem>
              <SessionMenuFooter>Navis v{APP_VERSION}</SessionMenuFooter>
            </div>
          );
        }}
      </MoreMenu>
      {isBackupsOpen ? (
        <BackupsModal close={() => setIsBackupsOpen(false)} />
      ) : null}
      {isSettingsOpen ? (
        <TableSettingsModal close={() => setIsSettingsOpen(false)} />
      ) : null}
      {dialogNode}
    </>
  );
};

const MapUpdateRoomsMutation = graphql`
  mutation dmMap_MapUpdateRoomsMutation($input: MapUpdateRoomsInput!) {
    mapUpdateRooms(input: $input) {
      updatedMap {
        id
        rooms {
          id
          name
          points
          hasWeather
          hasLight
          blocksVision
        }
      }
    }
  }
`;

/** Ce que le panneau « Pièces » peut faire ; fourni par DmMap. */
type RoomActionsContextValue = {
  rooms: ReadonlyArray<MapRoom>;
  draftLength: number;
  cancelDraft: () => void;
  finishDraft: () => void;
  /** `hide` absent : bascule selon l'état actuel de la pièce. */
  toggleRoom: (room: MapRoom, hide?: boolean) => void;
  isRoomRevealed: (room: MapRoom) => boolean;
  updateRoom: (roomId: string, patch: Partial<MapRoom>) => void;
  deleteRoom: (roomId: string) => void;
};

const RoomActionsContext = React.createContext<RoomActionsContextValue>(
  undefined as any
);

/** Deux listes de même clé disent la même chose, valeurs absentes comprises. */
const getRoomsKey = (rooms: ReadonlyArray<MapRoom>): string =>
  JSON.stringify(
    rooms.map((room) => [
      room.id,
      room.name,
      room.points,
      room.hasWeather,
      room.hasLight === true,
      room.blocksVision === true,
    ])
  );

const RoomSettings = (): React.ReactElement => {
  const actions = React.useContext(RoomActionsContext);

  return (
    <RoomPanel onKeyDown={(ev) => ev.stopPropagation()}>
      <RoomPanelTitle>Pièces</RoomPanelTitle>
      <RoomHint>
        {actions.draftLength === 0
          ? "Glissez d'un coin à l'autre pour tracer une pièce. Pour une autre forme, cliquez chaque coin. Un clic dans une pièce la révèle ou la remasque. Alt + glisser déplace la carte."
          : actions.draftLength < 3
          ? "Continuez à poser les coins de la pièce."
          : "Recliquez sur le premier coin pour fermer la pièce."}
      </RoomHint>
      {actions.draftLength > 0 ? (
        <RoomRowActions>
          <Button.Tertiary small onClick={actions.cancelDraft}>
            Annuler le tracé
          </Button.Tertiary>
          <Button.Primary
            small
            disabled={actions.draftLength < 3}
            onClick={actions.finishDraft}
          >
            Fermer la pièce
          </Button.Primary>
        </RoomRowActions>
      ) : null}
      {actions.rooms.length === 0 ? null : (
        <RoomList>
          {actions.rooms.map((room) => (
            <RoomRow key={room.id}>
              <RoomNameInput
                defaultValue={room.name}
                aria-label="Nom de la pièce"
                onBlur={(ev) => {
                  const name = ev.target.value.trim();
                  if (name !== "" && name !== room.name) {
                    actions.updateRoom(room.id, { name });
                  }
                }}
              />
              {(() => {
                const isRevealed = actions.isRoomRevealed(room);
                return (
                  <RoomIconButton
                    title={
                      isRevealed
                        ? "Pièce révélée. Cliquer pour la remasquer."
                        : "Pièce masquée. Cliquer pour la révéler."
                    }
                    aria-pressed={isRevealed}
                    onClick={() => actions.toggleRoom(room)}
                  >
                    {isRevealed ? (
                      <Icon.Eye boxSize="14px" />
                    ) : (
                      <Icon.EyeOff boxSize="14px" />
                    )}
                  </RoomIconButton>
                );
              })()}
              <RoomIconButton
                isOn={!room.hasWeather}
                title={
                  room.hasWeather
                    ? "La météo s'affiche dans cette pièce. Cliquer pour l'abriter (intérieur)."
                    : "Pièce abritée : pas de météo à l'intérieur. Cliquer pour la remettre."
                }
                onClick={() =>
                  actions.updateRoom(room.id, { hasWeather: !room.hasWeather })
                }
              >
                <Icon.Cloud boxSize="14px" />
              </RoomIconButton>
              <RoomIconButton
                isOn={room.hasLight === true}
                title={
                  room.hasLight
                    ? "Pièce éclairée : la lumière perce la nuit. Cliquer pour l'éteindre."
                    : "Éclairer cette pièce (lumière intérieure, visible la nuit)."
                }
                onClick={() =>
                  actions.updateRoom(room.id, { hasLight: !room.hasLight })
                }
              >
                <Icon.Lightbulb boxSize="14px" />
              </RoomIconButton>
              <RoomIconButton
                isOn={room.blocksVision === true}
                title={
                  room.blocksVision
                    ? "Porte fermée : la vision des tokens n'entre pas. Cliquer pour l'ouvrir."
                    : "Fermer la porte : la vision des tokens n'entrera plus dans cette pièce."
                }
                onClick={() =>
                  actions.updateRoom(room.id, {
                    blocksVision: !room.blocksVision,
                  })
                }
              >
                {room.blocksVision ? (
                  <Icon.Lock boxSize="14px" />
                ) : (
                  <Icon.Unlock boxSize="14px" />
                )}
              </RoomIconButton>
              <RoomIconButton
                title="Supprimer cette pièce (le brouillard n'est pas modifié)"
                onClick={() => actions.deleteRoom(room.id)}
              >
                <Icon.Trash boxSize="14px" />
              </RoomIconButton>
            </RoomRow>
          ))}
        </RoomList>
      )}
    </RoomPanel>
  );
};

const RoomPanel = styled.div`
  width: 300px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 13px;
`;

const RoomPanelTitle = styled.div`
  font-weight: 600;
`;

const RoomHint = styled.div`
  font-size: 12px;
  line-height: 1.5;
  color: ${ds.colors.textMuted};
`;

const RoomRowActions = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
`;

const RoomList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 260px;
  overflow-y: auto;
`;

const RoomRow = styled.div`
  display: flex;
  align-items: center;
  gap: 2px;
`;

const RoomNameInput = styled.input`
  flex: 1;
  min-width: 0;
  height: 28px;
  padding: 0 6px;
  border: 1px solid transparent;
  border-radius: ${ds.radii.sm};
  background: transparent;
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 13px;

  &:hover {
    background: ${ds.colors.hover};
  }

  &:focus {
    border-color: ${ds.colors.accentBorder};
    background: rgba(255, 255, 255, 0.04);
  }
`;

const RoomIconButton = styled.button<{ isOn?: boolean }>`
  ${controlBase}
  flex-shrink: 0;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  color: ${(p) => (p.isOn ? "#5ac8fa" : ds.colors.textSecondary)};
  background: ${(p) => (p.isOn ? "rgba(90, 200, 250, 0.14)" : "transparent")};
`;

const dmNavigationTools: Array<ToolMapRecord> = [
  {
    name: "Déplacer",
    icon: <Icon.Move boxSize="16px" />,
    tool: DragPanZoomMapTool,
    MenuComponent: null,
  },
  {
    name: "Pinceau",
    icon: <Icon.Pen boxSize="16px" />,
    tool: BrushMapTool,
    MenuComponent: null,
  },
  {
    name: "Zone",
    icon: <Icon.Crop boxSize="16px" />,
    tool: AreaSelectMapTool,
    MenuComponent: null,
  },
  {
    // tracer une pièce une fois, puis la révéler d'un clic
    name: "Pièces",
    icon: <Icon.Box boxSize="16px" />,
    tool: RoomMapTool,
    MenuComponent: RoomSettings,
  },
  {
    // un clic sur la carte fait apparaître un signal chez les joueurs
    name: "Pointer",
    icon: <Icon.Crosshair boxSize="16px" />,
    tool: MarkAreaMapTool,
    MenuComponent: null,
  },
  {
    // feu, eau, sceau magique… posés sur la carte et gardés avec elle
    name: "Effets",
    icon: <Icon.Flame boxSize="16px" />,
    tool: EffectMapTool,
    MenuComponent: EffectSettings,
  },
];

const [dragTool, , , roomTool, pointTool, effectTool] = dmNavigationTools;

// Outils pas encore prêts : conservés ici, mais plus affichés grisés dans
// l'interface (ils n'apportaient que du bruit). Les remettre dans
// dmNavigationTools quand ils seront finalisés.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const dmDisabledTools: Array<ToolMapRecord> = [
  {
    name: "Jeton",
    icon: <Icon.Target boxSize="16px" />,
    tool: TokenMarkerMapTool,
    MenuComponent: TokenMarkerSettings,
  },
];

const ActiveDmMapToolModel = io.union([
  io.literal(DragPanZoomMapTool.id),
  io.literal(MarkAreaMapTool.id),
  io.literal(BrushMapTool.id),
  io.literal(AreaSelectMapTool.id),
  io.literal(MarkAreaMapTool.id),
  io.literal(TokenMarkerMapTool.id),
  io.literal(RoomMapTool.id),
  io.literal(EffectMapTool.id),
]);

const activeDmMapToolIdModel: PersistedStateModel<
  io.TypeOf<typeof ActiveDmMapToolModel>
> = {
  encode: identity,
  decode: (value) =>
    pipe(
      ActiveDmMapToolModel.decode(value),
      E.fold((err) => {
        if (value !== null) {
          console.log(
            "Error occurred while trying to decode value.\n" +
              JSON.stringify(err, null, 2)
          );
        }
        return DragPanZoomMapTool.id;
      }, identity)
    ),
};

const CombatEndMutation = graphql`
  mutation dmMap_CombatEndMutation($input: CombatEndInput!) {
    combatEnd(input: $input) {
      updatedMap {
        id
        combat {
          isActive
        }
      }
    }
  }
`;

const MapPingMutation = graphql`
  mutation dmMap_MapPingMutation($input: MapPingInput!) {
    mapPing(input: $input)
  }
`;

/** Tokens dotés d'une vision : le brouillard s'efface autour d'eux. */
const VisionFragment = graphql`
  fragment dmMap_VisionFragment on Map {
    grid {
      columnWidth
    }
    tokens {
      id
      label
      x
      y
      visionRadius
      visionMemory
    }
    rooms {
      points
      blocksVision
    }
  }
`;

const DMMapFragment = graphql`
  fragment dmMap_DMMapFragment on Map {
    id
    title
    resetRevision
    hasUnsentFog
    ...dmMap_VisionFragment
    mediaType
    grid {
      offsetX
      offsetY
      columnWidth
      columnHeight
    }
    ...mapView_MapFragment
    ...mapContextMenuRenderer_MapFragment
    ...dmMap_GridSettings_MapFragment
    ...dmMap_GridConfigurator_MapFragment
    ...dmMap_WeatherButton_MapFragment
    ...dmMap_CombatSetup_MapFragment
    ...combatBar_MapFragment
    ...dmDock_MapFragment
    ...commandPalette_MapFragment
    description
    rooms {
      id
      name
      points
      hasWeather
      hasLight
      blocksVision
    }
    effects {
      id
      type
      x
      y
      radius
      intensity
      color
      isVisibleForPlayers
    }
    weatherSettings {
      type
      intensity
      windAngle
      timeOfDay
    }
    combat {
      isActive
    }
  }
`;

/**
 * "aborted" : un envoi plus récent a remplacé celui-ci (ce n'est pas un échec).
 */
export type SendLiveMapResult = "success" | "aborted" | "error";

const syncModeModel: PersistedStateModel<SyncMode> = {
  encode: identity,
  decode: (value) => (value === "direct" ? "direct" : "manual"),
};

const FOG_NOT_SAVED_TOAST = "fog-not-saved";

export const DmMap = (props: {
  map: dmMap_DMMapFragment$key;
  token: string;
  liveMapId: string | null;
  hideMap: () => void;
  showMapModal: () => void;
  loadMap: (mapId: string) => void;
  sendLiveMap: (image: HTMLCanvasElement) => Promise<SendLiveMapResult>;
  launched: { mapId: string } | null;
  onLaunched: (mapId: string) => void;
  saveFogProgress: (image: HTMLCanvasElement) => Promise<SendLiveMapResult>;
  updateToken: (
    id: string,
    changes: Omit<Partial<MapTokenEntity>, "id">
  ) => void;
  controlRef: React.MutableRefObject<MapControlInterface | null>;
  onLogout: () => void;
}): React.ReactElement => {
  const map = useFragment(DMMapFragment, props.map);
  const [mapPing] = useMutation<dmMap_MapPingMutation>(MapPingMutation);
  const controlRef = props.controlRef;

  const [activeToolId, setActiveToolId] = usePersistedState(
    "activeDmTool",
    activeDmMapToolIdModel
  );

  const userSelectedTool = React.useMemo(() => {
    return (
      dmNavigationTools.find((tool) => tool.tool.id === activeToolId) ??
      dmNavigationTools[0]
    ).tool;
  }, [activeToolId]);

  const [toolOverride, setToolOverride] = React.useState<null | MapTool>(null);
  const activeTool = toolOverride ?? userSelectedTool;

  const isCurrentMapLive = map.id !== null && map.id === props.liveMapId;
  const isOtherMapLive = props.liveMapId !== null;

  const showToast = useToast();
  const asyncClipBoardApi = useAsyncClipboardApi();

  const copyMapToClipboard = () => {
    if (!controlRef.current || !asyncClipBoardApi) {
      return;
    }
    const { mapCanvas, fogCanvas } = controlRef.current.getContext();
    const canvas = new OffscreenCanvas(mapCanvas.width, mapCanvas.height);
    const context = canvas.getContext("2d")!;
    context.drawImage(mapCanvas, 0, 0);
    context.drawImage(fogCanvas, 0, 0);

    const { clipboard, ClipboardItem } = asyncClipBoardApi;
    canvas.convertToBlob().then((blob) => {
      clipboard
        .write([
          new (ClipboardItem as any)({
            [blob.type]: blob,
          }),
        ])
        .then(() => {
          showToast({
            title: "Image de la carte copiée dans le presse-papiers.",
            status: "success",
            duration: 3000,
            isClosable: true,
            position: "top",
          });
        })
        .catch(console.error);
    });
  };

  const isConfiguringGrid = userSelectedTool === ConfigureGridMapTool;
  const isConfiguringGridRef = React.useRef(isConfiguringGrid);
  React.useEffect(() => {
    isConfiguringGridRef.current = isConfiguringGrid;
  });

  const [syncMode, setSyncMode] = usePersistedState(
    "dmSyncMode",
    syncModeModel
  );
  // le serveur le sait ; ici, on le note sans attendre sa réponse
  const [hasUnsentFog, setHasUnsentFog] = React.useState(map.hasUnsentFog);
  React.useEffect(() => {
    setHasUnsentFog(map.hasUnsentFog);
  }, [map.id, map.resetRevision, map.hasUnsentFog]);
  React.useEffect(() => {
    // l'historique ne vaut que pour la carte affichée
    undoHistory.clear();
    lastFogSnapshotRef.current = null;
  }, [map.id, map.resetRevision]);
  const { launched } = props;
  React.useEffect(() => {
    // lancée en direct : les joueurs ont exactement ce brouillard
    if (launched?.mapId === map.id) setHasUnsentFog(false);
  }, [map.id, launched]);

  const [isSending, setIsSending] = React.useState(false);
  const sendToPlayers = async () => {
    const wasProjected = isCurrentMapLive;
    let canvas: HTMLCanvasElement;
    if (map.mediaType === "video_url") {
      // Cartes YouTube : pas de brouillard, on envoie un canvas vide
      canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
    } else {
      const context = controlRef.current?.getContext();
      if (!context) {
        return;
      }
      canvas = context.fogCanvas;
    }
    setIsSending(true);
    const result = await props.sendLiveMap(canvas);
    setIsSending(false);
    if (result === "aborted") {
      return;
    }
    const isSuccess = result === "success";
    setHasUnsentFog(!isSuccess);
    showToast({
      title: isSuccess
        ? wasProjected
          ? "Brouillard envoyé aux joueurs"
          : "Carte projetée aux joueurs"
        : "L'envoi a échoué. Vérifiez la connexion puis réessayez.",
      status: isSuccess ? "success" : "error",
      duration: isSuccess ? 2000 : 5000,
      isClosable: true,
      position: "top",
    });
  };

  /**
   * Sauvegarde le brouillard tel qu'il est dessiné. En mode direct sur une
   * carte projetée, il part aussitôt chez les joueurs ; sinon il est seulement
   * sauvegardé côté MJ.
   */
  const persistFog = async (canvas: HTMLCanvasElement) => {
    if (syncMode === "direct" && isCurrentMapLive) {
      const result = await props.sendLiveMap(canvas);
      if (result === "success") {
        setHasUnsentFog(false);
      } else if (result === "error") {
        // ne rien perdre : on sauvegarde au moins côté MJ, et on le signale
        setHasUnsentFog(true);
        props.saveFogProgress(canvas);
        showToast({
          title:
            "La synchronisation a échoué. Cliquez sur « Envoyer » pour réessayer.",
          status: "error",
          duration: 5000,
          isClosable: true,
          position: "top",
        });
      }
      return;
    }
    setHasUnsentFog(true);
    const result = await props.saveFogProgress(canvas);
    if (result === "error" && !showToast.isActive(FOG_NOT_SAVED_TOAST)) {
      showToast({
        id: FOG_NOT_SAVED_TOAST,
        title:
          "Le brouillard n'est pas enregistré. Vérifiez la connexion avant de fermer la page.",
        status: "error",
        duration: 8000,
        isClosable: true,
        position: "top",
      });
    }
  };
  const persistFogRef = React.useRef(persistFog);
  React.useEffect(() => {
    persistFogRef.current = persistFog;
  });

  // --- Annuler / rétablir -------------------------------------------------
  // Le brouillard est mémorisé en PNG compressé (quelques dizaines de Ko)
  // plutôt qu'en pixels bruts, qui pèseraient des dizaines de Mo par étape.
  const lastFogSnapshotRef = React.useRef<Promise<Blob | null> | null>(null);
  // Incrémenté à chaque changement du brouillard : ce qui en dépend à l'écran
  // (l'état révélé / masqué des pièces) se redessine.
  const [, setFogVersion] = React.useState(0);
  const captureFog = (canvas: HTMLCanvasElement) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));

  /** Mémorise l'état du brouillard avant la toute première modification. */
  const ensureFogBaseline = () => {
    if (lastFogSnapshotRef.current !== null) {
      return;
    }
    const context = controlRef.current?.getContext();
    if (context) {
      lastFogSnapshotRef.current = captureFog(context.fogCanvas);
    }
  };
  const ensureFogBaselineRef = React.useRef(ensureFogBaseline);
  React.useEffect(() => {
    ensureFogBaselineRef.current = ensureFogBaseline;
  });
  React.useEffect(() => {
    // en phase de capture : avant que l'outil ne commence à dessiner
    const listener = (ev: PointerEvent) => {
      if (ev.target instanceof HTMLCanvasElement) {
        ensureFogBaselineRef.current();
      }
    };
    window.addEventListener("pointerdown", listener, true);
    return () => window.removeEventListener("pointerdown", listener, true);
  }, []);

  const restoreFog = async (snapshot: Promise<Blob | null>) => {
    const blob = await snapshot;
    const context = controlRef.current?.getContext();
    if (!blob || !context) {
      return;
    }
    const bitmap = await createImageBitmap(blob);
    const canvasContext = context.fogCanvas.getContext("2d")!;
    canvasContext.save();
    canvasContext.globalCompositeOperation = "copy";
    canvasContext.drawImage(bitmap, 0, 0);
    canvasContext.restore();
    bitmap.close();
    context.fogTexture.needsUpdate = true;
    lastFogSnapshotRef.current = snapshot;
    setFogVersion((version) => version + 1);
    requestMapRender();
    await persistFogRef.current(context.fogCanvas);
  };

  /**
   * Appelé à chaque modification du brouillard (pinceau, zone, pièce, tout
   * masquer / révéler) : l'enregistre dans l'historique puis la sauvegarde.
   */
  const onFogChanged = (canvas: HTMLCanvasElement, label = "Brouillard") => {
    const before = lastFogSnapshotRef.current;
    const after = captureFog(canvas);
    lastFogSnapshotRef.current = after;
    setFogVersion((version) => version + 1);
    if (before !== null) {
      undoHistory.push({
        label,
        undo: () => restoreFog(before),
        redo: () => restoreFog(after),
      });
    }
    persistFog(canvas);
  };

  // Vision : quand un token doté d'une vision avance (déplacé par le MJ ou par
  // un joueur), le brouillard s'efface définitivement autour de lui, tout le
  // long de son trajet. C'est une modification du brouillard comme une
  // autre : annulable, et envoyée selon le mode Direct / Manuel.
  const vision = useFragment(VisionFragment, map as dmMap_VisionFragment$key);
  const onFogChangedRef = React.useRef(onFogChanged);
  React.useEffect(() => {
    onFogChangedRef.current = onFogChanged;
  });
  // une remise à zéro ramène les tokens en arrière : ce n'est pas un trajet
  const visionMapKey = `${map.id}:${map.resetRevision}`;
  const visionStateRef = React.useRef<{
    mapId: string;
    positions: Map<string, { x: number; y: number; radius: number }>;
  } | null>(null);
  const visionKey = vision.tokens
    .filter((token) => token.visionRadius > 0 && token.visionMemory)
    .map((token) => `${token.id}:${token.x}:${token.y}:${token.visionRadius}`)
    .join("|");
  React.useEffect(() => {
    const previous = visionStateRef.current;
    const positions = new Map<
      string,
      { x: number; y: number; radius: number }
    >();
    for (const token of vision.tokens) {
      // les visions sans mémoire sont rendues à l'affichage, pas écrites
      if (token.visionRadius > 0 && token.visionMemory) {
        positions.set(token.id, {
          x: token.x,
          y: token.y,
          radius: token.visionRadius,
        });
      }
    }
    visionStateRef.current = { mapId: visionMapKey, positions };
    // à l'ouverture d'une carte, on ne révèle rien : seulement les
    // déplacements qui suivent
    if (previous === null || previous.mapId !== visionMapKey) return;

    const moves: Array<{
      from: { x: number; y: number };
      to: { x: number; y: number; radius: number };
      label: string;
    }> = [];
    for (const token of vision.tokens) {
      const current = positions.get(token.id);
      if (!current) continue;
      const before = previous.positions.get(token.id);
      if (
        before &&
        before.x === current.x &&
        before.y === current.y &&
        before.radius === current.radius
      ) {
        continue;
      }
      // vision qui vient d'être activée : on révèle sur place
      moves.push({ from: before ?? current, to: current, label: token.label });
    }
    if (moves.length === 0) return;

    const context = controlRef.current?.getContext();
    if (!context) return;
    ensureFogBaselineRef.current();
    const toCanvas = context.helper.coordinates.imageToCanvas;
    const cellSize = vision.grid?.columnWidth ?? 50;
    const canvasContext = context.fogCanvas.getContext("2d")!;
    canvasContext.save();
    // les pièces fermées sont exclues : la vision n'y entre pas
    const closedRooms = vision.rooms.filter((room) => room.blocksVision);
    if (closedRooms.length > 0) {
      canvasContext.beginPath();
      canvasContext.rect(
        0,
        0,
        context.fogCanvas.width,
        context.fogCanvas.height
      );
      for (const room of closedRooms) {
        traceRoomPath(
          canvasContext,
          roomVertices(room.points).flatMap((vertex) => toCanvas(vertex))
        );
      }
      canvasContext.clip("evenodd");
    }
    canvasContext.globalCompositeOperation = "destination-out";
    canvasContext.fillStyle = "black";
    for (const move of moves) {
      const radius =
        toCanvas([move.to.radius * cellSize, 0])[0] - toCanvas([0, 0])[0];
      const [fromX, fromY] = toCanvas([move.from.x, move.from.y]);
      const [toX, toY] = toCanvas([move.to.x, move.to.y]);
      // des cercles tous les demi-rayons : le trajet est révélé sans trou
      const distance = Math.hypot(toX - fromX, toY - fromY);
      const steps = Math.max(1, Math.ceil(distance / Math.max(1, radius / 2)));
      for (let step = 0; step <= steps; step++) {
        const t = step / steps;
        canvasContext.beginPath();
        canvasContext.arc(
          fromX + (toX - fromX) * t,
          fromY + (toY - fromY) * t,
          radius,
          0,
          Math.PI * 2
        );
        canvasContext.fill();
      }
    }
    canvasContext.restore();
    context.fogTexture.needsUpdate = true;
    requestMapRender();
    onFogChangedRef.current(
      context.fogCanvas,
      moves.length === 1 ? `Vision : ${moves[0].label}` : "Vision"
    );
    // les positions résumées par visionKey suffisent
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visionKey, map.id]);

  // Modifications de tokens : on note la valeur d'avant pour pouvoir y revenir.
  const rawUpdateTokenRef = React.useRef(props.updateToken);
  React.useEffect(() => {
    rawUpdateTokenRef.current = props.updateToken;
  });
  const updateTokenWithHistory = React.useCallback(
    (id: string, changes: Omit<Partial<MapTokenEntity>, "id">) => {
      const snapshot = tokenSnapshots.get(id);
      if (snapshot && !undoHistory.isApplying) {
        const keys = Object.keys(changes)
          .filter((key) => key in snapshot)
          .sort();
        const before: Record<string, unknown> = {};
        const after: Record<string, unknown> = {};
        let hasChange = false;
        for (const key of keys) {
          before[key] = snapshot[key];
          after[key] = (changes as Record<string, unknown>)[key];
          if (before[key] !== after[key]) hasChange = true;
        }
        if (hasChange) {
          const isMove = keys.every((key) => key === "x" || key === "y");
          undoHistory.push({
            label: isMove
              ? "Déplacement du token"
              : keys.length === 1 && keys[0] === "radius"
              ? "Taille du token"
              : keys.length === 1 && keys[0] === "conditions"
              ? "États du token"
              : keys.some((key) =>
                  ["hp", "hpMax", "showHpToPlayers"].includes(key)
                )
              ? "Points de vie"
              : "Modification du token",
            mergeKey: `token:${id}:${keys.join(",")}`,
            undo: () => rawUpdateTokenRef.current(id, before),
            redo: () => rawUpdateTokenRef.current(id, after),
          });
        }
      }
      rawUpdateTokenRef.current(id, changes);
    },
    []
  );
  const undoState = useUndoHistoryState();

  const effectsEditor = useEffectsEditor({
    id: map.id,
    effects: map.effects as ReadonlyArray<MapEffect> | undefined,
    // sans grille, une case vaut ce que valent les tokens
    cellSize: map.grid?.columnWidth ?? 50,
    close: () => setActiveToolId(DragPanZoomMapTool.id),
  });

  // --- Pièces --------------------------------------------------------------
  const [mapUpdateRooms] = useMutation<dmMap_MapUpdateRoomsMutation>(
    MapUpdateRoomsMutation
  );
  const showError = useErrorToast();
  const [rooms, saveRoomsLater] = useOptimisticValue(
    map.rooms as ReadonlyArray<MapRoom>,
    getRoomsKey,
    map.id
  );
  const [roomDraft, setRoomDraft] = React.useState<
    ReadonlyArray<[number, number]>
  >([]);
  React.useEffect(() => {
    setRoomDraft([]);
  }, [map.id]);

  const saveRooms = (nextRooms: ReadonlyArray<MapRoom>) => {
    const request = mapUpdateRooms({
      variables: {
        input: {
          mapId: map.id,
          rooms: nextRooms.map((room) => ({
            id: room.id,
            name: room.name,
            points: [...room.points],
            hasWeather: room.hasWeather,
            hasLight: room.hasLight === true,
            blocksVision: room.blocksVision === true,
          })),
        },
      },
    });
    saveRoomsLater(nextRooms, request).catch(
      showError("Les pièces n'ont pas été enregistrées.")
    );
  };

  const createRoom = (points: ReadonlyArray<[number, number]>) => {
    if (points.length < 3) {
      return;
    }
    setRoomDraft([]);
    saveRooms([
      ...rooms,
      {
        id: randomHash(),
        name: `Pièce ${rooms.length + 1}`,
        points: points.flat().map((value) => Math.round(value * 10) / 10),
        hasWeather: true,
      },
    ]);
  };

  /**
   * La pièce est-elle révélée ? On le lit directement dans le brouillard, en
   * un point intérieur de la pièce : c'est donc juste même si elle a été
   * révélée au pinceau.
   */
  const isRoomRevealed = (room: MapRoom): boolean => {
    const context = controlRef.current?.getContext();
    if (!context) {
      return false;
    }
    const vertices = roomVertices(room.points);
    const center: [number, number] = [
      vertices.reduce((sum, vertex) => sum + vertex[0], 0) / vertices.length,
      vertices.reduce((sum, vertex) => sum + vertex[1], 0) / vertices.length,
    ];
    // pour une pièce en « L », le centre peut tomber dehors : on se rapproche
    // alors d'un coin jusqu'à être à l'intérieur
    const inside =
      [
        center,
        ...vertices.map((vertex) => midBetweenPoints(center, vertex)),
      ].find((point) => isPointInRoom(point, room.points)) ?? center;
    const [x, y] = context.helper.coordinates.imageToCanvas(inside);
    const pixel = context.fogCanvas
      .getContext("2d")!
      .getImageData(Math.round(x), Math.round(y), 1, 1).data;
    return pixel[3] < 128;
  };

  /**
   * Révèle ou remasque exactement le polygone de la pièce.
   * Sans `hide`, bascule selon son état actuel.
   */
  const toggleRoom = (room: MapRoom, hideOption?: boolean) => {
    const context = controlRef.current?.getContext();
    if (!context) {
      return;
    }
    const hide = hideOption ?? isRoomRevealed(room);
    ensureFogBaseline();
    const canvasContext = context.fogCanvas.getContext("2d")!;
    canvasContext.save();
    canvasContext.globalCompositeOperation = hide
      ? "source-over"
      : "destination-out";
    canvasContext.fillStyle = "black";
    // Le brouillard est stocké à une échelle réduite pour les grandes cartes :
    // les sommets (en pixels de l'image) doivent être ramenés à cette échelle,
    // sinon la zone révélée tombe ailleurs, voire hors du brouillard.
    const fogPoints = roomVertices(room.points).flatMap((vertex) =>
      context.helper.coordinates.imageToCanvas(vertex)
    );
    traceRoomPath(canvasContext, fogPoints);
    canvasContext.fill();
    canvasContext.restore();
    context.fogTexture.needsUpdate = true;
    requestMapRender();
    onFogChanged(
      context.fogCanvas,
      hide ? `${room.name} masquée` : `${room.name} révélée`
    );
  };

  // Clavier pendant un tracé : Entrée ferme la pièce, Échap abandonne,
  // Retour arrière retire le dernier coin.
  const isRoomToolActive = userSelectedTool === RoomMapTool;
  React.useEffect(() => {
    if (!isRoomToolActive || roomDraft.length === 0) {
      return;
    }
    const listener = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA")
      ) {
        return;
      }
      if (ev.key === "Enter") {
        ev.preventDefault();
        createRoom(roomDraft);
      } else if (ev.key === "Escape") {
        setRoomDraft([]);
      } else if (ev.key === "Backspace") {
        ev.preventDefault();
        setRoomDraft((draft) => draft.slice(0, -1));
      }
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRoomToolActive, roomDraft]);

  const roomActions: RoomActionsContextValue = {
    rooms,
    draftLength: roomDraft.length,
    cancelDraft: () => setRoomDraft([]),
    finishDraft: () => createRoom(roomDraft),
    toggleRoom,
    isRoomRevealed,
    updateRoom: (roomId, patch) =>
      saveRooms(
        rooms.map((room) => (room.id === roomId ? { ...room, ...patch } : room))
      ),
    deleteRoom: (roomId) =>
      saveRooms(rooms.filter((room) => room.id !== roomId)),
  };

  // Le raccourci clavier doit toujours appeler la version courante
  // (carte et mot de passe à jour), pas celle du premier rendu.
  const sendToPlayersRef = React.useRef(sendToPlayers);
  React.useEffect(() => {
    sendToPlayersRef.current = sendToPlayers;
  });

  React.useEffect(() => {
    const listener = (ev: KeyboardEvent) => {
      if (isConfiguringGridRef.current) {
        return;
      }
      if (isSearchShortcut(ev)) {
        ev.preventDefault();
        setIsPaletteOpen((isOpen) => !isOpen);
        return;
      }
      // la carte est derrière l'écran de préparation
      if (isPreparingRef.current) {
        return;
      }
      const isSaveShortcut =
        ev.key === "s" &&
        (window.navigator.platform.match("Mac") ? ev.metaKey : ev.ctrlKey);
      if (isSaveShortcut) {
        ev.preventDefault();
        sendToPlayersRef.current();
        return;
      }
      // Ne pas changer d'outil pendant la saisie dans un champ
      const target = ev.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (hasModKey(ev) && ev.key.toLowerCase() === "z") {
        ev.preventDefault();
        if (ev.shiftKey) {
          undoHistory.redo();
        } else {
          undoHistory.undo();
        }
        return;
      }
      if (hasModKey(ev) && ev.key.toLowerCase() === "y") {
        ev.preventDefault();
        undoHistory.redo();
        return;
      }
      if (ev.metaKey || ev.ctrlKey || ev.altKey) {
        return;
      }
      const toolIndex = ["1", "2", "3", "4", "5", "6"].indexOf(ev.key);
      if (toolIndex !== -1) {
        setActiveToolId(dmNavigationTools[toolIndex].tool.id);
      }
    };
    window.document.addEventListener("keydown", listener);

    return () => window.document.removeEventListener("keydown", listener);
  }, []);

  const [isPaletteOpen, setIsPaletteOpen] = React.useState(false);
  React.useEffect(() => {
    const open = () => setIsPaletteOpen(true);
    window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, open);
    return () => window.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, open);
  }, []);

  const shared = useSharedWithPlayers();
  const [combatLayout, setCombatLayout] = useCombatLayout("dm");
  const [isCombatSetupOpen, setIsCombatSetupOpen] = React.useState(false);
  const [isResting, setIsResting] = React.useState(false);
  /** Là où se trouve le groupe : la carte projetée, sinon celle ouverte. */
  const groupMapId = props.liveMapId ?? map.id;
  const [isPreparing, setIsPreparing] = React.useState(false);
  // ouvrir ou lancer une carte ramène à la carte
  React.useEffect(() => setIsPreparing(false), [map.id, launched]);
  const isPreparingRef = React.useRef(isPreparing);
  React.useEffect(() => {
    isPreparingRef.current = isPreparing;
  });
  const [dock, setDock] = React.useState<DockState>({
    view: null,
    isTokenShown: false,
  });
  const openDock = (view: DockView) => {
    // l'écran de préparation cache le panneau
    setIsPreparing(false);
    setDock({ view, isTokenShown: false });
  };
  const shownDockView = isPreparing
    ? null
    : getShownDockView(dock, map.combat.isActive);
  const toggleDock = (view: DockView) =>
    shownDockView === view
      ? setDock({ view: null, isTokenShown: false })
      : openDock(view);
  const notebook = useNotebook();
  const openNotebook = (shelf: typeof notebook.shelf) => {
    notebook.setShelf(shelf);
    openDock("notebook");
  };
  const [soundSection, setSoundSection] = React.useState<SoundSection | null>(
    null
  );
  // un outil pris au clavier montre son menu : le son lui laisse la place
  React.useEffect(() => setSoundSection(null), [userSelectedTool]);
  const openLibrary = () => {
    setIsPreparing(false);
    // le volet du son prend sa place
    setSoundSection(null);
    setIsLibraryOpen(true);
  };
  const [isLibraryOpen, setIsLibraryOpen] = React.useState(false);
  const [expandedParticipantId, setExpandedParticipantId] = React.useState<
    string | null
  >(null);
  const [isAddingParticipant, setIsAddingParticipant] = React.useState(false);
  const openTurnOrder = (options: { isAdding: boolean }) => {
    setIsAddingParticipant(options.isAdding);
    openDock("combat");
  };
  /** Là où l'aperçu des joueurs s'épingle, sur la carte. */
  const [pinHost, setPinHost] = React.useState<HTMLElement | null>(null);
  const rollDice = useRollDice(map.id);
  const changeSound = useSoundChange();
  const soundCommands = useSoundCommands(changeSound);
  const [endCombat] = useMutation<dmMap_CombatEndMutation>(CombatEndMutation);
  const [updateWeather] = useMutation<weatherControls_mapUpdateWeatherMutation>(
    MapUpdateWeatherMutation
  );

  const changeSyncMode = (mode: SyncMode) => {
    setSyncMode(mode);
    // en passant en direct, ce qui attendait part tout de suite
    if (mode === "direct" && isCurrentMapLive && hasUnsentFog) {
      sendToPlayers();
    }
  };

  const fillFog = (mode: FogMode) => {
    const context = controlRef.current?.getContext();
    if (!context) {
      return;
    }
    ensureFogBaseline();
    applyFogRectangle(
      mode,
      [0, 0],
      [context.fogCanvas.width, context.fogCanvas.height],
      context.fogCanvas.getContext("2d")!
    );
    context.fogTexture.needsUpdate = true;
    onFogChanged(
      context.fogCanvas,
      mode === FogMode.shroud ? "Tout masquer" : "Tout révéler"
    );
  };

  const [confirmDialogNode, showDialog] = useConfirmationDialog();

  const askFillFog = (mode: FogMode) =>
    mode === FogMode.shroud
      ? showDialog({
          header: "Tout masquer",
          body: "Voulez-vous vraiment masquer toute la carte ?",
          onConfirm: () => fillFog(FogMode.shroud),
        })
      : showDialog({
          header: "Tout révéler",
          body: "Voulez-vous vraiment révéler toute la carte ?",
          onConfirm: () => fillFog(FogMode.clear),
        });

  // Tout ce que le MJ peut faire sans quitter le clavier (palette ⌘K).
  const paletteCommands: Array<PaletteCommand> = [
    {
      id: "send",
      title: isCurrentMapLive
        ? "Envoyer le brouillard aux joueurs"
        : "Projeter cette carte aux joueurs",
      group: "Session",
      icon: <Icon.Send boxSize="16px" />,
      keywords: "diffuser partager live direct",
      shortcut: ["mod", "S"],
      run: sendToPlayers,
    },
    {
      id: "sync-mode",
      title:
        syncMode === "direct"
          ? "Passer en mode manuel"
          : "Passer en mode direct",
      group: "Session",
      icon:
        syncMode === "direct" ? (
          <Icon.Send boxSize="16px" />
        ) : (
          <Icon.Radio boxSize="16px" />
        ),
      keywords: "synchronisation automatique live envoi brouillard",
      run: () => changeSyncMode(syncMode === "direct" ? "manual" : "direct"),
    },
    ...(isOtherMapLive
      ? [
          {
            id: "stop",
            title: "Arrêter la projection",
            group: "Session",
            icon: <Icon.Pause boxSize="16px" />,
            keywords: "cacher masquer hors ligne",
            run: props.hideMap,
          },
        ]
      : []),
    {
      id: "recorder",
      title: "Enregistrer la séance",
      group: "Session",
      icon: <Icon.Mic boxSize="16px" />,
      keywords: "micro audio son transcription resume publier",
      run: () => {
        window.dispatchEvent(new Event(OPEN_SESSION_RECORDER_EVENT));
      },
    },
    {
      id: "capture",
      title: "Capturer la vue des joueurs",
      group: "Session",
      icon: <Icon.Camera boxSize="16px" />,
      keywords: "photo image resume seance",
      run: () => {
        window.dispatchEvent(new Event(CAPTURE_SESSION_EVENT));
      },
    },
    ...dmNavigationTools.map((record, index) => ({
      id: `tool:${record.tool.id}`,
      title: `Outil ${record.name}`,
      group: "Outils",
      icon: React.cloneElement(record.icon, { boxSize: "16px" }),
      shortcut: [String(index + 1)],
      run: () => setActiveToolId(record.tool.id),
    })),
    ...(undoState.undoLabel !== null
      ? [
          {
            id: "undo",
            title: `Annuler : ${undoState.undoLabel}`,
            group: "Session",
            icon: <Icon.RotateCCW boxSize="16px" />,
            keywords: "retour arriere defaire",
            shortcut: ["mod", "Z"],
            run: () => {
              undoHistory.undo();
            },
          },
        ]
      : []),
    ...(undoState.redoLabel !== null
      ? [
          {
            id: "redo",
            title: `Rétablir : ${undoState.redoLabel}`,
            group: "Session",
            icon: <Icon.RotateCW boxSize="16px" />,
            keywords: "refaire",
            shortcut: ["mod", "⇧", "Z"],
            run: () => {
              undoHistory.redo();
            },
          },
        ]
      : []),
    {
      id: "fog:shroud",
      title: "Masquer toute la carte",
      group: "Brouillard",
      icon: <Icon.MapShroud boxSize="16px" />,
      keywords: "brouillard tout",
      run: () => askFillFog(FogMode.shroud),
    },
    {
      id: "fog:clear",
      title: "Révéler toute la carte",
      group: "Brouillard",
      icon: <Icon.MapReveal boxSize="16px" />,
      keywords: "brouillard tout",
      run: () => askFillFog(FogMode.clear),
    },
    ...WEATHER_OPTIONS.filter(
      (option) => option.type !== map.weatherSettings.type
    ).map((option) => ({
      id: `weather:${option.type}`,
      title:
        option.type === "none" ? "Couper la météo" : `Météo : ${option.label}`,
      group: "Météo",
      icon: <option.icon boxSize="16px" />,
      keywords: "meteo temps climat",
      run: () => {
        const weather = map.weatherSettings;
        const patch = getWeatherPatchForType(weather, option.type);
        updateWeather({
          variables: {
            input: {
              mapId: map.id,
              weatherSettings: {
                type: option.type,
                intensity: weather.intensity,
                windAngle: patch.windAngle ?? weather.windAngle,
              },
            },
          },
        });
      },
    })),
    ...TIME_OF_DAY_OPTIONS.filter(
      (option) => option.value !== map.weatherSettings.timeOfDay
    ).map((option) => ({
      id: `time:${option.value}`,
      title: `Moment : ${option.label}`,
      group: "Météo",
      icon: <option.icon boxSize="16px" />,
      keywords:
        "meteo heure matin jour journee nuit soleil interieur donjon grotte",
      run: () => {
        const weather = map.weatherSettings;
        updateWeather({
          variables: {
            input: {
              mapId: map.id,
              weatherSettings: {
                type: weather.type as WeatherType,
                intensity: weather.intensity,
                windAngle: weather.windAngle,
                timeOfDay: option.value,
                timeIntensity: option.defaultIntensity,
              },
            },
          },
        });
      },
    })),
    ...DICE_TYPES.map((diceType) => ({
      id: `dice:${diceType}`,
      title: `Lancer un ${diceType}`,
      group: "Dés",
      icon: <Icon.Dice boxSize="16px" />,
      keywords: "de des jet roll",
      run: () => {
        rollDice(diceType);
      },
    })),
    ...(map.combat.isActive
      ? [
          {
            id: "combat",
            title: "Ordre du tour",
            group: "Ouvrir",
            icon: <Icon.Swords boxSize="16px" />,
            keywords: "combat initiative participants pv",
            run: () => openTurnOrder({ isAdding: false }),
          },
          {
            id: "combat:add",
            title: "Ajouter un participant au combat",
            group: "Ouvrir",
            icon: <Icon.Plus boxSize="16px" />,
            keywords: "renfort ennemi initiative",
            run: () => openTurnOrder({ isAdding: true }),
          },
          {
            id: "combat:end",
            title: "Terminer le combat",
            group: "Ouvrir",
            icon: <Icon.X boxSize="16px" />,
            keywords: "fin arreter explorer",
            run: () => askEndCombat("Terminer le combat"),
          },
        ]
      : [
          {
            id: "combat",
            title: "Préparer un combat",
            group: "Ouvrir",
            icon: <Icon.Swords boxSize="16px" />,
            keywords: "initiative bataille",
            run: () => setIsCombatSetupOpen(true),
          },
        ]),
    {
      id: "ambience",
      title: "Ambiances sonores",
      group: "Son",
      icon: <Icon.Music boxSize="16px" />,
      keywords: "son foule taverne stress bruit de fond",
      run: () => setSoundSection("ambience"),
    },
    {
      id: "music",
      title: "Musique",
      group: "Son",
      icon: <Icon.Music boxSize="16px" />,
      keywords: "son youtube playlist fichier ajouter",
      run: () => setSoundSection("music"),
    },
    {
      id: "silence",
      title: "Silence : tout arrêter",
      group: "Son",
      icon: <Icon.VolumeOff boxSize="16px" />,
      keywords: "couper musique ambiance stop muet",
      run: () => changeSound({ silence: true }),
    },
    {
      id: "rest",
      title: "Repos du groupe",
      group: "Session",
      icon: <Icon.Moon boxSize="16px" />,
      keywords: "soigner guerir points de vie heros etats dormir",
      run: () => setIsResting(true),
    },
    {
      id: "prepare",
      title: "Préparer la séance",
      group: "Ouvrir",
      icon: <Icon.List boxSize="16px" />,
      keywords: "scenes ordre cartes avant",
      run: () => setIsPreparing(true),
    },
    {
      id: "chat",
      title: "Chat",
      group: "Ouvrir",
      icon: <Icon.MessageCircle boxSize="16px" />,
      keywords: "message joueurs ecrire",
      run: () => openDock("chat"),
    },
    {
      id: "maps",
      title: "Changer de carte : ouvrir ou projeter",
      group: "Ouvrir",
      icon: <Icon.Map boxSize="16px" />,
      keywords:
        "mes cartes plan live direct lancer jouer projeter enregistrer audio",
      run: props.showMapModal,
    },
    {
      id: "characters",
      title: "Ajouter un personnage",
      group: "Ouvrir",
      icon: <Icon.Users boxSize="16px" />,
      keywords: "bibliotheque tokens pions modeles",
      run: openLibrary,
    },
    {
      id: "images",
      title: "Carnet : images",
      group: "Ouvrir",
      icon: <Icon.Image boxSize="16px" />,
      keywords: "bibliotheque medias montrer projeter portraits indices",
      run: () => openNotebook("images"),
    },
    {
      id: "notes",
      title: "Carnet : notes de cette carte",
      group: "Ouvrir",
      icon: <Icon.FileText boxSize="16px" />,
      keywords: "texte description memo",
      run: () => openNotebook("map"),
    },
    {
      id: "notes:session",
      title: "Carnet : notes de la séance",
      group: "Ouvrir",
      icon: <Icon.FileText boxSize="16px" />,
      keywords: "texte memo",
      run: () => openNotebook("session"),
    },
    {
      id: "wiki",
      title: "Carnet : wiki",
      group: "Ouvrir",
      icon: <Icon.Book boxSize="16px" />,
      keywords: "outline resume seance projeter texte pnj lieu",
      run: () => openNotebook("wiki"),
    },
    {
      id: "grid",
      title: "Régler la grille",
      group: "Ouvrir",
      icon: <Icon.Grid boxSize="16px" />,
      keywords: "quadrillage cases",
      run: () => setToolOverride(ConfigureGridMapTool),
    },
    ...(asyncClipBoardApi
      ? [
          {
            id: "copy",
            title: "Copier l'image de la carte",
            group: "Session",
            icon: <Icon.Clipboard boxSize="16px" />,
            keywords: "presse papiers capture",
            run: copyMapToClipboard,
          },
        ]
      : []),
    {
      id: "logout",
      title: "Se déconnecter",
      group: "Session",
      icon: <Icon.LogOut boxSize="16px" />,
      keywords: "quitter sortir",
      danger: true,
      run: props.onLogout,
    },
    // en dernier : une autre commande du même nom passe devant
    ...soundCommands,
  ];

  const isConfiguringGridOverride = toolOverride === ConfigureGridMapTool;
  const isExploring = !isPreparing && !map.combat.isActive;
  const askEndCombat = (header: string) =>
    showDialog({
      header,
      body: "L'ordre d'initiative et la manche en cours seront perdus.",
      confirmButtonText: "Terminer le combat",
      onConfirm: () => endCombat({ variables: { input: { mapId: map.id } } }),
    });
  const changeMode = (mode: SessionMode) => {
    if (mode === "prepare") {
      setIsPreparing(true);
      return;
    }
    setIsPreparing(false);
    if (mode === "combat" && !map.combat.isActive) {
      setIsCombatSetupOpen(true);
    } else if (mode === "explore" && !isPreparing && map.combat.isActive) {
      askEndCombat("Revenir à l'exploration");
    }
  };

  const mapInsets = useMapInsets();
  // YouTube remplit son cadre : il reste entre les barres
  const isVideoUrl = map.mediaType === "video_url";
  /** Ce qui couvre la carte en ce moment, panneaux ouverts compris. */
  const getCoveredArea = (isDockOpen = shownDockView !== null): MapInsets => {
    const left =
      mapInsets.left + (isLibraryOpen ? LIBRARY_WIDTH + LIBRARY_GAP : 0);
    const right = isDockOpen ? DOCK_WIDTH : 0;
    // sur un écran étroit, les panneaux prennent presque toute la place
    const room = window.innerWidth - MIN_FREE_WIDTH;
    return {
      ...mapInsets,
      top: mapInsets.top + (map.combat.isActive ? COMBAT_STRIP_HEIGHT : 0),
      left: Math.min(left, Math.max(0, room)),
      right: Math.min(right, Math.max(0, room - left)),
    };
  };

  /** Au centre de ce que le MJ voit de la carte, hors des panneaux ouverts. */
  const getDropPoint = (): [number, number] => {
    const context = controlRef.current?.getContext();
    if (!context) return [0, 0];
    const covered = getCoveredArea();
    const [x, y] = context.helper.coordinates.screenToImage([
      (covered.left + window.innerWidth - covered.right) / 2,
      (covered.top + window.innerHeight - covered.bottom) / 2,
    ]);
    return [Math.round(x), Math.round(y)];
  };

  const isFogToolActive =
    userSelectedTool === BrushMapTool || userSelectedTool === AreaSelectMapTool;

  const [configureGridMapToolState, setConfigureGridMapToolState] =
    useResetState<ConfigureMapToolState>(
      () => ({
        offsetX: map.grid?.offsetX ?? 0,
        offsetY: map.grid?.offsetY ?? 0,
        columnWidth: map.grid?.columnWidth ?? 50,
        columnHeight: map.grid?.columnHeight ?? 50,
        firstCorner: null,
        cellSpan: 1,
      }),
      [map.grid]
    );

  return (
    <FlatContextProvider
      value={[
        [ContextMenuStoreProvider, {}] as ComponentWithPropsTuple<
          React.ComponentProps<typeof ContextMenuStoreProvider>
        >,
        [SharedTokenStateProvider, {}] as ComponentWithPropsTuple<
          React.ComponentProps<typeof SharedTokenStateProvider>
        >,
        [
          MarkAreaToolContext.Provider,
          {
            value: {
              onMarkArea: ([x, y]) => {
                mapPing({
                  variables: {
                    input: {
                      mapId: map.id,
                      x,
                      y,
                    },
                  },
                });
              },
            },
          },
        ] as ComponentWithPropsTuple<
          React.ComponentProps<typeof MarkAreaToolContext.Provider>
        >,
        [
          BrushToolContextProvider,
          {
            onDrawEnd: (canvas) => {
              onFogChanged(canvas);
            },
          },
        ] as ComponentWithPropsTuple<
          React.ComponentProps<typeof BrushToolContextProvider>
        >,
        [
          ConfigureGridMapToolContext.Provider,
          {
            value: {
              state: configureGridMapToolState,
              setState: setConfigureGridMapToolState,
            },
          },
        ] as ComponentWithPropsTuple<
          React.ComponentProps<typeof ConfigureGridMapToolContext.Provider>
        >,
        [AreaSelectContextProvider, {}],
        [
          TokenMarkerContextProvider,
          { currentMapId: map.id },
        ] as ComponentWithPropsTuple<
          React.ComponentProps<typeof TokenMarkerContextProvider>
        >,
        [
          RoomToolContext.Provider,
          {
            value: {
              rooms,
              draft: roomDraft,
              setDraft: setRoomDraft,
              onCreateRoom: createRoom,
              onToggleRoom: toggleRoom,
            },
          },
        ] as ComponentWithPropsTuple<
          React.ComponentProps<typeof RoomToolContext.Provider>
        >,
        [
          EffectToolContext.Provider,
          { value: effectsEditor },
        ] as ComponentWithPropsTuple<
          React.ComponentProps<typeof EffectToolContext.Provider>
        >,
        [
          EffectsEditorContext.Provider,
          { value: effectsEditor },
        ] as ComponentWithPropsTuple<
          React.ComponentProps<typeof EffectsEditorContext.Provider>
        >,
        [
          MapEffectsContext.Provider,
          { value: effectsEditor.effects },
        ] as ComponentWithPropsTuple<
          React.ComponentProps<typeof MapEffectsContext.Provider>
        >,
        [
          RoomActionsContext.Provider,
          { value: roomActions },
        ] as ComponentWithPropsTuple<
          React.ComponentProps<typeof RoomActionsContext.Provider>
        >,
        [
          UpdateTokenContext.Provider,
          { value: updateTokenWithHistory },
        ] as ComponentWithPropsTuple<
          React.ComponentProps<typeof UpdateTokenContext["Provider"]>
        >,
        [
          IsDungeonMasterContext.Provider,
          { value: true },
        ] as ComponentWithPropsTuple<
          React.ComponentProps<typeof IsDungeonMasterContext["Provider"]>
        >,
      ]}
    >
      <Screen
        data-dock={shownDockView === null ? undefined : "open"}
        data-preparing={isPreparing ? "" : undefined}
        data-fullscreen={isConfiguringGridOverride ? "" : undefined}
      >
        <MapLayer data-is-framed={isVideoUrl ? "" : undefined}>
          <React.Suspense fallback={null}>
            <ErrorBoundary>
              <LazyLoadedMapView
                map={map}
                activeTool={activeTool}
                controlRef={controlRef}
                sharedContexts={[
                  MarkAreaToolContext,
                  BrushToolContext,
                  ConfigureGridMapToolContext,
                  AreaSelectContext,
                  TokenMarkerContext,
                  RoomToolContext,
                  EffectToolContext,
                  MapEffectsContext,
                  ReactRelayContext,
                  UpdateTokenContext,
                  IsDungeonMasterContext,
                  ContextMenuStoreContext,
                  SharedTokenStateStoreContext,
                ]}
                fogOpacity={0.5}
                insets={isVideoUrl ? undefined : mapInsets}
              />
            </ErrorBoundary>
          </React.Suspense>
        </MapLayer>
        <Stage>
          {isConfiguringGridOverride ? (
            <GridConfigurator
              map={map}
              onAbort={() => {
                setToolOverride(null);
              }}
              onConfirm={() => {
                setToolOverride(null);
              }}
            />
          ) : isPreparing ? null : (
            <>
              <StripContainer data-layout={combatLayout}>
                <CombatBar
                  map={map}
                  layout={combatLayout}
                  onChangeLayout={setCombatLayout}
                  onSelectParticipant={(participantId) => {
                    setExpandedParticipantId(participantId);
                    openTurnOrder({ isAdding: false });
                  }}
                  openOrder={openTurnOrder}
                  end={() => askEndCombat("Terminer le combat")}
                />
              </StripContainer>
              {undoState.undoLabel !== null || undoState.redoLabel !== null ? (
                <UndoBar>
                  {undoState.undoLabel !== null ? (
                    <BarButton
                      type="button"
                      onClick={() => undoHistory.undo()}
                      title="Annuler"
                    >
                      <Icon.RotateCCW boxSize="16px" />
                      Annuler : {undoState.undoLabel}
                    </BarButton>
                  ) : null}
                  {undoState.redoLabel !== null ? (
                    <BarButton
                      type="button"
                      onClick={() => undoHistory.redo()}
                      title={`Rétablir : ${undoState.redoLabel}`}
                      aria-label={`Rétablir : ${undoState.redoLabel}`}
                    >
                      <Icon.RotateCW boxSize="16px" />
                      {undoState.undoLabel === null ? "Rétablir" : null}
                    </BarButton>
                  ) : null}
                </UndoBar>
              ) : null}
              <div ref={setPinHost} />
              <DmDock
                map={map}
                state={dock}
                setState={setDock}
                getDropPoint={getDropPoint}
                notebook={notebook}
                expandedParticipantId={expandedParticipantId}
                setExpandedParticipantId={setExpandedParticipantId}
                isAddingParticipant={isAddingParticipant}
                setIsAddingParticipant={setIsAddingParticipant}
                isEscapeTaken={roomDraft.length > 0}
              />
            </>
          )}
          {shared && isConfiguringGridOverride ? (
            <SharedWithPlayersCard shared={shared} />
          ) : null}
        </Stage>

        {isConfiguringGridOverride ? null : (
          <>
            <SoundArea>
              <SoundBoundary>
                <SoundBar
                  mapId={map.id}
                  section={soundSection}
                  setSection={setSoundSection}
                />
              </SoundBoundary>
            </SoundArea>
            <TopBar>
              <TopBarSide>
                <MapTitleButton
                  onClick={props.showMapModal}
                  title="Choisir la carte à ouvrir ou à projeter sur la table"
                  aria-label={`Changer de carte, carte ouverte : ${map.title}`}
                >
                  <BrandMark>
                    <SmallEmblem size={18} />
                  </BrandMark>
                  <MapTitleText>{map.title}</MapTitleText>
                  <ChangeMap>
                    <Icon.Map boxSize="15px" />
                    <span>
                      Changer <span>de carte</span>
                    </span>
                  </ChangeMap>
                </MapTitleButton>
              </TopBarSide>
              <Modes role="radiogroup" aria-label="Moment de la partie">
                {(
                  [
                    ["prepare", "Préparer", isPreparing],
                    ["explore", "Explorer", isExploring],
                    ["combat", "Combat", !isPreparing && !isExploring],
                  ] as const
                ).map(([mode, label, isCurrent]) => (
                  <ModeButton
                    key={mode}
                    type="button"
                    role="radio"
                    aria-checked={isCurrent}
                    onClick={() => changeMode(mode)}
                  >
                    {label}
                  </ModeButton>
                ))}
              </Modes>
              <TopBarSide isEnd>
                <PlayersScreen
                  token={props.token}
                  shown={
                    isCurrentMapLive
                      ? "this"
                      : isOtherMapLive
                      ? "other"
                      : "none"
                  }
                  hasUnsentFog={hasUnsentFog}
                  isSending={isSending}
                  shared={shared}
                  syncMode={syncMode}
                  changeSyncMode={changeSyncMode}
                  send={isPreparing ? null : sendToPlayers}
                  stop={props.hideMap}
                  pinHost={pinHost}
                />
                <ChatButton
                  isOpen={shownDockView === "chat"}
                  onClick={() => toggleDock("chat")}
                />
                <SessionRecorderControls />
                <SessionMenu
                  map={isPreparing ? null : map}
                  enterConfigureGridMode={() =>
                    setToolOverride(ConfigureGridMapTool)
                  }
                  onRest={() => setIsResting(true)}
                  onCopy={asyncClipBoardApi ? copyMapToClipboard : null}
                  onLogout={props.onLogout}
                />
              </TopBarSide>
            </TopBar>

            {isPreparing ? (
              <PreparationArea>
                <Preparation
                  loadedMapId={map.id}
                  liveMapId={props.liveMapId}
                  openScene={(mapId) => {
                    setIsPreparing(false);
                    props.loadMap(mapId);
                  }}
                  onLaunched={props.onLaunched}
                  showLibrary={props.showMapModal}
                  rest={() => setIsResting(true)}
                />
              </PreparationArea>
            ) : (
              <Rail
                data-is-covered={soundSection ? "" : undefined}
                onClickCapture={(ev) => {
                  if (!soundSection) return;
                  setSoundSection(null);
                  // l'outil est déjà pris : on retrouve son menu, sans le poser
                  const tool = (ev.target as Element).closest("li");
                  if (tool?.querySelector("[data-toolbar-popup]")) {
                    ev.stopPropagation();
                  }
                }}
              >
                <Toolbar as="ul">
                  <ToolButton
                    record={dragTool}
                    isActive={userSelectedTool === DragPanZoomMapTool}
                    shortcut="1"
                    setActiveTool={() => setActiveToolId(DragPanZoomMapTool.id)}
                  />
                  <Toolbar.Item isActive={isFogToolActive}>
                    <Toolbar.Button
                      title="Brouillard (2 : pinceau, 3 : zone)"
                      onClick={() =>
                        setActiveToolId(
                          isFogToolActive
                            ? DragPanZoomMapTool.id
                            : BrushMapTool.id
                        )
                      }
                    >
                      <Icon.CloudFog boxSize="18px" />
                      <Icon.Label>Brouillard</Icon.Label>
                    </Toolbar.Button>
                    {isFogToolActive ? (
                      <Toolbar.Popup isTool>
                        <FogSettings
                          activeTool={userSelectedTool}
                          setActiveToolId={setActiveToolId}
                          fillFog={askFillFog}
                        />
                      </Toolbar.Popup>
                    ) : null}
                  </Toolbar.Item>
                  <ToolButton
                    record={roomTool}
                    isActive={userSelectedTool === RoomMapTool}
                    shortcut="4"
                    setActiveTool={() =>
                      setActiveToolId(
                        userSelectedTool === RoomMapTool
                          ? DragPanZoomMapTool.id
                          : RoomMapTool.id
                      )
                    }
                  />
                  <ToolButton
                    record={pointTool}
                    isActive={userSelectedTool === MarkAreaMapTool}
                    shortcut="5"
                    setActiveTool={() => setActiveToolId(MarkAreaMapTool.id)}
                  />
                  <ToolButton
                    record={effectTool}
                    isActive={userSelectedTool === EffectMapTool}
                    shortcut="6"
                    setActiveTool={() =>
                      setActiveToolId(
                        userSelectedTool === EffectMapTool
                          ? DragPanZoomMapTool.id
                          : EffectMapTool.id
                      )
                    }
                  />
                  <WeatherButton map={map} />
                  <DiceButton mapId={map.id} />
                  <LibraryButton
                    isOpen={isLibraryOpen}
                    setIsOpen={setIsLibraryOpen}
                    mapId={map.id}
                    getDropPoint={getDropPoint}
                  />
                  <Toolbar.Spacer />
                  <Toolbar.Item
                    isOpen={shownDockView === "notebook"}
                    hasIndicator={map.description.trim() !== ""}
                  >
                    <Toolbar.Button
                      onClick={() => toggleDock("notebook")}
                      aria-expanded={shownDockView === "notebook"}
                      title="Carnet : notes de la carte et de la séance, wiki et images"
                    >
                      <Icon.Book boxSize="18px" />
                      <Icon.Label>Carnet</Icon.Label>
                    </Toolbar.Button>
                  </Toolbar.Item>
                  <Toolbar.Item isOpen={isPaletteOpen}>
                    <Toolbar.Button
                      onClick={() => setIsPaletteOpen(true)}
                      title={`Chercher partout dans Navis (${MOD_KEY} K)`}
                    >
                      <Icon.Search boxSize="18px" />
                      <Icon.Label>Chercher</Icon.Label>
                    </Toolbar.Button>
                  </Toolbar.Item>
                </Toolbar>
              </Rail>
            )}
          </>
        )}
      </Screen>

      {isPaletteOpen ? (
        <CommandPalette
          commands={paletteCommands}
          map={map}
          getDropPoint={getDropPoint}
          onLoadMap={(mapId) => {
            setIsPreparing(false);
            props.loadMap(mapId);
          }}
          onOpenWikiPage={(pageId) => {
            notebook.openPage(pageId);
            openDock("notebook");
          }}
          onShowMap={(point) => {
            setIsPreparing(false);
            // le token choisi ouvre son panneau à droite
            if (point) {
              controlRef.current?.controls.reveal(point, getCoveredArea(true));
            }
          }}
          close={() => setIsPaletteOpen(false)}
        />
      ) : null}
      {isCombatSetupOpen ? (
        <CombatSetup map={map} close={() => setIsCombatSetupOpen(false)} />
      ) : null}
      {isResting ? (
        <RestDialog mapId={groupMapId} close={() => setIsResting(false)} />
      ) : null}
      {confirmDialogNode}
      <ContextMenuRenderer map={map} />
    </FlatContextProvider>
  );
};

type SessionMode = "prepare" | "explore" | "combat";

const Screen = styled.div`
  --rail-width: ${RAIL_WIDTH}px;
  --dock-width: 0px;
  /* la barre de son, sous tout ce qui flotte en bas de la carte */
  --sound-bar-height: ${SOUND_BAR_HEIGHT}px;
  /* la bande du combat s'arrête au panneau de droite */
  --strip-end: 12px;
  position: absolute;
  inset: 0;
  background: ${ds.colors.bg};
  font-family: ${ds.font.sans};

  &[data-dock] {
    --dock-width: ${DOCK_WIDTH}px;
    --strip-end: ${DOCK_WIDTH + 12}px;
  }

  @media (max-width: ${COMPACT_WIDTH}px), (max-height: ${COMPACT_HEIGHT}px) {
    --rail-width: ${COMPACT_RAIL_WIDTH}px;
  }
`;

/** Toute la fenêtre : la carte se devine derrière les barres. */
const MapLayer = styled.div`
  position: absolute;
  inset: 0;
  overflow: hidden;
  /* le bouton des cartes animées, au-dessus de « Annuler » */
  --animation-toggle-inset: auto auto calc(var(--sound-bar-height) + 68px)
    calc(var(--rail-width) + 12px);

  &[data-is-framed] {
    top: ${TOP_BAR_HEIGHT}px;
    left: var(--rail-width);
    bottom: var(--sound-bar-height);
  }

  [data-preparing] > & {
    visibility: hidden;
  }
`;

/** Ce qui flotte sur la carte, entre les barres. */
const Stage = styled.div`
  position: absolute;
  top: ${TOP_BAR_HEIGHT}px;
  left: var(--rail-width);
  right: 0;
  bottom: 0;
  overflow: hidden;
  pointer-events: none;

  > * {
    pointer-events: auto;
  }

  [data-fullscreen] > & {
    top: 0;
    left: 0;
  }
`;

const Rail = styled.div`
  position: absolute;
  top: ${TOP_BAR_HEIGHT}px;
  left: 0;
  bottom: 0;
  z-index: ${ds.zIndex.aside + 3};
  width: var(--rail-width);
  border-right: 1px solid ${ds.colors.border};
  ${translucentSurface()}

  > ul {
    margin: 0;
  }

  /* le son s'ouvre à la même place : un seul des deux à la fois */
  > ul:has([data-toolbar-popup="menu"]) [data-toolbar-popup="tool"],
  &[data-is-covered] [data-toolbar-popup] {
    display: none;
  }
`;

/**
 * À droite du rail, jusqu'au bord : le son s'y ouvre depuis le bas. Le volet
 * de droite se pose au-dessus de la barre, sans la déplacer.
 */
const SoundArea = styled.div`
  position: absolute;
  top: ${TOP_BAR_HEIGHT}px;
  left: var(--rail-width);
  right: 0;
  bottom: 0;
  pointer-events: none;

  > * > * {
    pointer-events: auto;
  }

  [data-preparing] > & {
    left: 0;
  }
`;

const PreparationArea = styled.div`
  position: absolute;
  top: ${TOP_BAR_HEIGHT}px;
  left: 0;
  right: 0;
  bottom: var(--sound-bar-height);
`;

const StripContainer = styled.div`
  position: absolute;
  top: 12px;
  left: 12px;
  right: var(--strip-end);
  z-index: ${ds.zIndex.toolbar};
  display: flex;
  justify-content: center;

  /* la carte reste libre de part et d'autre */
  && {
    pointer-events: none;
  }

  /* en liste : à gauche, au-dessus de « Annuler » */
  &[data-layout="list"] {
    right: auto;
    bottom: calc(var(--sound-bar-height) + 116px);
    align-items: flex-start;
  }
`;

const UndoBar = styled.div`
  ${floatingSurface}
  position: absolute;
  left: 12px;
  bottom: calc(var(--sound-bar-height) + 12px);
  z-index: ${ds.zIndex.toolbar};
  display: flex;
  max-width: calc(100% - 24px);
  padding: 5px;
`;

const BarButton = styled.button`
  ${controlBase}
`;

const TopBar = styled.div`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  /* ses menus s'ouvrent par-dessus la carte et le panneau */
  z-index: ${ds.zIndex.overlay};
  display: flex;
  align-items: center;
  gap: 12px;
  height: ${TOP_BAR_HEIGHT}px;
  padding: 0 12px;
  border-bottom: 1px solid ${ds.colors.border};
  ${translucentSurface()}
  color: ${ds.colors.textPrimary};

  @media (max-width: 720px) {
    gap: 4px;
    padding: 0 6px;
  }
`;

const TopBarSide = styled.div<{ isEnd?: boolean }>`
  flex: 1 1 0;
  display: flex;
  align-items: center;
  justify-content: ${(p) => (p.isEnd ? "flex-end" : "flex-start")};
  gap: 4px;
  /* à l'étroit, c'est le nom de la carte qui se raccourcit */
  min-width: ${(p) => (p.isEnd ? "max-content" : "0")};

  @media (max-width: 380px) {
    gap: 0;
  }
`;

const Modes = styled.div`
  display: flex;
  flex-shrink: 0;
  gap: 2px;
  padding: 3px;
  border-radius: ${ds.radii.md};
  background: rgba(255, 255, 255, 0.05);
`;

const ModeButton = styled.button`
  ${controlBase}
  height: 34px;
  padding: 0 16px;
  border-radius: ${ds.radii.sm};
  font-size: 14px;

  &[aria-checked="true"] {
    background: ${ds.colors.selected};
    color: ${ds.colors.textPrimary};
    font-weight: 600;
  }

  @media (max-width: 720px) {
    padding: 0 7px;
    font-size: 12px;
  }

  @media (max-width: 480px) {
    padding: 0 4px;
  }
`;

const BrandMark = styled.span`
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 5px;
  background: ${ds.colors.accent};
  color: ${ds.colors.onAccent};
`;

const MapTitleButton = styled.button`
  ${controlBase}
  && {
    flex-shrink: 1;
  }
  min-width: 0;
  height: 36px;
  padding: 0 3px 0 7px;
  gap: 8px;
  border: 1px solid ${ds.colors.border};
  color: ${ds.colors.textPrimary};
  font-weight: 600;

  &:hover {
    border-color: ${ds.colors.borderStrong};
  }

  @media (max-width: 480px) {
    padding: 0 3px;
  }
`;

/** Ce que fait le bouton, en toutes lettres : le nom seul ne le disait pas. */
const ChangeMap = styled.span`
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 9px;
  border-radius: ${ds.radii.sm};
  background: ${ds.colors.selected};
  font-size: 12px;
  font-weight: 500;

  @media (max-width: 1080px) {
    > span > span {
      display: none;
    }
  }

  @media (max-width: 820px) {
    padding: 0 6px;

    > span {
      display: none;
    }
  }
`;

const MapTitleText = styled.span`
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 240px;

  @media (max-width: 720px) {
    max-width: 88px;
  }

  @media (max-width: 480px) {
    display: none;
  }
`;

const ChatIconButton = styled.button`
  ${controlBase}
  position: relative;
  flex-shrink: 0;
  justify-content: center;
  width: 32px;
  padding: 0;

  &[aria-expanded="true"] {
    background: ${ds.colors.selected};
    color: ${ds.colors.textPrimary};
  }

  &[data-unread]::after {
    content: "";
    position: absolute;
    top: 5px;
    right: 5px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: ${ds.colors.accent};
    box-shadow: 0 0 0 2px ${ds.colors.surface};
  }
`;

const SessionMenuFooter = styled.div`
  margin-top: 5px;
  padding: 8px 10px 4px;
  border-top: 1px solid ${ds.colors.border};
  font-size: 12px;
  color: ${ds.colors.textMuted};
  font-variant-numeric: tabular-nums;
`;

const ToolButton = (props: {
  record: ToolMapRecord;
  shortcut: string;
  setActiveTool: () => void;
  isActive: boolean;
}): React.ReactElement => (
  <Toolbar.Item isActive={props.isActive}>
    <Toolbar.Button
      onClick={props.setActiveTool}
      title={`${props.record.name} (${props.shortcut})`}
    >
      {React.cloneElement(props.record.icon, { boxSize: "18px" })}
      <Icon.Label>{props.record.name}</Icon.Label>
    </Toolbar.Button>
    {props.record.MenuComponent && props.isActive ? (
      <Toolbar.Popup isTool>
        <props.record.MenuComponent />
      </Toolbar.Popup>
    ) : null}
  </Toolbar.Item>
);

const GridConfigurator_MapFragment = graphql`
  fragment dmMap_GridConfigurator_MapFragment on Map {
    id
    showGrid
    showGridToPlayers
  }
`;

const GridConfigurator = (props: {
  map: dmMap_GridConfigurator_MapFragment$key;
  onAbort: () => void;
  onConfirm: () => void;
}): React.ReactElement => {
  const map = useFragment(GridConfigurator_MapFragment, props.map);
  const [mapUpdateGrid] = useMutation<dmMap_mapUpdateGridMutation>(
    MapUpdateGridMutation
  );

  const { state, setState } = React.useContext(ConfigureGridMapToolContext);
  const [showDetails, setShowDetails] = React.useState(false);

  const setNumber =
    (key: "offsetX" | "offsetY" | "columnWidth" | "columnHeight") =>
    (ev: React.ChangeEvent<HTMLInputElement>) => {
      const value = parseFloat(ev.target.value);
      setState((state) => ({
        ...state,
        [key]: Number.isNaN(value) ? 0 : value,
      }));
    };

  return (
    <GridPanel onKeyDown={(ev) => ev.stopPropagation()}>
      <GridPanelTitle>Régler la grille</GridPanelTitle>
      <GridSteps>
        <GridStep isCurrent={state.firstCorner === null}>
          <GridStepNumber>1</GridStepNumber>
          Cliquez sur un coin d'une case de la carte.
        </GridStep>
        <GridStep isCurrent={state.firstCorner !== null}>
          <GridStepNumber>2</GridStepNumber>
          Cliquez sur le coin opposé.
        </GridStep>
      </GridSteps>
      <GridField>
        <span>Cases entre les deux clics</span>
        <GridNumberInput
          type="number"
          min={1}
          step={1}
          value={state.cellSpan}
          onChange={(ev) => {
            const value = parseInt(ev.target.value, 10);
            setState((state) => ({
              ...state,
              cellSpan: Number.isNaN(value) ? 1 : Math.max(1, value),
            }));
          }}
        />
      </GridField>
      <GridHint>
        Plus il y a de cases entre les deux clics, plus le réglage est précis.
        Maintenez <Kbd keys={["Alt"]} /> et glissez pour décaler la grille.
      </GridHint>
      <GridDetailsToggle onClick={() => setShowDetails((value) => !value)}>
        {showDetails ? (
          <Icon.ChevronDown boxSize="14px" />
        ) : (
          <Icon.ChevronRight boxSize="14px" />
        )}
        Valeurs précises
      </GridDetailsToggle>
      {showDetails ? (
        <GridDetails>
          <GridField>
            <span>Décalage X</span>
            <GridNumberInput
              type="number"
              value={state.offsetX}
              onChange={setNumber("offsetX")}
            />
          </GridField>
          <GridField>
            <span>Décalage Y</span>
            <GridNumberInput
              type="number"
              value={state.offsetY}
              onChange={setNumber("offsetY")}
            />
          </GridField>
          <GridField>
            <span>Largeur d'une case</span>
            <GridNumberInput
              type="number"
              value={state.columnWidth}
              onChange={setNumber("columnWidth")}
            />
          </GridField>
          <GridField>
            <span>Hauteur d'une case</span>
            <GridNumberInput
              type="number"
              value={state.columnHeight}
              onChange={setNumber("columnHeight")}
            />
          </GridField>
        </GridDetails>
      ) : null}
      <GridActions>
        <Button.Tertiary small onClick={props.onAbort}>
          Annuler
        </Button.Tertiary>
        <Button.Primary
          small
          onClick={() => {
            mapUpdateGrid({
              variables: {
                input: {
                  mapId: map.id,
                  grid: {
                    color: "rgba(0, 0, 0, 0.08)",
                    columnWidth: state.columnWidth,
                    columnHeight: state.columnHeight,
                    offsetX: state.offsetX,
                    offsetY: state.offsetY,
                  },
                  // une grille qu'on vient de régler doit se voir
                  showGrid: true,
                  showGridToPlayers: map.showGridToPlayers,
                },
              },
            }).finally(() => {
              props.onConfirm();
            });
          }}
        >
          Enregistrer la grille
        </Button.Primary>
      </GridActions>
    </GridPanel>
  );
};

const GridPanel = styled.div`
  ${floatingSurface}
  position: absolute;
  top: 12px;
  left: 12px;
  width: 300px;
  max-width: calc(100vw - 24px);
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  z-index: 10;
`;

const GridPanelTitle = styled.div`
  font-size: 13px;
  font-weight: 600;
`;

const GridSteps = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
`;

const GridStep = styled.div<{ isCurrent: boolean }>`
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  padding: 6px 8px;
  border-radius: ${ds.radii.md};
  font-size: 13px;
  line-height: 1.3;
  background: ${(p) => (p.isCurrent ? ds.colors.accentMuted : "transparent")};
  color: ${(p) => (p.isCurrent ? ds.colors.textPrimary : ds.colors.textMuted)};
`;

const GridStepNumber = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: ${ds.colors.selected};
  font-size: 11px;
  font-weight: 600;
  flex-shrink: 0;
`;

const GridField = styled.label`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 13px;
  color: ${ds.colors.textSecondary};
`;

const GridNumberInput = styled.input`
  width: 88px;
  height: 28px;
  padding: 0 8px;
  border-radius: ${ds.radii.sm};
  border: 1px solid ${ds.colors.borderStrong};
  background: rgba(255, 255, 255, 0.04);
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  text-align: right;
`;

const GridHint = styled.div`
  font-size: 12px;
  line-height: 1.5;
  color: ${ds.colors.textMuted};
`;

const GridDetailsToggle = styled.button`
  ${controlBase}
  height: 28px;
  padding: 0 6px;
  gap: 4px;
  align-self: flex-start;
  font-size: 12px;
`;

const GridDetails = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
`;

const GridActions = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 4px;
`;
