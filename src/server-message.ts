/** Le message du serveur, quand il en a un à donner. */
export const getServerMessage = (error: any, fallback: string): string => {
  // le message de Relay enrobe celui du serveur, gardé dans `source`
  const message = error?.source?.errors?.[0]?.message;
  return typeof message === "string" && message !== "" ? message : fallback;
};
