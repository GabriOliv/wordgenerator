import { Dialog } from "@gabrioliv/dossier";
import { BytesDiagram, CutDiagram, HashDiagram, SHA256, SHA512_START, SYMBOLS, SymbolsDiagram, VersionDiagram } from "./HowDiagrams";

const V = ({ k, children }: { k: string; children: string }) => (
  <code className="howto-value" data-value={k}>
    {children}
  </code>
);

type Props = { open: boolean; onClose: () => void };

// ## How a keyword becomes a password, step by step, with the keyword 123
// The steps mount only while open, so each opening draws the diagrams again.
export function HowItWorks({ open, onClose }: Props) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="How it works"
      description="An example with the keyword 123. Every value below is what this page gives for it."
      className="howto"
    >
      {open && (
        <ol className="howto-steps">
          <li>
            <h3 className="ds-t-label howto-head">Version</h3>
            <VersionDiagram />
            <p>
              Version 0 hashes the keyword as typed, <V k="v0">123</V>, and versions 1 to 15 put the number in front, so
              version 3 hashes <V k="v3">3123</V>.
            </p>
          </li>
          <li>
            <h3 className="ds-t-label howto-head">Bytes</h3>
            <BytesDiagram />
            <p>
              Read in Unicode NFC, so an accent typed either way is the same, <V k="bytes">123</V> becomes the UTF-8 bytes{" "}
              <V k="bytes-hex">31 32 33</V>.
            </p>
          </li>
          <li>
            <h3 className="ds-t-label howto-head">Hash</h3>
            <HashDiagram />
            <p>
              SHA-256 turns the bytes into 32 bytes, shown as 64 hex characters, <V k="sha256">{SHA256}</V>, and SHA-512
              gives 64 bytes, 128 hex characters, starting with <V k="sha512-start">{SHA512_START}</V>.
            </p>
          </li>
          <li>
            <h3 className="ds-t-label howto-head">Symbols mode</h3>
            <SymbolsDiagram />
            <p>
              With Alphanumeric + symbols, each byte modulo the size of its class picks one character, the classes taking
              turns: lowercase, uppercase, digit, symbol; so the SHA-256 becomes <V k="symbols">{SYMBOLS}</V>.
            </p>
          </li>
          <li>
            <h3 className="ds-t-label howto-head">Cut</h3>
            <CutDiagram />
            <p>
              First 10 copies the start, <V k="first10">a665a45920</V>, and Last 5 the end, <V k="last5">27ae3</V>.
            </p>
          </li>
        </ol>
      )}
    </Dialog>
  );
}
