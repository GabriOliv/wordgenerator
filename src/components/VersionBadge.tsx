import { useEffect, useState } from "react";
import { Button } from "@gabrioliv/dossier";
import { isNewer, type Release } from "../release";
import { applyUpdate, latestRelease, VERSION } from "../update";
import { notify } from "./CopyButton";
import { UpdateDialog } from "./UpdateDialog";

// ## The version this page runs and, when the site publishes a newer one, a quiet button that opens the update dialog
export function VersionBadge() {
  const [release, setRelease] = useState<Release | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    void latestRelease().then((latest) => live && setRelease(latest));
    return () => {
      live = false;
    };
  }, []);
  const newer = release && isNewer(release.version, VERSION) ? release : null;
  // Reloads into the new version once the worker locks it; otherwise stays here and says so (MOD-07).
  const update = async (version: string) => {
    setBusy(true);
    if (await applyUpdate(version)) return location.reload();
    setBusy(false);
    setOpen(false);
    notify({ title: `Update failed. Still on v${VERSION}.`, tone: "error" });
  };
  return (
    <div className="site-version">
      <span className="ds-t-label">v{VERSION}</span>
      {newer ? (
        <>
          <Button variant="text" className="site-update" onClick={() => setOpen(true)}>
            v{newer.version} available
          </Button>
          <UpdateDialog open={open} current={VERSION} release={newer} busy={busy} onClose={() => setOpen(false)} onUpdate={() => void update(newer.version)} />
        </>
      ) : null}
    </div>
  );
}
