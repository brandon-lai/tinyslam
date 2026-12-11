// A software passkey (ES256, "none" attestation) for headless tests: it answers the
// server's WebAuthn options the way a browser and an authenticator would, so the Node
// gate can make accounts and sign in without a browser. Browser runs use Chrome's own
// virtual authenticator instead (scripts/e2e-ranked.ts).
import { createHash, generateKeyPairSync, sign, type KeyObject } from "node:crypto";

const b64u = (b: Uint8Array | Buffer) => Buffer.from(b).toString("base64url");
const sha = (b: Uint8Array | string) => createHash("sha256").update(b).digest();

// Just enough CBOR: unsigned/negative ints, byte and text strings, maps.
function cbor(v: unknown): Buffer {
  const head = (major: number, n: number) => {
    if (n < 24) return Buffer.from([(major << 5) | n]);
    if (n < 256) return Buffer.from([(major << 5) | 24, n]);
    if (n < 65536) return Buffer.from([(major << 5) | 25, n >> 8, n & 255]);
    const b = Buffer.alloc(5);
    b[0] = (major << 5) | 26;
    b.writeUInt32BE(n, 1);
    return b;
  };
  if (typeof v === "number") return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (typeof v === "string") {
    const b = Buffer.from(v, "utf8");
    return Buffer.concat([head(3, b.length), b]);
  }
  if (v instanceof Uint8Array) return Buffer.concat([head(2, v.length), Buffer.from(v)]);
  if (v instanceof Map) return Buffer.concat([head(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x)])]);
  if (v && typeof v === "object") return cbor(new Map(Object.entries(v)));
  throw new Error("cbor: unsupported");
}

export class SoftPasskey {
  private key: KeyObject;
  private pub: { x: Buffer; y: Buffer };
  readonly credId = Buffer.from(crypto.getRandomValues(new Uint8Array(16)));
  userHandle = "";
  private counter = 0;
  constructor(private origin: string) {
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    this.key = privateKey;
    const jwk = publicKey.export({ format: "jwk" });
    this.pub = { x: Buffer.from(jwk.x!, "base64url"), y: Buffer.from(jwk.y!, "base64url") };
  }

  private authData(rpId: string, flags: number, attested: boolean): Buffer {
    const parts: Buffer[] = [sha(rpId), Buffer.from([flags]), Buffer.alloc(4)];
    parts[2].writeUInt32BE(++this.counter);
    if (attested) {
      const len = Buffer.alloc(2);
      len.writeUInt16BE(this.credId.length);
      const cose = cbor(new Map<number, unknown>([[1, 2], [3, -7], [-1, 1], [-2, this.pub.x], [-3, this.pub.y]]));
      parts.push(Buffer.alloc(16), len, this.credId, cose);
    }
    return Buffer.concat(parts);
  }

  private clientData(type: string, challenge: string): Buffer {
    return Buffer.from(JSON.stringify({ type, challenge, origin: this.origin, crossOrigin: false }));
  }

  // options = PublicKeyCredentialCreationOptionsJSON
  create(options: { challenge: string; rp: { id?: string }; user: { id: string } }) {
    const rpId = options.rp.id ?? new URL(this.origin).hostname;
    this.userHandle = options.user.id;
    const cd = this.clientData("webauthn.create", options.challenge);
    const att = cbor({ fmt: "none", attStmt: new Map(), authData: new Uint8Array(this.authData(rpId, 0x45, true)) });
    return { id: b64u(this.credId), rawId: b64u(this.credId), type: "public-key", clientExtensionResults: {}, response: { clientDataJSON: b64u(cd), attestationObject: b64u(att), transports: ["internal"] } };
  }

  // options = PublicKeyCredentialRequestOptionsJSON
  get(options: { challenge: string; rpId?: string }) {
    const rpId = options.rpId ?? new URL(this.origin).hostname;
    const cd = this.clientData("webauthn.get", options.challenge);
    const ad = this.authData(rpId, 0x05, false);
    const sig = sign("sha256", Buffer.concat([ad, sha(cd)]), { key: this.key, dsaEncoding: "der" });
    return { id: b64u(this.credId), rawId: b64u(this.credId), type: "public-key", clientExtensionResults: {}, response: { clientDataJSON: b64u(cd), authenticatorData: b64u(ad), signature: b64u(sig), userHandle: this.userHandle } };
  }
}
