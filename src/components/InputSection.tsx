import { useState } from "react";
import { Button, Select, Switch, TextField } from "@gabrioliv/dossier";
import { EyeIcon } from "./EyeIcon";

const VERSIONS = Array.from({ length: 16 }, (_, i) => ({ value: String(i), label: String(i) }));

type Props = {
  keyword: string;
  confirm: string;
  version: string;
  symbols: boolean;
  mismatch: boolean;
  onKeyword: (value: string) => void;
  onConfirm: (value: string) => void;
  onVersion: (value: string) => void;
  onSymbols: (value: boolean) => void;
  onClearKey: () => void;
  onGenerate: () => void;
  onClearAll: () => void;
  // Both outputs shown as text.
  shown: boolean;
  onShown: (shown: boolean) => void;
};

// ## Keyword, confirmation, version, mode and the two main actions
export function InputSection(props: Props) {
  const [visible, setVisible] = useState(false);
  return (
    <section className="sheet-section" aria-labelledby="sec-input">
      <h2 id="sec-input" className="ds-t-label sheet-head">
        <span className="sheet-idx">01</span> Input
      </h2>
      <div className="input-grid">
        <div className="keyword-row">
          <TextField
            id="keyword"
            label="Keyword"
            type={visible ? "text" : "password"}
            value={props.keyword}
            onChange={(e) => props.onKeyword(e.target.value)}
            placeholder="Type your keyword"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            autoFocus
          />
          <Button variant="text" className="eye-btn" aria-label="Show keyword" aria-pressed={visible} onClick={() => setVisible(!visible)}>
            <EyeIcon shown={visible} />
            Show
          </Button>
          <Button aria-label="Clear Keyword Input" onClick={props.onClearKey}>
            Clear key
          </Button>
        </div>
        {/* Standing live region: the mismatch message is announced when it appears. */}
        <div aria-live="polite">
          <TextField
            id="confirm"
            label="Confirm"
            type="password"
            value={props.confirm}
            onChange={(e) => props.onConfirm(e.target.value)}
            placeholder="Repeat the keyword (optional)"
            autoComplete="off"
            error={props.mismatch ? "Keywords do not match" : undefined}
          />
        </div>
        <div className="mode-row">
          <Select
            id="version"
            label="Version"
            options={VERSIONS}
            value={props.version}
            onChange={(e) => props.onVersion(e.target.value)}
          />
          <Switch
            id="symbols"
            label="Alphanumeric + symbols"
            checked={props.symbols}
            onChange={(e) => props.onSymbols(e.target.checked)}
          />
        </div>
        <div className="action-row">
          <Button aria-label="Generate Button" onClick={props.onGenerate}>
            Generate
          </Button>
          <Button className="eye-btn" aria-pressed={props.shown} onClick={() => props.onShown(!props.shown)}>
            <EyeIcon shown={props.shown} />
            Show passwords
          </Button>
          <Button tone="danger" onClick={props.onClearAll}>
            Clear all
          </Button>
        </div>
      </div>
    </section>
  );
}
