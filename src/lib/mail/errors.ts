export class MailError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 0, code = "MAIL_ERROR") {
    super(message);
    this.name = "MailError";
    this.status = status;
    this.code = code;
  }
}

export function toUserMessage(error: unknown): string {
  if (error instanceof MailError) {
    return error.message;
  }
  if (error instanceof TypeError) {
    return "Could not reach the mail service from this browser. Check your internet connection and try again.";
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return "Something went wrong. Please try again.";
}
