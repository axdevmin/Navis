/**
 * @jest-environment node
 */
import { getPublicRequestOptions, isPublicIp } from "./public-address";

test.each([
  "127.0.0.1",
  "10.1.2.3",
  "172.16.0.1",
  "172.31.255.255",
  "192.168.1.1",
  "169.254.169.254",
  "100.64.0.1",
  "0.0.0.0",
  "224.0.0.1",
  "::",
  "::1",
  "fe80::1",
  "fd00::1",
  "::ffff:127.0.0.1",
  "::ffff:7f00:1",
  "64:ff9b::a00:1",
  "2002:7f00:1::",
  "2001::1",
])("%s est interne", (address) => {
  expect(isPublicIp(address)).toBe(false);
});

test.each([
  "93.184.216.34",
  "172.32.0.1",
  "2a01:e0a::1",
  "::ffff:93.184.216.34",
])("%s est public", (address) => {
  expect(isPublicIp(address)).toBe(true);
});

test("une adresse IP écrite en clair ne contourne pas la vérification", () => {
  for (const url of [
    "https://127.0.0.1/",
    // toutes ces écritures sont ramenées à 127.0.0.1 par `URL`
    "https://2130706433/",
    "https://0x7f.1/",
    "https://[::1]/",
    "http://exemple.fr/",
  ]) {
    expect(() => getPublicRequestOptions(new URL(url))).toThrow();
  }
  expect(getPublicRequestOptions(new URL("https://exemple.fr/"))).toEqual({
    lookup: expect.any(Function),
  });
});
