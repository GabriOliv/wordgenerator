// # Clipboard

// ## The only place that writes to the clipboard: rolling back to the old textarea copy
//    means reverting this function alone. Returns true when the copy worked.
export async function clipBoard(text: string): Promise<boolean> {
  if (text === "") return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // The old textarea copy needs focus: take it, then hand it back to the button that asked.
    const previous = document.activeElement as HTMLElement | null;
    const temporary = document.createElement("textarea");
    temporary.value = text;
    temporary.readOnly = true;
    temporary.setAttribute("aria-hidden", "true");
    temporary.style.cssText = "position:fixed;top:0;left:-9999px";
    // Whatever execCommand does, the textarea with the password leaves the page and focus goes back.
    try {
      document.body.appendChild(temporary);
      temporary.select();
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      temporary.remove();
      previous?.focus({ preventScroll: true });
    }
  }
}
