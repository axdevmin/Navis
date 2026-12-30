export const formatBytes = (bytes: number): string => {
  const [value, unit] =
    bytes >= 1e9 ? [bytes / 1e9, "Go"] : [bytes / 1e6, "Mo"];
  if (unit === "Mo" && value < 1) return "moins de 1 Mo";
  return `${value.toLocaleString("fr-FR", {
    maximumFractionDigits: value < 10 ? 1 : 0,
  })} ${unit}`;
};

export const formatHours = (seconds: number): string => {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${
    rest ? ` ${String(rest).padStart(2, "0")}` : ""
  }`;
};

export const formatDay = (time: number): string =>
  new Date(time).toLocaleDateString("fr-FR", { dateStyle: "long" });
