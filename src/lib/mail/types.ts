export type MailAddress = {
  name: string;
  address: string;
};

export type MailDomain = {
  id: string;
  domain: string;
  isActive: boolean;
};

export type MailAccount = {
  id: string;
  address: string;
};

export type MailToken = {
  id: string;
  token: string;
};

export type MailMessageSummary = {
  id: string;
  from: MailAddress;
  subject: string;
  intro: string;
  seen: boolean;
  hasAttachments: boolean;
  createdAt: string;
};

export type MailAttachment = {
  id: string;
  filename: string;
  contentType: string;
  size: number;
};

export type MailMessage = {
  id: string;
  from: MailAddress;
  to: MailAddress[];
  subject: string;
  text: string;
  html: string;
  seen: boolean;
  hasAttachments: boolean;
  attachments: MailAttachment[];
  createdAt: string;
};

export type CreateAccountInput = {
  address: string;
  password: string;
};

export type TokenInput = {
  address: string;
  password: string;
};

export interface MailProvider {
  getDomains(): Promise<MailDomain[]>;
  createAccount(input: CreateAccountInput): Promise<MailAccount>;
  getToken(input: TokenInput): Promise<MailToken>;
  deleteAccount(accountId: string, token: string): Promise<void>;
  listMessages(token: string): Promise<MailMessageSummary[]>;
  getMessage(messageId: string, token: string): Promise<MailMessage>;
  markMessageSeen(messageId: string, token: string): Promise<void>;
  deleteMessage(messageId: string, token: string): Promise<void>;
  downloadAttachment(
    messageId: string,
    attachmentId: string,
    token: string,
  ): Promise<Blob>;
}
