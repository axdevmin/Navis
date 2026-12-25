/**
 * @jest-environment node
 */
import { decodeTokenImageId } from "./outline-space-source";

it("lit l'id d'un token tel que la bibliothèque l'enregistre", () => {
  expect(decodeTokenImageId("MDElM0FUb2tlbkltYWdlJTNBMw==")).toBe("3");
  expect(decodeTokenImageId("12")).toBe("12");
  expect(decodeTokenImageId("n'importe quoi")).toBeNull();
});
