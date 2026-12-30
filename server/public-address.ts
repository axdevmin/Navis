import * as dns from "dns";
import * as net from "net";

/**
 * L'adresse d'un wiki ou d'un Nextcloud est écrite par un MJ, et c'est le
 * serveur qui l'appelle. Sans contrôle, elle pourrait viser ce que seul le
 * serveur atteint : ses autres services, ou les identifiants de l'hébergeur.
 */
const isPrivateV4 = (address: string) => {
  const [a, b, c] = address.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
};

/** Huit groupes de seize bits ; `null` si l'adresse est illisible. */
const parseV6 = (address: string): Array<number> | null => {
  let text = address.split("%")[0];
  const v4 = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (v4) {
    const [a, b, c, d] = v4[2].split(".").map(Number);
    text = `${v4[1]}${(a * 256 + b).toString(16)}:${(c * 256 + d).toString(
      16
    )}`;
  }
  const [head, tail] = text.split("::");
  const toGroups = (part: string | undefined) =>
    part ? part.split(":").map((group) => parseInt(group, 16)) : [];
  const start = toGroups(head);
  const end = toGroups(tail);
  const groups =
    tail === undefined
      ? start
      : [
          ...start,
          ...Array(Math.max(0, 8 - start.length - end.length)).fill(0),
          ...end,
        ];
  return groups.length === 8 && groups.every((group) => group >= 0)
    ? groups
    : null;
};

export const isPublicIp = (address: string): boolean => {
  if (net.isIPv4(address)) return !isPrivateV4(address);
  if (!net.isIPv6(address)) return false;
  const groups = parseV6(address);
  if (groups === null) return false;
  const embedded = `${groups[6] >> 8}.${groups[6] & 255}.${groups[7] >> 8}.${
    groups[7] & 255
  }`;
  // une adresse IPv4 écrite en IPv6 (::ffff:…, 64:ff9b::…)
  const isMapped =
    groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff;
  const isTranslated = groups[0] === 0x64 && groups[1] === 0xff9b;
  if (isMapped || isTranslated) return !isPrivateV4(embedded);
  // seul 2000::/3 est attribué à Internet ; 2002 et 2001:0 cachent une IPv4
  return (
    (groups[0] & 0xe000) === 0x2000 &&
    groups[0] !== 0x2002 &&
    !(groups[0] === 0x2001 && (groups[1] === 0 || groups[1] === 0xdb8))
  );
};

export class PrivateAddressError extends Error {
  constructor() {
    super("Cette adresse n'est pas joignable depuis Internet.");
  }
}

/**
 * À donner à `http.request`. La vérification se fait au moment de se connecter,
 * sur l'adresse réellement utilisée : un nom qui change entre-temps de
 * destination ne passe pas.
 */
export const publicLookup = ((
  hostname: string,
  options: dns.LookupOptions,
  callback: (...args: Array<any>) => void
) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err);
    if (
      addresses.length === 0 ||
      addresses.some(({ address }) => !isPublicIp(address))
    ) {
      return callback(new PrivateAddressError());
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
}) as unknown as net.LookupFunction;

/** Options de requête pour une adresse qui doit être publique. */
export const getPublicRequestOptions = (url: URL) => {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (url.protocol !== "https:") throw new PrivateAddressError();
  // une adresse IP ne passe pas par `lookup`
  if (net.isIP(host) !== 0 && !isPublicIp(host)) {
    throw new PrivateAddressError();
  }
  return { lookup: publicLookup };
};
