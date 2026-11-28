import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, Icon, toast } from "@gabrioliv/dossier";
import { clipBoard } from "../clipboard";

export type CopyResult = "idle" | "ok" | "fail";

// ## Result of the last copy, back to idle 1500 ms after it
export function useCopyFeedback(): [CopyResult, (ok: boolean) => void] {
  const [result, setResult] = useState<CopyResult>("idle");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const show = (ok: boolean) => {
    setResult(ok ? "ok" : "fail");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setResult("idle"), 1500);
  };
  return [result, show];
}

const ICON = { idle: "copy", ok: "check", fail: "error" } as const;

// ## One toast at a time: a new copy or clear replaces the toast of the last one
let lastToast: string | null = null;
export function notify(options: Parameters<typeof toast>[0]) {
  if (lastToast) toast.dismiss(lastToast);
  lastToast = toast(options);
}

function toastCopy(ok: boolean, length: number) {
  notify(
    ok
      ? { title: `Copied ${length} ${length === 1 ? "character" : "characters"}` }
      : { title: "Copy failed", tone: "error" },
  );
}

type Props = {
  label: string;
  // Text to copy; an empty text copies nothing and gives no feedback.
  text: () => string;
  onResult: (ok: boolean) => void;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
};

// ## A copy button: the icon shows copy, then check or error for 1500 ms, and a toast says how much was copied
export function CopyButton({ label, text, onResult, disabled, className, children }: Props) {
  const [result, show] = useCopyFeedback();
  const copy = async () => {
    const value = text();
    if (value === "") return;
    const ok = await clipBoard(value);
    show(ok);
    onResult(ok);
    toastCopy(ok, value.length);
  };
  const icon = ICON[result];
  return (
    <Button
      aria-label={label}
      className={className ? `copy-btn ${className}` : "copy-btn"}
      data-result={result}
      disabled={disabled}
      onClick={copy}
    >
      <Icon name={icon} data-icon={icon} />
      {children}
    </Button>
  );
}
