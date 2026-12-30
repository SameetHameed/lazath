import { MailError, mailProvider } from "@/lib/mail";
import type { MailAccount } from "@/lib/mail";

const ACCOUNT_ID_KEY = "lazath.mail.accountId";
const TOKEN_KEY = "lazath.mail.token";

export type MailboxSession = {
  account: MailAccount;
  token: string;
  password: string;
};

let currentSession: MailboxSession | null = null;
let bootPromise: Promise<MailboxSession> | null = null;

function randomString(length: number): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

function readStoredAccount(): { id: string; token: string } | null {
  if (typeof window === "undefined") {
    return null;
  }
  const id = sessionStorage.getItem(ACCOUNT_ID_KEY);
  const token = sessionStorage.getItem(TOKEN_KEY);
  if (!id || !token) {
    return null;
  }
  return { id, token };
}

function storeAccount(id: string, token: string): void {
  sessionStorage.setItem(ACCOUNT_ID_KEY, id);
  sessionStorage.setItem(TOKEN_KEY, token);
}

function clearStoredAccount(): void {
  sessionStorage.removeItem(ACCOUNT_ID_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
}

async function deleteStoredAccount(): Promise<void> {
  const stored = readStoredAccount();
  if (!stored) {
    return;
  }
  try {
    await mailProvider.deleteAccount(stored.id, stored.token);
  } catch (error) {
    if (!(error instanceof MailError) || (error.status !== 401 && error.status !== 404)) {
      throw error;
    }
  } finally {
    clearStoredAccount();
  }
}

async function pickDomain(): Promise<string> {
  const domains = await mailProvider.getDomains();
  const active = domains.find((item) => item.isActive && item.domain);
  if (!active) {
    throw new MailError(
      "No email domain is available right now. Please try again in a few minutes.",
      503,
      "NO_DOMAIN",
    );
  }
  return active.domain;
}

export function normalizeLocalPart(value: string): string {
  return value.trim().toLowerCase();
}

export function validateLocalPart(value: string): string | null {
  const local = normalizeLocalPart(value);
  if (local.length < 3) {
    return "Use at least 3 characters.";
  }
  if (local.length > 32) {
    return "Use 32 characters or fewer.";
  }
  if (!/^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/.test(local)) {
    return "Use letters, numbers, dots, hyphens, or underscores.";
  }
  return null;
}

async function createMailbox(localPart?: string): Promise<MailboxSession> {
  const domain = await pickDomain();
  const local = localPart ? normalizeLocalPart(localPart) : `lz${randomString(10)}`;
  const password = randomString(18);
  const address = `${local}@${domain}`;
  const account = await mailProvider.createAccount({ address, password });
  const auth = await mailProvider.getToken({ address: account.address, password });
  storeAccount(account.id, auth.token);
  return { account, token: auth.token, password };
}

async function bootstrapMailbox(): Promise<MailboxSession> {
  await deleteStoredAccount();
  const session = await createMailbox();
  currentSession = session;
  return session;
}

export function getCurrentSession(): MailboxSession | null {
  return currentSession;
}

export function ensureMailbox(): Promise<MailboxSession> {
  if (currentSession) {
    return Promise.resolve(currentSession);
  }
  if (!bootPromise) {
    bootPromise = bootstrapMailbox().catch((error) => {
      bootPromise = null;
      throw error;
    });
  }
  return bootPromise;
}

export async function replaceMailbox(localPart?: string): Promise<MailboxSession> {
  const previous = currentSession;
  if (previous) {
    try {
      await mailProvider.deleteAccount(previous.account.id, previous.token);
    } catch (error) {
      if (!(error instanceof MailError) || (error.status !== 401 && error.status !== 404)) {
        throw error;
      }
    }
    clearStoredAccount();
    currentSession = null;
  } else {
    await deleteStoredAccount();
  }

  const session = await createMailbox(localPart);
  currentSession = session;
  bootPromise = Promise.resolve(session);
  return session;
}

export async function destroyMailbox(): Promise<void> {
  const previous = currentSession ?? null;
  const stored = readStoredAccount();
  const target = previous
    ? { id: previous.account.id, token: previous.token }
    : stored;

  if (target) {
    try {
      await mailProvider.deleteAccount(target.id, target.token);
    } catch (error) {
      if (!(error instanceof MailError) || (error.status !== 401 && error.status !== 404)) {
        throw error;
      }
    }
  }

  clearStoredAccount();
  currentSession = null;
  bootPromise = null;
}
