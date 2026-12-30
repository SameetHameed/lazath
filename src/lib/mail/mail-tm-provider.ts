import { MailError } from "./errors";
import { RateLimiter } from "./rate-limiter";
import type {
  CreateAccountInput,
  MailAccount,
  MailAddress,
  MailAttachment,
  MailDomain,
  MailMessage,
  MailMessageSummary,
  MailProvider,
  MailToken,
  TokenInput,
} from "./types";

const API_BASE = "https://api.mail.tm";
const MAX_RETRIES = 4;

type HydraCollection<T> = {
  "hydra:member"?: T[];
};

type RawAddress = {
  name?: string;
  address?: string;
};

type RawDomain = {
  id?: string;
  domain?: string;
  isActive?: boolean;
};

type RawAccount = {
  id?: string;
  address?: string;
};

type RawToken = {
  id?: string;
  token?: string;
};

type RawMessageSummary = {
  id?: string;
  from?: RawAddress;
  subject?: string;
  intro?: string;
  seen?: boolean;
  hasAttachments?: boolean;
  createdAt?: string;
};

type RawAttachment = {
  id?: string;
  filename?: string;
  contentType?: string;
  size?: number;
};

type RawMessage = RawMessageSummary & {
  to?: RawAddress[];
  text?: string;
  html?: string[] | string;
  attachments?: RawAttachment[];
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function asAddress(value: RawAddress | undefined): MailAddress {
  return {
    name: value?.name?.trim() || "",
    address: value?.address?.trim() || "",
  };
}

function asCollection<T>(payload: unknown): T[] {
  if (Array.isArray(payload)) {
    return payload as T[];
  }
  if (payload && typeof payload === "object") {
    const members = (payload as HydraCollection<T>)["hydra:member"];
    if (Array.isArray(members)) {
      return members;
    }
  }
  return [];
}

function htmlToString(html: string[] | string | undefined): string {
  if (Array.isArray(html)) {
    return html.join("");
  }
  return html ?? "";
}

function readErrorDetail(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== "object") {
    return fallback;
  }
  const record = payload as Record<string, unknown>;
  const detail = record.detail ?? record["hydra:description"] ?? record.message;
  return typeof detail === "string" && detail.trim() ? detail : fallback;
}

export class MailTmProvider implements MailProvider {
  private readonly limiter = new RateLimiter();

  async getDomains(): Promise<MailDomain[]> {
    const payload = await this.requestJson<unknown>("/domains", {
      method: "GET",
      headers: { Accept: "application/ld+json" },
    });

    return asCollection<RawDomain>(payload)
      .filter((item) => item.domain)
      .map((item) => ({
        id: item.id ?? item.domain ?? "",
        domain: item.domain ?? "",
        isActive: item.isActive !== false,
      }));
  }

  async createAccount(input: CreateAccountInput): Promise<MailAccount> {
    const payload = await this.requestJson<RawAccount>("/accounts", {
      method: "POST",
      headers: {
        Accept: "application/ld+json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        address: input.address,
        password: input.password,
      }),
    });

    if (!payload.id || !payload.address) {
      throw new MailError("Mail.tm did not return a new account.", 500);
    }

