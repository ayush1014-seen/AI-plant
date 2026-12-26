export const ERRORS = {
  NO_FILE: [400, "No image was received. Choose a photo and try again.", false],
  EMPTY_FILE: [400, "This file is empty. Choose a different photo.", false],
  FILE_TOO_LARGE: [413, "This photo is over the size limit. Choose a smaller one.", false],
  UNSUPPORTED_TYPE: [415, "This file is not a JPEG, PNG or WebP image.", false],
  CORRUPT_IMAGE: [422, "This image is damaged and could not be opened. Choose a different photo.", false],
  RATE_LIMITED: [429, "Too many photos in a short time. Wait a minute and try again.", true],
  AI_NOT_CONFIGURED: [503, "The AI service is not set up. Check the server's API key and model settings.", false],
  AI_TIMEOUT: [504, "The AI service took too long to answer. Try again.", true],
  AI_UNAVAILABLE: [502, "The AI service is unavailable right now. Try again shortly.", true],
  AI_INVALID_OUTPUT: [502, "The AI service gave an answer we could not verify, so we are not showing it. Try again.", true],
  AI_REFUSED: [502, "The AI service declined to analyse this photo. Try a different one.", false],
  INTERNAL: [500, "Something went wrong on our side. Try again.", true],
} as const satisfies Record<string, readonly [number, string, boolean]>;

export type ErrorCode = keyof typeof ERRORS;

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly publicMessage: string;
  readonly retryable: boolean;

  /** `detail` is for server logs only; clients see the fixed public message. */
  constructor(code: ErrorCode, detail?: string, options?: ErrorOptions) {
    super(detail ?? code, options);
    this.name = "AppError";
    this.code = code;
    [this.status, this.publicMessage, this.retryable] = ERRORS[code];
  }
}
