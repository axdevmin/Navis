/** Les sons fournis avec Navis : ce que le MJ trouve sans rien ajouter. */
import { loopRecording, playTake } from "./recordings";
import * as synth from "./synth";
import type { Voice } from "./synth";

export type AmbienceGroup = "place" | "people" | "stress";
type BuiltinAmbience = {
  id: string;
  label: string;
  /** Un lieu, du monde autour, ou de quoi serrer la gorge. */
  group: AmbienceGroup;
  /** D'autres mots pour le trouver. */
  words?: string;
  create: (ctx: BaseAudioContext) => Voice;
};

const recorded = (
  group: AmbienceGroup,
  id: string,
  label: string,
  words?: string
): BuiltinAmbience => ({
  id,
  label,
  group,
  words,
  create: (ctx) => loopRecording(ctx, id),
});

/** `level` : mesuré, pour s'entendre comme les enregistrements. */
const made = (
  group: AmbienceGroup,
  id: string,
  label: string,
  level: number,
  create: (ctx: BaseAudioContext) => Voice,
  words?: string
): BuiltinAmbience => ({
  id,
  label,
  group,
  words,
  create: (ctx) => {
    const { output, stop } = create(ctx);
    const volume = ctx.createGain();
    volume.gain.value = level;
    output.connect(volume);
    return { output: volume, stop };
  },
});

export const BUILTIN_AMBIENCES: ReadonlyArray<BuiltinAmbience> = [
  recorded("place", "fire", "Feu de camp", "cheminée foyer flammes"),
  recorded("place", "camp", "Campement", "bivouac feu grillons nuit"),
  recorded("place", "crowd", "Taverne", "auberge bar pub monde"),
  recorded("place", "market", "Marché", "ville rue place foire"),
  recorded("place", "forge", "Forge", "enclume marteau forgeron"),
  recorded("place", "temple", "Temple", "église chapelle cathédrale"),
  recorded("place", "forest", "Forêt", "bois oiseaux nature"),
  recorded("place", "night", "Nuit", "grillons insectes"),
  recorded("place", "sea", "Mer", "vagues plage océan"),
  recorded("place", "ship", "Navire", "bateau port coque voyage"),
  recorded("place", "stream", "Ruisseau", "rivière eau torrent"),
  recorded("place", "swamp", "Marais", "grenouilles crapauds étang"),
  recorded("place", "cave", "Grotte", "caverne gouttes donjon souterrain"),
  recorded("place", "rain", "Pluie", "averse"),
  recorded("place", "storm", "Orage", "tonnerre pluie tempête"),
  recorded("place", "wind", "Vent", "montagne neige froid"),
  recorded("people", "conversation", "Conversation", "voix discussion table"),
  recorded("people", "next-room", "Salle à côté", "voix mur porte étouffé"),
  recorded("people", "throng", "Foule", "monde assemblée voix"),
  recorded("people", "riot", "Foule en colère", "émeute révolte cris"),
  recorded("people", "prayer", "Prière", "chant moines messe église"),
  recorded("people", "children", "Enfants", "jeux cour village"),
  made("stress", "dread", "Tension", 0.55, synth.dread, "angoisse peur"),
  made("stress", "heartbeat", "Cœur qui bat", 0.8, synth.heartbeat, "coeur"),
  made(
    "stress",
    "racing-heart",
    "Cœur affolé",
    0.9,
    synth.racingHeart,
    "coeur panique"
  ),
  made("stress", "breath", "Respiration", 0.45, synth.breath, "souffle"),
  recorded("stress", "whispers", "Murmures", "chuchotements voix folie"),
  recorded("stress", "clock", "Tic-tac", "horloge pendule temps"),
  recorded("stress", "footsteps", "Pas", "marche couloir donjon"),
  made(
    "stress",
    "rumble",
    "Grondement",
    0.45,
    synth.rumble,
    "terre tremblement volcan"
  ),
  made(
    "stress",
    "rising-strings",
    "Cordes",
    0.55,
    synth.risingStrings,
    "violons suspense"
  ),
  recorded("stress", "war-drums", "Tambours", "guerre combat bataille"),
  recorded("stress", "chains", "Chaînes", "prison cachot donjon"),
  recorded("stress", "creaks", "Bois qui craque", "grincement maison porte"),
  recorded("stress", "insects", "Insectes", "mouches essaim abeilles"),
  made(
    "stress",
    "music-box",
    "Boîte à musique",
    0.45,
    synth.musicBox,
    "poupée enfant hanté"
  ),
];

