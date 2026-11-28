import { useCallback, useEffect, useRef, useState } from "react";
import { ErrorNotice, Toaster } from "@gabrioliv/dossier";
import { available, confirmState, derive } from "./generator";
import { clipBoard } from "./clipboard";
import { notify } from "./components/CopyButton";
import { InputSection } from "./components/InputSection";
import { OutputBlock } from "./components/OutputBlock";
import { CustomCut } from "./components/CustomCut";
import { SiteHeader } from "./components/SiteHeader";

// The version and mode the outputs were derived with, for the readout over each output.
type Outputs = { sha256: string; sha512: string; version: number; symbols: boolean };
const NONE: Outputs = { sha256: "", sha512: "", version: 0, symbols: false };

// Dossier's Toaster opens itself as a popover and throws where the Popover API is missing.
// Without it, toast() calls only queue in memory, and #copy_status with the icon still tell the result.
const popover = typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype;

export function App() {
  const [keyword, setKeyword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [version, setVersion] = useState("0");
  const [symbols, setSymbols] = useState(false);
  const [outputs, setOutputs] = useState<Outputs>(NONE);
  // Both outputs shown as text; never stored, masked again by Clear all.
  const [shown, setShown] = useState(false);
  // The count keys the live region's text, so a repeated "Copied" is a new node and is announced again.
  const [copyStatus, setCopyStatus] = useState({ text: "", count: 0 });
  const mismatch = confirmState(keyword, confirm) === "mismatch";
  // Why the outputs are empty, shown in their place.
  const why = !available() ? "Needs HTTPS" : mismatch ? "Confirm must match the keyword" : "Type a keyword";

  // ## Generate (also runs on every input)
  //    Only the latest call writes the outputs: a slower, older digest is dropped.
  const generation = useRef(0);
  const generate = useCallback(async () => {
    const seq = ++generation.current;
    let out = NONE;
    if (available() && !mismatch && keyword !== "") {
      out = { ...(await derive(keyword, Number(version), symbols)), version: Number(version), symbols };
    }
    if (seq !== generation.current) return;
    // A new object every time, so Generate rewrites the fields even when the values did not change.
    setOutputs({ ...out });
  }, [keyword, mismatch, version, symbols]);

  useEffect(() => {
    void generate();
  }, [generate]);

  const clearKey = () => {
    setKeyword("");
    setConfirm("");
  };

  // Clear all says what it did, including whether the clipboard lost the last copy.
  const clearAll = () => {
    void clipBoard("_").then((ok) =>
      notify(ok ? { title: "Cleared. Clipboard emptied." } : { title: "Cleared. Clipboard not emptied.", tone: "error" }),
    );
    generation.current++;
    setKeyword("");
    setConfirm("");
    setVersion("0");
    setOutputs(NONE);
    setShown(false);
  };

  const copied = (ok: boolean) =>
    setCopyStatus(({ count }) => ({ text: ok ? "Copied" : "Copy failed", count: count + 1 }));

  return (
    <div className="app">
      <SiteHeader />
      <main className="sheet">
        {available() ? null : (
          <ErrorNotice title="Hashing unavailable: open this page over HTTPS." level={2} className="sheet-error" />
        )}
        <div className="sheet-col">
          <InputSection
            keyword={keyword}
            confirm={confirm}
            version={version}
            symbols={symbols}
            mismatch={mismatch}
            onKeyword={setKeyword}
            onConfirm={setConfirm}
            onVersion={setVersion}
            onSymbols={setSymbols}
            onClearKey={clearKey}
            onGenerate={() => void generate()}
            onClearAll={clearAll}
            shown={shown}
            onShown={setShown}
          />
        </div>
        <div className="sheet-col">
          <OutputBlock index="02" hash="256" value={outputs.sha256} version={outputs.version} symbols={outputs.symbols} shown={shown} placeholder={why} onResult={copied} />
          <OutputBlock index="03" hash="512" value={outputs.sha512} version={outputs.version} symbols={outputs.symbols} shown={shown} placeholder={why} onResult={copied} />
          <CustomCut outputs={outputs} onResult={copied} />
        </div>
        <div id="copy_status" className="sr-only" aria-live="polite">
          <span key={copyStatus.count}>{copyStatus.text}</span>
        </div>
      </main>
      {popover ? <Toaster /> : null}
    </div>
  );
}
