const DAY_MS = 24 * 60 * 60 * 1000;

const startOfDay = (time: number) => new Date(time).setHours(0, 0, 0, 0);

/** « hier », « il y a 5 jours », puis la date au-delà d'un mois. */
export const formatLastPlayed = (
  time: number | null,
  now = Date.now()
): string => {
  if (time === null) return "Pas encore jouée";
  // arrondi : un changement d'heure donne des jours de 23 ou 25 heures
  const days = Math.round((startOfDay(now) - startOfDay(time)) / DAY_MS);
  if (days <= 0) return "Dernière partie aujourd'hui";
  if (days === 1) return "Dernière partie hier";
  if (days <= 31) return `Dernière partie il y a ${days} jours`;
  const date = new Date(time);
  return `Dernière partie le ${date.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    ...(date.getFullYear() === new Date(now).getFullYear()
      ? {}
      : { year: "numeric" }),
  })}`;
};