    return { id: payload.id, address: payload.address };
  }

  async getToken(input: TokenInput): Promise<MailToken> {
    const payload = await this.requestJson<RawToken>("/token", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        address: input.address,
        password: input.password,
      }),
    });

    if (!payload.token) {
      throw new MailError("Mail.tm did not return a login token.", 500);
    }

    return { id: payload.id ?? "", token: payload.token };
  }

  async deleteAccount(accountId: string, token: string): Promise<void> {
    await this.requestVoid(`/accounts/${encodeURIComponent(accountId)}`, {
      method: "DELETE",
      headers: {
        Accept: "application/ld+json",
        Authorization: `Bearer ${token}`,
      },
    });
  }

  async listMessages(token: string): Promise<MailMessageSummary[]> {
    const payload = await this.requestJson<unknown>("/messages?page=1", {
      method: "GET",
      headers: {
        Accept: "application/ld+json",
        Authorization: `Bearer ${token}`,
      },
    });

    return asCollection<RawMessageSummary>(payload)
      .filter((item) => item.id)
      .map((item) => ({
        id: item.id ?? "",
        from: asAddress(item.from),
        subject: item.subject?.trim() || "(No subject)",
        intro: item.intro ?? "",
        seen: Boolean(item.seen),
        hasAttachments: Boolean(item.hasAttachments),
        createdAt: item.createdAt ?? "",
      }));
  }

  async getMessage(messageId: string, token: string): Promise<MailMessage> {
    const payload = await this.requestJson<RawMessage>(
      `/messages/${encodeURIComponent(messageId)}`,
      {
        method: "GET",
        headers: {
          Accept: "application/ld+json",
          Authorization: `Bearer ${token}`,
        },
      },
    );

    const attachments: MailAttachment[] = (payload.attachments ?? [])
      .filter((item) => item.id)
      .map((item) => ({
        id: item.id ?? "",
        filename: item.filename?.trim() || "attachment",
        contentType: item.contentType ?? "application/octet-stream",
        size: item.size ?? 0,
      }));

    return {
      id: payload.id ?? messageId,
      from: asAddress(payload.from),
      to: (payload.to ?? []).map(asAddress),
      subject: payload.subject?.trim() || "(No subject)",
      text: payload.text ?? "",
      html: htmlToString(payload.html),
      seen: Boolean(payload.seen),
      hasAttachments: Boolean(payload.hasAttachments) || attachments.length > 0,
      attachments,
      createdAt: payload.createdAt ?? "",
    };
  }

  async markMessageSeen(messageId: string, token: string): Promise<void> {
    await this.requestJson<unknown>(
      `/messages/${encodeURIComponent(messageId)}`,
      {
        method: "PATCH",
        headers: {
          Accept: "application/ld+json",
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/merge-patch+json",
        },
        body: JSON.stringify({ seen: true }),
      },
    );
  }

  async deleteMessage(messageId: string, token: string): Promise<void> {
    await this.requestVoid(`/messages/${encodeURIComponent(messageId)}`, {
      method: "DELETE",
      headers: {
        Accept: "application/ld+json",
        Authorization: `Bearer ${token}`,
      },
    });
  }

  async downloadAttachment(
    messageId: string,
    attachmentId: string,
    token: string,
  ): Promise<Blob> {
    const response = await this.request(
      `/messages/${encodeURIComponent(messageId)}/attachment/${encodeURIComponent(attachmentId)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    );
    return response.blob();
  }

  private async requestJson<T>(path: string, init: RequestInit): Promise<T> {
    const response = await this.request(path, init);
    if (response.status === 204) {
      return {} as T;
    }
    const text = await response.text();
    if (!text) {
      return {} as T;
    }
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new MailError("Mail.tm returned an unreadable response.", response.status);
    }
  }

  private async requestVoid(path: string, init: RequestInit): Promise<void> {
    await this.request(path, init);
  }

  private async request(path: string, init: RequestInit): Promise<Response> {
    let lastError: unknown;

    for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
      await this.limiter.acquire();

      let response: Response;
      try {
        response = await fetch(`${API_BASE}${path}`, init);
      } catch (error) {
        lastError = error;
        if (attempt < MAX_RETRIES - 1) {
          await sleep(1000);
          continue;
        }
        throw new MailError(
          "This browser could not read Mail.tm's reply. Mail.tm currently allows browser access only from the mail.tm website, so a localhost page is blocked.",
          0,
          "NETWORK",
        );
      }

      if (response.status === 429) {
        lastError = new MailError(
          "Mail.tm asked us to slow down. Retrying in a moment.",
          429,
          "RATE_LIMIT",
        );
        await sleep(1000);
        continue;
      }

      if (response.status >= 200 && response.status <= 204) {
        return response;
      }

      let detail = `Mail.tm request failed (${response.status}).`;
      try {
        const payload = await response.clone().json();
        detail = readErrorDetail(payload, detail);
      } catch {
        // Keep the fallback message when the body is not JSON.
      }

      if (response.status === 401) {
        throw new MailError("This mailbox session expired. Refresh the page to get a new address.", 401, "UNAUTHORIZED");
      }
      if (response.status === 404) {
        throw new MailError("That mailbox or message was not found.", 404, "NOT_FOUND");
      }
      if (response.status === 422) {
        throw new MailError(detail, 422, "INVALID");
      }

      throw new MailError(detail, response.status);
    }

    if (lastError instanceof MailError) {
      throw lastError;
    }
    throw new MailError(
      "Mail.tm is busy right now. Please wait a few seconds and try again.",
      429,
      "RATE_LIMIT",
    );
  }
}
