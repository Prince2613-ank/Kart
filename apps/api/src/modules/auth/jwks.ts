import crypto from "node:crypto";
import {
  exportJWK,
  exportPKCS8,
  exportSPKI,
  generateKeyPair,
  importPKCS8,
  importSPKI,
  jwtVerify,
  SignJWT,
  type JWK,
  type JWTPayload,
} from "jose";
import { env } from "../../config/env.js";
import { valkey } from "../../lib/clients.js";

const VALKEY_KEYPAIR_SLOT = "kart:auth:rs256:v1";

interface StoredKeyMaterial {
  kid: string;
  privatePem: string;
  publicPem: string;
}

type SigningKey = Awaited<ReturnType<typeof importPKCS8>>;
type VerifyingKey = Awaited<ReturnType<typeof importSPKI>>;

interface LoadedKeyState {
  kid: string;
  privateKey: SigningKey;
  publicKey: VerifyingKey;
  publicJwk: JWK;
}

let cachedState: LoadedKeyState | null = null;
let inflightLoad: Promise<LoadedKeyState> | null = null;

function deriveWrapKey(): Buffer {
  return crypto.createHash("sha256").update(`jwks-wrap:${env.JWT_ACCESS_SECRET}`).digest();
}

function encryptKeyMaterial(material: StoredKeyMaterial): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", deriveWrapKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(material), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return JSON.stringify({
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    data: encrypted.toString("base64"),
  });
}

function decryptKeyMaterial(raw: string): StoredKeyMaterial {
  const parsed = JSON.parse(raw) as { iv: string; tag: string; data: string };
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    deriveWrapKey(),
    Buffer.from(parsed.iv, "base64")
  );
  decipher.setAuthTag(Buffer.from(parsed.tag, "base64"));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(parsed.data, "base64")),
    decipher.final(),
  ]).toString("utf8");
  return JSON.parse(plain) as StoredKeyMaterial;
}

async function loadOrCreateKeyState(): Promise<LoadedKeyState> {
  if (cachedState) return cachedState;
  if (inflightLoad) return inflightLoad;

  inflightLoad = (async () => {
    if (valkey.status === "wait") await valkey.connect();

    let raw = await valkey.get(VALKEY_KEYPAIR_SLOT);
    if (!raw) {
      const { publicKey, privateKey } = await generateKeyPair("RS256", { extractable: true });
      const kid = `kart-rs256-${crypto.randomBytes(6).toString("hex")}`;
      const material: StoredKeyMaterial = {
        kid,
        privatePem: await exportPKCS8(privateKey),
        publicPem: await exportSPKI(publicKey),
      };
      // NX guarantees multi-instance cluster (api-1, api-2) converges on a single keypair
      await valkey.set(VALKEY_KEYPAIR_SLOT, encryptKeyMaterial(material), "NX");
      raw = await valkey.get(VALKEY_KEYPAIR_SLOT);
    }

    const material = decryptKeyMaterial(raw!);
    const privateKey = await importPKCS8(material.privatePem, "RS256");
    const publicKey = await importSPKI(material.publicPem, "RS256");
    const jwk = await exportJWK(publicKey);

    cachedState = {
      kid: material.kid,
      privateKey,
      publicKey,
      publicJwk: {
        ...jwk,
        kid: material.kid,
        alg: "RS256",
        use: "sig",
      },
    };
    return cachedState;
  })();

  try {
    return await inflightLoad;
  } finally {
    inflightLoad = null;
  }
}

export async function signAccessJwt(
  claims: Record<string, unknown>,
  subject: string,
  jti: string,
  expiresIn = "15m"
): Promise<string> {
  const keys = await loadOrCreateKeyState();
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "RS256", kid: keys.kid, typ: "JWT" })
    .setIssuer("https://auth.kart.local")
    .setSubject(subject)
    .setJti(jti)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(keys.privateKey);
}

export async function verifyAccessJwt(token: string): Promise<JWTPayload> {
  const keys = await loadOrCreateKeyState();
  const { payload } = await jwtVerify(token, keys.publicKey, {
    algorithms: ["RS256"],
    issuer: "https://auth.kart.local",
  });
  return payload;
}

export async function getPublicJwks(): Promise<{ keys: JWK[] }> {
  const keys = await loadOrCreateKeyState();
  return { keys: [keys.publicJwk] };
}
