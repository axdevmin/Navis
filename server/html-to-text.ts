const HIDDEN_CONTENT =
  /<(style|script|textarea|option|noscript|xmp|breadcrumb)\b[^<>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi;

/**
 * Le texte d'une page, sans ses balises, pour la recherche et les aperçus. Ce
 * n'est pas un nettoyage : pour afficher du HTML, les écrans ont le leur.
 */
export const htmlToText = (html: string): string =>
  html
    .replace(/<!--[\s\S]*?(?:-->|$)/g, "")
    .replace(HIDDEN_CONTENT, "")
    .replace(/<[^<>]*>/g, "")
    // ce qui reste d'une balise mal formée ne doit pas en redevenir une
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
