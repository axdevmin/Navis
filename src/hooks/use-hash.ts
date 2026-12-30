import * as React from "react";

/** La vue suit l'adresse : le bouton « retour » du téléphone y répond. */
export const useHash = (): string => {
  const [hash, setHash] = React.useState(window.location.hash);
  React.useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return hash;
};
