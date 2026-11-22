import { AIError } from "firebase/ai";

export interface ErrorSummary {
  name: string;
  code?: string;
  message: string;
  httpStatus?: number;
}

export function describeError(e: unknown): ErrorSummary {
  if (e instanceof AIError) {
    return { name: e.name, code: e.code, message: e.message, httpStatus: e.customErrorData?.status };
  }
  if (e instanceof Error) return { name: e.name, message: e.message, code: (e as { code?: string }).code };
  return { name: "Unknown", message: String(e) };
}

// One plain clause for the chat.
export function plainError(e: unknown): string {
  const d = describeError(e);
  if (!navigator.onLine) return "you're offline and this computer's model isn't ready";
  if (d.httpStatus === 429 || /quota|429/i.test(d.message)) return "the cloud model's free limit is used up for now";
  if (d.httpStatus === 401 || d.httpStatus === 403) return "the app couldn't prove it's this app (App Check)";
  if (/on.?device|not available|unavailable/i.test(d.message)) return "this computer's model isn't ready";
  return "the model didn't answer";
}
