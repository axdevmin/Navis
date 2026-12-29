/** Les sons fournis avec Navis : ce que le MJ trouve sans rien ajouter. */
import { heartbeat } from "./heartbeat";
import { loopRecording, playTake } from "./recordings";
import type { Voice } from "./recordings";

/** Une ambiance dure : où l'on est, qui est là, ce que l'on ressent. */
export type AmbienceGroup = "nature" | "place" | "people" | "tension";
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
  recorded("nature", "forest", "Forêt", "oiseaux bois arbres jour"),
  recorded("nature", "night", "Nuit", "grillons criquets campagne"),
  recorded("nature", "wind", "Vent", "montagne neige froid"),
  recorded("nature", "rain", "Pluie", "averse temps météo"),
  recorded("nature", "storm", "Orage", "tonnerre pluie tempête météo"),
  recorded("nature", "stream", "Ruisseau", "rivière eau"),
  recorded("nature", "sea", "Mer", "vagues plage océan"),
  recorded("nature", "swamp", "Marais", "grenouilles crapauds"),
  recorded("nature", "cave", "Grotte", "gouttes caverne souterrain donjon"),
  recorded("nature", "insects", "Insectes", "mouches essaim abeilles"),
  recorded("place", "fire", "Feu de camp", "cheminée foyer flammes"),
  recorded("place", "camp", "Campement", "bivouac feu grillons nuit"),
  recorded("place", "crowd", "Taverne", "auberge restaurant monde"),
  recorded("place", "market", "Marché", "ville place rue marchands"),
  recorded("place", "forge", "Forge", "forgeron enclume marteau"),
  recorded("place", "temple", "Temple", "église chapelle orgue"),
  recorded("place", "ship", "Navire", "bateau voilier cale"),
  recorded("people", "conversation", "Conversation", "voix discussion table"),
  recorded("people", "throng", "Foule", "monde assemblée voix"),
  recorded("people", "riot", "Foule en colère", "émeute révolte cris"),
  recorded("people", "prayer", "Prière", "chant moines messe église"),
  recorded("people", "children", "Enfants", "jeux cour village"),
  recorded("tension", "dread", "Menace", "angoisse peur stress grondement"),
  {
    id: "heartbeat",
    label: "Cœur qui bat",
    group: "tension",
    words: "coeur panique stress",
    create: heartbeat,
  },
  recorded("tension", "breath", "Respiration", "souffle haletant stress"),
  recorded("tension", "whispers", "Murmures", "chuchotements voix folie"),
  recorded("tension", "clock", "Tic-tac", "horloge pendule temps"),
  recorded("tension", "rising-strings", "Cordes", "violons suspense orchestre"),
  recorded("tension", "war-drums", "Tambours", "guerre combat bataille"),
  recorded("tension", "music-box", "Boîte à musique", "poupée enfant hanté"),
];

/** Un bruitage arrive une fois : ce qui se passe, là, maintenant. */
export type EffectGroup =
  | "combat"
  | "creature"
  | "explore"
  | "drama"
  | "people";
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
  /** Rend de quoi l'arrêter avant sa fin, à l'instant donné. */
  play: (
    output: AudioNode,
    number: number,
    onEnd: () => void
  ) => (at: number) => void;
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
    play: (output, number, onEnd) => playTake(output, takes, number, onEnd),
  };
};

export const BUILTIN_EFFECTS: ReadonlyArray<BuiltinEffect> = [
  shot("combat", "sword", "Épées", 1.5, 4, "lame attaque"),
  shot("combat", "draw", "Épée dégainée", 1.5, 3, "lame fourreau"),
  shot("combat", "shield", "Bouclier", 1.2, 3, "parade armure bloque"),
  shot("combat", "impact", "Choc sourd", 2, 3, "coup chute poing"),
  shot("combat", "bow", "Arc", 1.2, 3, "tir flèche corde archer arbalète"),
  shot("combat", "arrow", "Flèche plantée", 1.5, 3, "tir arc cible carreau"),
  shot("combat", "volley", "Volée de flèches", 3.5, 2, "tir arc archers pluie"),
  shot("combat", "magic", "Magie", 5, 3, "sort sortilège clochettes"),
  shot("combat", "fireball", "Boule de feu", 3.5, 3, "sort flammes magie"),
  shot("combat", "explosion", "Explosion", 6, 2, "canon bombe feu"),
  shot("creature", "roar", "Rugissement", 4, 3, "dragon monstre bête"),
  shot("creature", "growl", "Grognement", 4, 3, "monstre troll bête"),
  shot("creature", "howl", "Loups", 11, 2, "hurlement meute"),
  shot("creature", "bones", "Squelettes", 3, 3, "os morts-vivants cliquetis"),
  shot("creature", "horse", "Cheval", 2, 3, "hennissement monture cavalier"),
  shot("explore", "door", "Porte", 3, 3, "grince claque"),
  shot("explore", "knock", "On frappe", 2, 3, "toc porte"),
  shot("explore", "lock", "Serrure", 2.5, 3, "clé crochetage coffre"),
  shot("explore", "footsteps", "Pas", 5, 3, "marche couloir approche garde"),
  shot("explore", "creaks", "Craquement", 4, 3, "bois grincement plancher"),
  shot("explore", "chains", "Chaînes", 3, 3, "prison cachot donjon"),
  shot("explore", "rockfall", "Éboulement", 6, 3, "pierres rochers piège mur"),
  shot("explore", "coins", "Pièces", 1.5, 3, "or bourse argent trésor"),
  shot("explore", "glass", "Verre brisé", 2, 3, "vitre bouteille casse"),
  shot("explore", "splash", "Plouf", 2.5, 3, "eau chute"),
  shot("drama", "bell", "Cloche", 8, 2, "église heure alarme"),
  shot("drama", "horn", "Cor", 6, 1, "trompe guerre alerte"),
  shot("drama", "gong", "Gong", 7, 1, "temple rituel annonce"),
  shot("drama", "drum-roll", "Roulement", 7, 1, "tambour timbales suspense"),
  shot("drama", "thunder", "Tonnerre", 7, 3, "orage éclair foudre"),
  shot("drama", "jolt", "Sursaut", 4, 1, "peur orchestre"),
  shot("people", "laughter", "Rire sinistre", 4, 3, "ricanement méchant"),
  shot("people", "cheers", "Acclamations", 6, 2, "foule joie victoire"),
  shot("people", "applause", "Applaudissements", 7, 2, "bravo public"),
  shot("people", "gasp", "Stupeur", 1.5, 3, "surprise souffle"),
  shot("people", "scream", "Cri", 2.5, 3, "hurle peur mort"),
];