export type EffectGroup = "scene" | "danger" | "people";
type BuiltinEffect = {
  id: string;
  label: string;
  group: EffectGroup;
  words?: string;
  /** Durée à peu près, pendant laquelle la musique s'efface. */
  seconds: number;
  /** Les prises enregistrées ; vide : fabriqué sur place. */
  takes: ReadonlyArray<string>;
  /** `number` : le combientième effet de la table. */
  play: (output: AudioNode, number: number) => void;
};

const takesOf = (id: string, count: number) =>
  count === 1
    ? [id]
    : Array.from({ length: count }, (_, index) => `${id}-${index + 1}`);

/** `count` prises différentes : deux coups de suite ne sonnent pas pareil. */
const shot = (
  group: EffectGroup,
  id: string,
  label: string,
  seconds: number,
  count: number,
  words?: string
): BuiltinEffect => {
  const takes = takesOf(id, count);
  return {
    id,
    label,
    group,
    words,
    seconds,
    takes,
    play: (output, number) => playTake(output, takes, number),
  };
};

const signal = (
  group: EffectGroup,
  id: string,
  label: string,
  seconds: number,
  level: number,
  play: (output: AudioNode) => void,
  words?: string
): BuiltinEffect => ({
  id,
  label,
  group,
  words,
  seconds,
  takes: [],
  play: (output) => {
    const volume = output.context.createGain();
    volume.gain.value = level;
    volume.connect(output);
    play(volume);
    // l'écho compris, il ne reste rien à entendre
    window.setTimeout(() => volume.disconnect(), (seconds + 6) * 1000);
  },
});

export const BUILTIN_EFFECTS: ReadonlyArray<BuiltinEffect> = [
  shot("scene", "door", "Porte", 4, 2, "grince claque"),
  shot("scene", "knock", "On frappe", 1.5, 2, "toc porte"),
  shot("scene", "lock", "Serrure", 1.5, 2, "clé crochetage coffre"),
  shot("scene", "bell", "Cloche", 6, 1, "église heure alarme"),
  signal("scene", "horn", "Cor", 3, 1.3, synth.horn, "trompe guerre alerte"),
  shot("scene", "magic", "Magie", 3, 3, "sort sortilège"),
  shot("scene", "coins", "Pièces", 1.5, 3, "or bourse argent trésor"),
  shot("scene", "glass", "Verre brisé", 1.5, 3, "vitre bouteille casse"),
  shot("scene", "splash", "Plouf", 1.5, 2, "eau chute"),
  signal("scene", "success", "Réussite", 2, 1, synth.success, "victoire gagné"),
  signal("scene", "failure", "Échec", 2, 1, synth.failure, "raté perdu"),
  shot("danger", "sword", "Épées", 1.5, 3, "lame combat attaque"),
  shot("danger", "impact", "Choc sourd", 1, 3, "coup chute poing"),
  shot("danger", "explosion", "Explosion", 5, 2, "canon bombe feu"),
  shot("danger", "thunder", "Tonnerre", 7, 3, "orage éclair foudre"),
  shot("danger", "roar", "Rugissement", 3, 3, "dragon monstre bête"),
  shot("danger", "growl", "Grognement", 2, 3, "monstre troll bête"),
  shot("danger", "howl", "Loups", 7, 2, "hurlement meute"),
  signal("danger", "jolt", "Sursaut", 2.5, 0.8, synth.jolt, "peur violon"),
  shot("people", "laughter", "Rire sinistre", 3, 3, "ricanement méchant"),
  shot("people", "cheers", "Acclamations", 6, 1, "foule joie victoire"),
  shot("people", "applause", "Applaudissements", 6, 1, "bravo public"),
  shot("people", "gasp", "Stupeur", 1.5, 2, "surprise souffle"),
  shot("people", "scream", "Cri", 2.5, 3, "hurle peur mort"),
];
