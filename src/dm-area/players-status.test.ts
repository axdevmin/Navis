import { describeAudience, getPlayersStatus } from "./players-status";

const base = {
  shown: "this" as const,
  hasUnsentFog: false,
  syncMode: "manual" as const,
  sharedTitle: null,
  audience: "2 joueurs",
};

describe("describeAudience", () => {
  it("compte les plateaux et les joueurs", () => {
    expect(describeAudience(0, 0)).toBe("");
    expect(describeAudience(1, 0)).toBe("plateau");
    expect(describeAudience(2, 1)).toBe("2 plateaux et 1 joueur");
  });
});

describe("getPlayersStatus", () => {
  it("ne demande rien quand tout est envoyé", () => {
    expect(getPlayersStatus(base)).toMatchObject({
      label: "À jour, 2 joueurs",
      tone: "live",
      action: null,
      isUncertain: false,
    });
  });

  it("propose d'envoyer un brouillard modifié", () => {
    expect(getPlayersStatus({ ...base, hasUnsentFog: true })).toMatchObject({
      label: "Brouillard pas envoyé",
      action: "send",
    });
  });

  it("le propose aussi en direct, si l'envoi a échoué", () => {
    expect(
      getPlayersStatus({ ...base, syncMode: "direct", hasUnsentFog: true })
        .action
    ).toBe("send");
  });

  it("propose de projeter une carte que les joueurs ne voient pas", () => {
    expect(getPlayersStatus({ ...base, shown: "none" }).action).toBe("project");
    expect(getPlayersStatus({ ...base, shown: "other" }).action).toBe(
      "project"
    );
  });

  it("dit son doute à l'ouverture de la page, sauf en direct", () => {
    const opened = { ...base, hasUnsentFog: null };
    expect(getPlayersStatus(opened)).toMatchObject({
      label: "Carte affichée, 2 joueurs",
      action: null,
      isUncertain: true,
    });
    expect(
      getPlayersStatus({ ...opened, syncMode: "direct" }).isUncertain
    ).toBe(false);
  });

  it("dit quand personne ne regarde", () => {
    expect(getPlayersStatus({ ...base, audience: "" })).toMatchObject({
      label: "Aucun joueur connecté",
      tone: "off",
    });
    // pas encore chargé : on n'affirme rien
    expect(getPlayersStatus({ ...base, audience: null }).label).toBe("À jour");
  });

  it("montre ce qui recouvre la carte, sans cacher ce qui reste à envoyer", () => {
    const shared = { ...base, sharedTitle: "Auberge" };
    expect(getPlayersStatus(shared)).toMatchObject({
      label: "Montré : Auberge",
      sentence: "« Auberge » recouvre la carte des joueurs.",
      tone: "shared",
      action: null,
    });
    expect(getPlayersStatus({ ...shared, hasUnsentFog: true })).toMatchObject({
      sentence: "Brouillard modifié, pas encore envoyé.",
      action: "send",
    });
  });
});
