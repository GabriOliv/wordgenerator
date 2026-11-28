import { TextField } from "@gabrioliv/dossier";
import { slice } from "../generator";
import { CopyButton } from "./CopyButton";

const SIZES = [5, 10, 15, 20, 25];
const cutLabel = (size: number) => `${String(size).padStart(2, "0")}x`;
const ROWS = [
  { pos: "first", name: "First" },
  { pos: "last", name: "Last" },
] as const;

type Props = {
  index: string;
  hash: "256" | "512";
  value: string;
  // Version and mode the value was derived with.
  version: number;
  symbols: boolean;
  // Output shown as text instead of masked.
  shown: boolean;
  // Shown while the value is empty: why it is empty.
  placeholder: string;
  onResult: (ok: boolean) => void;
};

// ## One output reading: the masked field, Copy, and the First/Last cut ruler; its head reads length, mode and version
export function OutputBlock({ index, hash, value, version, symbols, shown, placeholder, onResult }: Props) {
  const title = `sec-sha${hash}`;
  return (
    <section className="sheet-section" aria-labelledby={title} data-empty={value === "" ? "" : undefined}>
      <h2 id={title} className="ds-t-label sheet-head">
        <span className="sheet-idx">{index}</span> SHA-{hash}
      </h2>
      {/* Length, mode and version of the reading: nothing here tells the password. */}
      {value === "" ? null : (
        <p className="ds-t-label reading-meta">
          {value.length} CHARS · {symbols ? "SYMBOLS" : "HEX"} · V{version}
        </p>
      )}
      <div className="reading-row">
        <TextField
          id={`output_password_${hash}`}
          label="Output"
          aria-label={`Hash SHA-${hash} Output Field`}
          type={shown ? "text" : "password"}
          value={value}
          readOnly
          placeholder={placeholder}
          className="reading-field"
        />
        <CopyButton label={`Copy Hash SHA ${hash} all characters`} text={() => value} onResult={onResult}>
          Copy
        </CopyButton>
      </div>
      <div className="ruler">
        {ROWS.map((row) => (
          <div className="ruler-row" key={row.pos}>
            <span className="ds-t-label ruler-label">{row.name}</span>
            {SIZES.map((size) => (
              // The name holds the visible "05x" (WCAG 2.5.3): a voice user says what they see.
              <CopyButton
                key={size}
                label={`Copy SHA-${hash} ${row.name} ${cutLabel(size)}`}
                text={() => slice(value, size, row.pos)}
                onResult={onResult}
                className="ruler-cell"
              >
                <span>{cutLabel(size)}</span>
              </CopyButton>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
