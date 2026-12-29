/** Les sons fournis avec Navis : ce que le MJ trouve sans rien ajouter. */
import { heartbeat } from "./heartbeat";
import { loopRecording, playTake } from "./recordings";
import type { Voice } from "./recordings";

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
  recorded("people", "throng", "Foule", "monde assemblée voix"),
  recorded("people", "riot", "Foule en colère", "émeute révolte cris"),
  recorded("people", "prayer", "Prière", "chant moines messe église"),
  recorded("people", "children", "Enfants", "jeux cour village"),
  recorded("stress", "dread", "Tension", "angoisse peur grondement"),
  {
    id: "heartbeat",
    label: "Cœur qui bat",
    group: "stress",
    words: "coeur panique",
    create: heartbeat,
  },
  recorded("stress", "breath", "Respiration", "souffle haletant"),
  recorded("stress", "whispers", "Murmures", "chuchotements voix folie"),
  recorded("stress", "clock", "Tic-tac", "horloge pendule temps"),
  recorded("stress", "footsteps", "Pas", "marche couloir donjon"),
  recorded("stress", "rising-strings", "Cordes", "violons suspense orchestre"),
  recorded("stress", "war-drums", "Tambours", "guerre combat bataille"),
  recorded("stress", "chains", "Chaînes", "prison cachot donjon"),
  recorded("stress", "creaks", "Bois qui craque", "grincement maison porte"),
  recorded("stress", "insects", "Insectes", "mouches essaim abeilles"),
  recorded("stress", "music-box", "Boîte à musique", "poupée enfant hanté"),
];

export type EffectGroup = "scene" | "danger" | "people";
type BuiltinEffect = {
  id: string;
  label: string;
  group: EffectGroup;
  words?: string;
  /** Durée à peu près, pendant laquelle la musique s'efface. */
  seconds: number;
  /** Les prises enregistrées. */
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

export const BUILTIN_EFFECTS: ReadonlyArray<BuiltinEffect> = [
  shot("scene", "door", "Porte", 3, 3, "grince claque"),
  shot("scene", "knock", "On frappe", 2, 3, "toc porte"),
  shot("scene", "lock", "Serrure", 2.5, 3, "clé crochetage coffre"),
  shot("scene", "bell", "Cloche", 8, 2, "église heure alarme"),
  shot("scene", "horn", "Cor", 6, 1, "trompe guerre alerte"),
  shot("scene", "gong", "Gong", 7, 1, "temple rituel annonce"),
  shot("scene", "magic", "Magie", 5, 3, "sort sortilège clochettes"),
  shot("scene", "coins", "Pièces", 1.5, 3, "or bourse argent trésor"),
  shot("scene", "glass", "Verre brisé", 2, 3, "vitre bouteille casse"),
  shot("scene", "splash", "Plouf", 2.5, 3, "eau chute"),
  shot("danger", "sword", "Épées", 1.5, 4, "lame combat attaque"),
  shot("danger", "draw", "Épée dégainée", 1.5, 3, "lame fourreau combat"),
  shot("danger", "impact", "Choc sourd", 2, 3, "coup chute poing"),
  shot("danger", "explosion", "Explosion", 6, 2, "canon bombe feu"),
  shot("danger", "thunder", "Tonnerre", 7, 3, "orage éclair foudre"),
  shot("danger", "drum-roll", "Roulement", 7, 1, "tambour timbales suspense"),
  shot("danger", "roar", "Rugissement", 4, 3, "dragon monstre bête"),
  shot("danger", "growl", "Grognement", 4, 3, "monstre troll bête"),
  shot("danger", "howl", "Loups", 11, 2, "hurlement meute"),
  shot("danger", "jolt", "Sursaut", 4, 1, "peur orchestre"),
  shot("people", "laughter", "Rire sinistre", 4, 3, "ricanement méchant"),
  shot("people", "cheers", "Acclamations", 6, 2, "foule joie victoire"),
  shot("people", "applause", "Applaudissements", 7, 2, "bravo public"),
  shot("people", "gasp", "Stupeur", 1.5, 3, "surprise souffle"),
  shot("people", "scream", "Cri", 2.5, 3, "hurle peur mort"),
];
