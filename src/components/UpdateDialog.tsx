import { Button, Dialog, Link } from "@gabrioliv/dossier";
import { pending, type Release } from "../release";

const REPO = "https://github.com/GabriOliv/wordgenerator";

type Props = {
  open: boolean;
  current: string;
  release: Release;
  onClose: () => void;
  onUpdate: () => void;
  // While the worker switches: the Update button shows a spinner and ignores clicks.
  busy: boolean;
};

// ## What changed since the locked version, and the choice to switch
// Only the list scrolls; the audit note and the buttons stay in view under it (MOD-04).
export function UpdateDialog({ open, current, release, onClose, onUpdate, busy }: Props) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Update to v${release.version}`}
      description={`You are on v${current}. The page stays on this version until you update.`}
      className="update"
      actions={
        <>
          <p className="ds-t-body update-audit">
            The code of every version can be audited in the original repository:{" "}
            <Link href={REPO} target="_blank" rel="noopener noreferrer">
              github.com/GabriOliv/wordgenerator
            </Link>
          </p>
          <Button onClick={onClose}>Not now</Button>
          <Button variant="solid" onClick={onUpdate} loading={busy}>
            Update to v{release.version}
          </Button>
        </>
      }
    >
      {/* Focusable so a keyboard can scroll it: it holds no control of its own. */}
      <div className="update-changes" tabIndex={0} role="group" aria-label="What changed">
        {pending(current, release).map((change) => (
          <section key={change.version}>
            <h3 className="ds-t-label update-head">v{change.version}</h3>
            <ul>
              {change.notes.map((note, i) => (
                <li key={i}>{note}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
