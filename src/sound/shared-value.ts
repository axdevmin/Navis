import * as React from "react";

/** Une valeur commune à plusieurs composants d'une même page. */
export const createSharedValue = <T>(initial: T, save?: (value: T) => void) => {
  let current = initial;
  const listeners = new Set<() => void>();
  const set = (value: T) => {
    if (Object.is(value, current)) return;
    current = value;
    save?.(value);
    listeners.forEach((listener) => listener());
  };
  const use = (): T => {
    const [value, setValue] = React.useState(current);
    React.useEffect(() => {
      const listener = () => setValue(() => current);
      // changée entre le rendu et ici
      listener();
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }, []);
    return value;
  };
  return { get: () => current, set, use };
};
