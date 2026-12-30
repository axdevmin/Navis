import * as React from "react";
import { ApiError, requestApi } from "./api";
import { CompassGate, Footnote } from "./brand/compass-gate";
import { buildUrl } from "./public-url";
import { ConnectionLostScreen, SplashScreen } from "./splash-screen";
import {
  adoptLegacyStorage,
  rememberLastTable,
  setCurrentTable,
  TableInfo,
} from "./table";

const RETRY_MS = 2500;

/** Sait à quelle table on est avant de montrer quoi que ce soit d'elle. */
export const TableGate: React.FC<{ suffix: string }> = ({
  suffix,
  children,
}) => {
  const [status, setStatus] = React.useState<
    "loading" | "lost" | "missing" | "ready"
  >("loading");

  React.useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;
    let isCurrent = true;
    const load = () =>
      requestApi<TableInfo>("/table").then(
        (table) => {
          if (!isCurrent) return;
          setCurrentTable(table);
          adoptLegacyStorage(table);
          rememberLastTable(table);
          document.title = `${table.name}${suffix} · Navis`;
          setStatus("ready");
        },
        (err: ApiError) => {
          if (!isCurrent) return;
          if (!err.isTemporary) {
            setStatus("missing");
            return;
          }
          setStatus("lost");
          timeout = setTimeout(load, RETRY_MS);
        }
      );
    load();
    return () => {
      isCurrent = false;
      clearTimeout(timeout);
    };
  }, [suffix]);

  switch (status) {
    case "loading":
      return <SplashScreen />;
    case "lost":
      return <ConnectionLostScreen />;
    case "missing":
      return (
        <CompassGate title="Aucune table à cette adresse" needle="lost">
          <Footnote style={{ marginTop: 0, fontSize: 16 }}>
            Elle a peut-être changé d'adresse, ou été fermée. Demandez le lien à
            votre MJ, ou <a href={buildUrl("/")}>voyez toutes les tables</a>.
          </Footnote>
        </CompassGate>
      );
    case "ready":
      return <>{children}</>;
  }
};
