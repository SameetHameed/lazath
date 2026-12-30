import { GuerrillaMailProvider } from "./guerrilla-provider";
import type { MailProvider } from "./types";

export type {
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

export { MailError, toUserMessage } from "./errors";
export { MailTmProvider } from "./mail-tm-provider";
export { GuerrillaMailProvider } from "./guerrilla-provider";

export const mailProvider: MailProvider = new GuerrillaMailProvider();
