import { useState } from "react";
import { RadioGroup, TextField } from "@gabrioliv/dossier";
import { slice } from "../generator";
import { CopyButton } from "./CopyButton";

type Position = "first" | "last";

type Props = {
  outputs: { sha256: string; sha512: string };
  onResult: (ok: boolean) => void;
};

// ## Custom size row: a copy button is disabled when the size does not fit its output
export function CustomCut({ outputs, onResult }: Props) {
  const [size, setSize] = useState("16");
  const [pos, setPos] = useState<Position>("first");
  const n = Number(size);
  const fits = (output: string) => Number.isInteger(n) && n >= 1 && n <= output.length;
  const copies = [
    { hash: "256", output: outputs.sha256 },
    { hash: "512", output: outputs.sha512 },
  ];
  return (
    <section className="sheet-section" aria-labelledby="sec-custom">
      <h2 id="sec-custom" className="ds-t-label sheet-head">
        <span className="sheet-idx">04</span> Custom cut
      </h2>
      <div className="custom">
        <TextField
          id="custom_size"
          label="Custom size"
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          value={size}
          onChange={(e) => setSize(e.target.value)}
          className="custom-size"
        />
        <RadioGroup
          label="Cut from"
          name="custom_pos"
          options={[
            { value: "first", label: "First" },
            { value: "last", label: "Last" },
          ]}
          value={pos}
          onChange={(e) => setPos(e.target.value as Position)}
          className="custom-pos"
        />
        <div className="custom-copies">
          {copies.map(({ hash, output }) => (
            <CopyButton
              key={hash}
              label={`Copy SHA-${hash} custom size`}
              text={() => slice(output, n, pos)}
              onResult={onResult}
              disabled={!fits(output)}
            >
              SHA-{hash}
            </CopyButton>
          ))}
        </div>
      </div>
    </section>
  );
}
