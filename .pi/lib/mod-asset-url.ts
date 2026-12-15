import dns from "node:dns/promises";
import http, { type IncomingMessage } from "node:http";
import https from "node:https";
import { BlockList, isIP } from "node:net";
import { imageLimit } from "./mod-asset-image.ts";

const invalid = () => new Error("IMAGE_URL_INVALID: Use a public HTTP(S) image link or select a local file.");
const failed = () => new Error("IMAGE_DOWNLOAD_FAILED: Could not fetch an image up to 64 MiB. Check the link or select a local file.");
const blocked = new BlockList();
for (const cidr of [
  "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16",
  "172.16.0.0/12", "192.0.0.0/24", "192.0.2.0/24", "192.88.99.0/24", "192.168.0.0/16",
  "198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24", "224.0.0.0/3",
]) {
  const [address, bits] = cidr.split("/");
  blocked.addSubnet(address, Number(bits));
}
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
blocked.addSubnet("2001::", 23, "ipv6");
blocked.addSubnet("2001:db8::", 32, "ipv6");
blocked.addSubnet("2002::", 16, "ipv6");
blocked.addSubnet("3fff::", 20, "ipv6");

function publicAddress(ip: string) {
  if (isIP(ip) === 4) return !blocked.check(ip);
  return isIP(ip) === 6 && globalV6.check(ip, "ipv6") && !blocked.check(ip, "ipv6");
}

export function isImageLink(path: string) {
  return /^\s*[a-z][a-z0-9+.-]+:\/\//i.test(path);
}

export async function downloadImage(source: string, caller?: AbortSignal) {
  const deadline = AbortSignal.timeout(20_000);
  const signal = caller ? AbortSignal.any([caller, deadline]) : deadline;
  let url = URL.parse(source);
  for (let hop = 0; hop <= 3; hop++) {
    signal.throwIfAborted();
    if (!url || !["https:", "http:"].includes(url.protocol) || url.username || url.password) throw invalid();
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (/(\.|^)(localhost|local|internal)\.?$/i.test(host)) throw invalid();
    const family = isIP(host);
    const addresses = family ? [{ address: host, family }] : await dns.lookup(host, { all: true }).catch(() => []);
    if (!addresses.length) throw failed();
    if (!addresses.every(entry => publicAddress(entry.address))) throw invalid();
    // Pin the checked address without changing the HTTP Host header or the TLS server name.
    const address = addresses.find(entry => entry.family === 4) ?? addresses[0];
    const client = url.protocol === "https:" ? https : http;
    const target = url;
    let response: IncomingMessage | undefined;
    try {
      response = await new Promise<IncomingMessage>((resolve, reject) => {
        client.get(target, {
          signal, agent: false, family: address.family,
          lookup: (_host, _options, callback) => callback(null, address.address, address.family),
        }, resolve).once("error", reject);
      });
      if ([301, 302, 303, 307, 308].includes(response.statusCode ?? 0) && response.headers.location) {
        url = URL.parse(response.headers.location, target);
        if (target.protocol === "https:" && url?.protocol !== "https:") url = null;
        continue;
      }
      if (response.statusCode !== 200 || Number(response.headers["content-length"]) > imageLimit) throw failed();
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of response) {
        size += chunk.length;
        if (size > imageLimit) throw failed();
        chunks.push(chunk);
      }
      return Buffer.concat(chunks, size);
    } catch {
      caller?.throwIfAborted();
      throw failed();
    } finally {
      response?.destroy();
    }
  }
  throw failed();
}
