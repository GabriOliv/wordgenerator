import type { Page } from "@playwright/test";

// Replaces the clipboard APIs with spies that record every write.
// mode: "ok" (writeText works), "none" (no navigator.clipboard),
//       "reject" (writeText rejects), "fail" (writeText rejects and execCommand returns false),
//       "throw" (writeText rejects and execCommand throws)
export async function spyClipboard(page: Page, mode: "ok" | "none" | "reject" | "fail" | "throw" = "ok") {
  await page.addInitScript((m) => {
    const w = window as any;
    w.__writes = [];
    if (m === "none") {
      Object.defineProperty(navigator, "clipboard", { value: undefined });
    } else {
      navigator.clipboard.writeText = async (text: string) => {
        if (m !== "ok") throw new Error("denied");
        w.__writes.push({ via: "clipboard", text });
      };
    }
    const original = document.execCommand.bind(document);
    document.execCommand = (command: string, ...rest: any[]) => {
      if (command !== "copy") return original(command, ...rest);
      if (m === "fail") return false;
      if (m === "throw") throw new DOMException("copy blocked", "SecurityError");
      w.__writes.push({ via: "execCommand", text: (document.activeElement as HTMLTextAreaElement).value });
      return true;
    };
  }, mode);
}

export const writes = (page: Page) => page.evaluate(() => (window as any).__writes as { via: string; text: string }[]);
