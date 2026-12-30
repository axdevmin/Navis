import * as React from "react";

/** Délai sans frappe avant l'enregistrement automatique. */
const AUTOSAVE_DELAY_MS = 700;

type SaveState = "saved" | "pending" | "error";

/**
 * Un texte enregistré au fil de la frappe, et quand son champ disparaît. Une
 * `key` par texte : le brouillon suit.
 */
export const useAutosave = (
  text: string,
  write: (text: string) => Promise<unknown>
) => {
  const [draft, setDraft] = React.useState(text);
  const [state, setState] = React.useState<SaveState>("saved");
  const writeRef = React.useRef(write);
  React.useEffect(() => {
    writeRef.current = write;
  });

  // Dernière valeur connue du serveur et dernière valeur saisie, lisibles
  // depuis les minuteries et le démontage.
  const savedRef = React.useRef(text);
  const draftRef = React.useRef(draft);
  const timeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = React.useRef(true);

  const save = React.useCallback(() => {
    if (timeoutRef.current !== null) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    const value = draftRef.current;
    if (value === savedRef.current) {
      return;
    }
    savedRef.current = value;
    writeRef
      .current(value)
      .then(() => {
        if (isMountedRef.current && draftRef.current === value) {
          setState("saved");
        }
      })
      .catch(() => {
        // on retentera à la prochaine frappe ou à la fermeture
        savedRef.current = text;
        if (isMountedRef.current) setState("error");
      });
  }, [text]);

  // Une modification venue d'ailleurs remplace le texte seulement si rien
  // n'est en cours de saisie ici.
  React.useEffect(() => {
    if (draftRef.current === savedRef.current) {
      savedRef.current = text;
      draftRef.current = text;
      setDraft(text);
    }
  }, [text]);

  // Rien ne se perd quand le champ se ferme.
  const saveRef = React.useRef(save);
  React.useEffect(() => {
    saveRef.current = save;
  });
  React.useEffect(
    () => () => {
      isMountedRef.current = false;
      saveRef.current();
    },
    []
  );

  const change = (value: string) => {
    draftRef.current = value;
    setDraft(value);
    setState("pending");
    if (timeoutRef.current !== null) {
      clearTimeout(timeoutRef.current);
    }
    timeoutRef.current = setTimeout(() => saveRef.current(), AUTOSAVE_DELAY_MS);
  };

  return { draft, state, change, save };
};
