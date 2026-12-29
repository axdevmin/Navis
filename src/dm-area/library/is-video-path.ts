/** Une vidéo de la bibliothèque : l'écran des joueurs ne sait pas la montrer. */
export const isVideoPath = (path: string): boolean =>
  /\.(mp4|webm|ogg|mov)$/i.test(path);
