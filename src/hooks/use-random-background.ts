const BACKGROUND_IMAGES = [
  "combat_nains_mines.jpg",
  "darnell_jeune_chasse.jpg",
  "darnell_jeune_epee.jpg",
  "darnell_jeune_lecture.jpg",
  "darnell_victorieux_arene.jpg",
  "groupe_boite_magique.jpg",
  "groupe_grange.jpg",
  "groupe_khaelen_vol.jpg",
  "groupe_taverne.jpg",
  "lidda_bunnar.jpg",
  "reve_khaelen.jpg",
  "tempete_navire.jpg",
  "lidda_myalé_retour.jpg",
  "groupe_origin_tavern.jpg",
  "groupe_origin_explo.jpg",
  "darnell_origin_group.jpg",
  "roi_liche.jpg",
  "viviana_lidda.jpg",
];

/** Une seule image par visite : elle ne change pas d'un écran à l'autre. */
const background =
  BACKGROUND_IMAGES[Math.floor(Math.random() * BACKGROUND_IMAGES.length)];

export const useRandomBackground = (): string =>
  `/images/backgrounds/${encodeURIComponent(background)}`;
