import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";
import { isProductionRuntime } from "@/lib/auth/config";

const PREFIX = "enc:v1:";

function keyFrom(raw: string | undefined): Buffer | null {
  const value = raw?.trim();
  if (!value) return null;
  return createHash("sha256").update(value).digest();
}

/** Dedicated key first. The service-role key still decrypts rows written before it existed. */
function encryptionKeys(): Buffer[] {
  const dedicated = keyFrom(process.env.CREDENTIALS_ENCRYPTION_KEY);
  const legacy = keyFrom(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const keys: Buffer[] = [];
  if (dedicated) keys.push(dedicated);
  if (legacy && !keys.some((key) => key.equals(legacy))) keys.push(legacy);
  return keys;
}

export function isEncryptedCredential(value: string): boolean {
  return value.startsWith(PREFIX);
}

/** Encrypt a platform password for hub_store. Production never stores plaintext. */
export function encryptCredentialSecret(plaintext: string): string {
  if (!plaintext) return "";
  const key = isProductionRuntime()
    ? keyFrom(process.env.CREDENTIALS_ENCRYPTION_KEY)
    : encryptionKeys()[0];
  if (!key) {
    if (isProductionRuntime()) {
      throw new Error("CREDENTIALS_ENCRYPTION_KEY is required in production");
    }
    return plaintext;
  }

  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString("base64url")}.${encrypted.toString("base64url")}.${tag.toString("base64url")}`;
}

/** Decrypt a stored credential password. Plaintext legacy values pass through. */
export function decryptCredentialSecret(stored: string): string {
  if (!stored || !isEncryptedCredential(stored)) return stored;
  for (const key of encryptionKeys()) {
    const plain = decryptWithKey(stored, key);
    if (plain) return plain;
  }
  return "";
}

function decryptWithKey(stored: string, key: Buffer): string {
  const body = stored.slice(PREFIX.length);
  const [ivB64, dataB64, tagB64] = body.split(".");
  if (!ivB64 || !dataB64 || !tagB64) return "";

  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(ivB64, "base64url")
    );
    decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return "";
  }
}
