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

const API_BASE = "https://api.guerrillamail.com/ajax.php";

type GuerrillaListItem = {
  mail_id?: string | number;
  mail_from?: string;
  mail_subject?: string;
  mail_excerpt?: string;
  mail_timestamp?: string | number;
  mail_read?: string | number;
  mail_date?: string;
  att?: string | number;
};

type GuerrillaAttachment = {
  f?: string;
  t?: string;
  p?: string | number;
  s?: string | number;
};

type GuerrillaMessage = GuerrillaListItem & {
  mail_body?: string;
  mail_recipient?: string;
  content_type?: string;
  att_info?: GuerrillaAttachment[];
  size?: string | number;
};

type GuerrillaSession = {
  email_addr?: string;
  sid_token?: string;
  alias_error?: string;
};

function decodeHtml(value: string): string {
  return value
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function parseFrom(value: string | undefined): MailAddress {
  const raw = decodeHtml(value ?? "").trim();
  const match = raw.match(/^(.*)<([^>]+)>$/);
  if (match) {
    return { name: match[1].trim().replace(/^"|"$/g, ""), address: match[2].trim() };
  }
  return { name: "", address: raw };
}

function toIsoTime(timestamp: string | number | undefined, fallbackDate?: string): string {
  const numeric = Number(timestamp);
  if (Number.isFinite(numeric) && numeric > 0) {
    return new Date(numeric * 1000).toISOString();
  }
  if (fallbackDate) {
    const parsed = new Date(fallbackDate);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }
  return new Date().toISOString();
}

function looksLikeHtml(body: string, contentType?: string): boolean {
  if (contentType?.toLowerCase().includes("html")) {
    return true;
  }
  return /<\/?[a-z][\s\S]*>/i.test(body);
}

function stripHtml(html: string): string {
  return decodeHtml(html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
}

export class GuerrillaMailProvider implements MailProvider {
  private readonly limiter = new RateLimiter();
  private sidToken = "";
  private currentAddress = "";

  async getDomains(): Promise<MailDomain[]> {
    const session = await this.call<GuerrillaSession>({
      f: "get_email_address",
      lang: "en",
    });
    this.rememberSession(session);
    const domain = this.currentAddress.split("@")[1];
    if (!domain) {
      throw new MailError("Guerrilla Mail did not return an email domain.", 500);
    }
    return [{ id: domain, domain, isActive: true }];
  }

  async createAccount(input: CreateAccountInput): Promise<MailAccount> {
    if (!this.sidToken) {
      await this.getDomains();
    }
    const local = input.address.split("@")[0] ?? "";
    const session = await this.call<GuerrillaSession>({
      f: "set_email_user",
      email_user: local,
      lang: "en",
      sid_token: this.sidToken,
    });
    if (session.alias_error) {
      throw new MailError(session.alias_error, 422, "INVALID");
    }
    this.rememberSession(session);
    if (!this.currentAddress) {
      throw new MailError("Guerrilla Mail did not return a new address.", 500);
    }
    return { id: this.currentAddress, address: this.currentAddress };
  }

  async getToken(input: TokenInput): Promise<MailToken> {
    void input;
    if (!this.sidToken) {
      throw new MailError("Mailbox session was not created.", 500);
    }
    return { id: this.sidToken, token: this.sidToken };
  }

  async deleteAccount(accountId: string, token: string): Promise<void> {
    await this.call<unknown>({
      f: "forget_me",
      email_addr: accountId,
      sid_token: token,
    });
  }

  async listMessages(token: string): Promise<MailMessageSummary[]> {
    const payload = await this.call<{ list?: GuerrillaListItem[] }>({
      f: "get_email_list",
      offset: "0",
      sid_token: token,
    });

    return (payload.list ?? [])
      .filter((item) => item.mail_id !== undefined && item.mail_id !== null)
      .map((item) => ({
        id: String(item.mail_id),
        from: parseFrom(item.mail_from),
        subject: decodeHtml(item.mail_subject ?? "").trim() || "(No subject)",
        intro: decodeHtml(item.mail_excerpt ?? "").replace(/\s+/g, " ").trim(),
        seen: String(item.mail_read) === "1",
        hasAttachments: Number(item.att) > 0,
        createdAt: toIsoTime(item.mail_timestamp, item.mail_date),
      }));
  }

  async getMessage(messageId: string, token: string): Promise<MailMessage> {
    const payload = await this.call<GuerrillaMessage>({
      f: "fetch_email",
      email_id: messageId,
      sid_token: token,
    });

    const body = payload.mail_body ?? "";
    const html = looksLikeHtml(body, payload.content_type) ? body : "";
    const text = html ? stripHtml(body) : body;
    const attachments: MailAttachment[] = (payload.att_info ?? []).map((item, index) => ({
      id: String(item.p ?? index),
      filename: item.f?.trim() || `attachment-${index + 1}`,
      contentType: item.t || "application/octet-stream",
      size: Number(item.s) || 0,
    }));

    return {
      id: String(payload.mail_id ?? messageId),
      from: parseFrom(payload.mail_from),
      to: payload.mail_recipient
        ? [{ name: "", address: payload.mail_recipient }]
        : [],
      subject: decodeHtml(payload.mail_subject ?? "").trim() || "(No subject)",
      text,
      html,
      seen: true,
      hasAttachments: attachments.length > 0 || Number(payload.att) > 0,
      attachments,
      createdAt: toIsoTime(payload.mail_timestamp, payload.mail_date),
    };
  }

  async markMessageSeen(messageId: string, token: string): Promise<void> {
    await this.getMessage(messageId, token);
  }

  async deleteMessage(messageId: string, token: string): Promise<void> {
    await this.call<unknown>(
      {
        f: "del_email",
        sid_token: token,
      },
      { "email_ids[]": messageId },
    );
  }

  async downloadAttachment(
    messageId: string,
    attachmentId: string,
    token: string,
  ): Promise<Blob> {
    await this.limiter.acquire();
    const url = new URL(API_BASE);
    url.searchParams.set("f", "fetch_attachment");
    url.searchParams.set("email_id", messageId);
    url.searchParams.set("part_id", attachmentId);
    url.searchParams.set("sid_token", token);
    url.searchParams.set("ip", "127.0.0.1");
    url.searchParams.set("agent", "LazathTempEmail");

    const response = await fetch(url.toString());
    if (!response.ok) {
      throw new MailError("Could not download that attachment.", response.status);
    }
    return response.blob();
  }

  private rememberSession(session: GuerrillaSession): void {
    if (session.sid_token) {
      this.sidToken = session.sid_token;
    }
    if (session.email_addr) {
      this.currentAddress = session.email_addr;
    }
  }

  private async call<T>(
    params: Record<string, string>,
    extra?: Record<string, string>,
  ): Promise<T> {
    await this.limiter.acquire();
    const url = new URL(API_BASE);
    url.searchParams.set("ip", "127.0.0.1");
    url.searchParams.set("agent", "LazathTempEmail");
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }
    if (extra) {
      for (const [key, value] of Object.entries(extra)) {
        url.searchParams.append(key, value);
      }
    }

    let response: Response;
    try {
      response = await fetch(url.toString());
    } catch {
      throw new MailError(
        "Could not reach the mail service. Check your internet connection and try again.",
        0,
        "NETWORK",
      );
    }

    if (response.status === 429) {
      throw new MailError("The mail service asked us to slow down. Please wait a moment.", 429, "RATE_LIMIT");
    }
    if (!response.ok) {
      throw new MailError(`Mail request failed (${response.status}).`, response.status);
    }

    const text = await response.text();
    if (!text) {
      return {} as T;
    }
    try {
      return JSON.parse(text) as T;
    } catch {
      if (text === "true") {
        return true as T;
      }
      throw new MailError("The mail service returned an unreadable response.", response.status);
    }
  }
}
