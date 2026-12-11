import type { ZodType } from "zod";

export type AppErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "VALIDATION"
  | "NOT_FOUND"
  | "CONFLICT"
  | "TOO_MANY_REQUESTS"
  | "INTERNAL";

export type AppErrorShape = { code: AppErrorCode; message: string; field?: string };

const VALID_CODES = new Set<string>([
  "UNAUTHORIZED",
  "FORBIDDEN",
  "VALIDATION",
  "NOT_FOUND",
  "CONFLICT",
  "TOO_MANY_REQUESTS",
  "INTERNAL",
]);

function isAppErrorShape(value: unknown): value is AppErrorShape {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  if (!("code" in value) || !("message" in value)) {
    return false;
  }
  return (
    typeof value.code === "string" &&
    VALID_CODES.has(value.code) &&
    typeof value.message === "string" &&
    (!("field" in value) || value.field === undefined || typeof value.field === "string")
  );
}

/**
 * Structured error for application boundaries and TanStack Start server functions.
 * Encodes as JSON in `Error.message` so it survives wire serialization.
 */
export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly field?: string;
  readonly userMessage: string;

  constructor(code: AppErrorCode, message: string, field?: string) {
    super(JSON.stringify({ code, message, field } satisfies AppErrorShape));
    this.name = "AppError";
    this.code = code;
    this.field = field;
    this.userMessage = message;
  }

  toJSON(): AppErrorShape {
    return { code: this.code, message: this.userMessage, field: this.field };
  }
}

export function toAppError(error: unknown): AppErrorShape {
  if (error instanceof AppError) {
    return error.toJSON();
  }
  if (error instanceof Error) {
    try {
      const parsed: unknown = JSON.parse(error.message);
      if (isAppErrorShape(parsed)) {
        return { code: parsed.code, message: parsed.message, field: parsed.field };
      }
    } catch {
      // Not a serialized AppError.
    }
  }
  return { code: "INTERNAL", message: "Something went wrong. Try again." };
}

/**
 * Maps a Zod issue path to the field name the forms use. Fee fields are nested
 * so the form can address them inline; every other field targets its top-level name.
 */
export function fieldFromIssuePath(path: ReadonlyArray<PropertyKey>): string | undefined {
  const [head] = path;
  if (head === undefined) {
    return undefined;
  }
  return head === "fee" ? path.map(String).join(".") : String(head);
}

export function zodValidator<T>(schema: ZodType<T>) {
  return (input: unknown): T => {
    const result = schema.safeParse(input);
    if (result.success) {
      return result.data;
    }
    const issue = result.error.issues[0];
    const field = fieldFromIssuePath(issue?.path ?? []);
    throw new AppError("VALIDATION", issue?.message ?? "Invalid input", field);
  };
}
