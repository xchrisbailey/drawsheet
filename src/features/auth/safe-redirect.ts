function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

/**
 * Validates and normalizes an internal redirect target from query strings.
 * Rejects protocol-relative URLs, backslashes, external origins, and control characters.
 */
export function safeRedirectPath(raw: unknown): string | undefined {
  if (typeof raw !== "string") {
    return undefined;
  }
  const trimmed = raw.trim();
  if (
    trimmed.length === 0 ||
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    hasControlCharacter(trimmed)
  ) {
    return undefined;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed, "https://drawsheet.invalid");
  } catch {
    return undefined;
  }

  if (parsed.origin !== "https://drawsheet.invalid") {
    return undefined;
  }

  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}
