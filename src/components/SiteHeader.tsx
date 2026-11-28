import { useEffect, useState } from "react";
import { Accordion, Button, DataHeader, Link, Switch } from "@gabrioliv/dossier";
import { HowItWorks } from "./HowItWorks";
import { VersionBadge } from "./VersionBadge";
import { currentTheme, followSystem, setTheme, type Theme } from "../theme";

const LINKS = [
  { href: "https://github.com/GabriOliv", text: "GitHub profile" },
  { href: "https://github.com/GabriOliv/wordgenerator", text: "Project repository" },
  { href: "https://gabrioliv.github.io/dossier/", text: "Dossier design system" },
  { href: "https://pages.github.com/", text: "GitHub Pages" },
];

// ## About: what the page does, the How it works popup, and the links
const about = (onHowTo: () => void) => (
  <div className="about">
    <p>
      Your keyword goes through SHA-256 and SHA-512 inside this browser. The same keyword, version and mode give the
      same password on any device, every time, so there is nothing to save. Nothing is stored or sent: there is no
      account and no server.
    </p>
    <p>
      The only things saved on your device are your theme and the version you accepted. A new version waits until you
      read what changed and confirm it.
    </p>
    <p>
      Version 1 to 15 puts that number in front of the keyword, so one keyword gives sixteen passwords. Alphanumeric +
      symbols turns each byte into a letter, a digit or a symbol.
    </p>
    <div>
      <Button onClick={onHowTo}>How it works</Button>
    </div>
    <ul className="about-links">
      {LINKS.map(({ href, text }) => (
        <li key={href}>
          <Link href={href} target="_blank" rel="noopener noreferrer">
            {text}
          </Link>
        </li>
      ))}
    </ul>
  </div>
);

// ## Title band with the one-line promise, then the About that opens in place and the theme switch
export function SiteHeader() {
  const [theme, setThemeState] = useState<Theme>(currentTheme);
  const [howTo, setHowTo] = useState(false);
  useEffect(() => followSystem(setThemeState), []);
  const flip = (dark: boolean) => {
    const next = dark ? "void" : "paper";
    setTheme(next);
    setThemeState(next);
  };
  return (
    <>
      {/* One banner landmark holds the band, About and the theme switch; the band's own <header> steps back to role none. */}
      <div className="site-header" role="banner">
        <DataHeader
          role="none"
          title="Password Generator"
          meta="Same keyword, version and mode, same password. Nothing stored or sent."
        />
        <div className="site-bar">
          <Accordion className="site-about" items={[{ title: "About", content: about(() => setHowTo(true)) }]} />
          <div className="site-tools">
            <VersionBadge />
            <Switch
              id="theme"
              label="Dark theme"
              checked={theme === "void"}
              onChange={(e) => flip(e.target.checked)}
              className="site-theme"
            />
          </div>
        </div>
      </div>
      <HowItWorks open={howTo} onClose={() => setHowTo(false)} />
    </>
  );
}
