import * as React from "react";

/**
 * Un curseur dont la partie déjà parcourue est colorée : on voit d'un coup
 * d'œil où il en est. Son dessin est dans `global-styles.tsx` ; seule la part
 * parcourue, que les navigateurs ne donnent pas tous, est calculée ici.
 */
export const Range = React.forwardRef<
  HTMLInputElement,
  Omit<React.ComponentProps<"input">, "type" | "ref"> & {
    type?: string;
    min: number;
    max: number;
    value: number;
  }
>(({ style, ...props }, ref) => {
  const { min, max, value } = props;
  const part = max > min ? (value - min) / (max - min) : 0;
  return (
    <input
      {...props}
      ref={ref}
      type="range"
      style={
        {
          ...style,
          "--part": Math.min(1, Math.max(0, part)),
        } as React.CSSProperties
      }
    />
  );
});
Range.displayName = "Range";
