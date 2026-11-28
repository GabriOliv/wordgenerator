import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { CLASSES } from "../generator";

// The worked example for the keyword 123. Fixed text: tests/howto.spec.ts and tests/diagrams.spec.ts check every value.
export const SHA256 = "a665a45920422f9d417e4867efdc4fb8a04a1f3fff1fa07e998e86f7f7a27ae3";
export const SHA512_START = "3c9909afec25354d";
const SHA512_END = "c44c2";
export const SYMBOLS = "kX4&gO7@nW2-fM9%eW1$vF0*xM4-nG2?";
const KINDS = ["lowercase", "uppercase", "digit", "symbol"];
const BYTES = [
  { hex: "a6", dec: 166 },
  { hex: "65", dec: 101 },
  { hex: "a4", dec: 164 },
  { hex: "59", dec: 89 },
].map((b, i) => {
  const chars = CLASSES[i];
  const rest = b.dec % chars.length;
  return { ...b, chars, size: chars.length, rest, char: chars[rest], kind: KINDS[i] };
});

// Drawn for the 236 px text column of a 320 px screen, shown 1:1 so the type stays on the Dossier scale.
const W = 232;

// ## Plays a diagram's drawing once, when it first comes into view
function usePlay() {
  const ref = useRef<SVGSVGElement>(null);
  const [play, setPlay] = useState(false);
  useEffect(() => {
    if (!("IntersectionObserver" in window)) return setPlay(true);
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setPlay(true);
        io.disconnect();
      },
      { threshold: 0.4 },
    );
    io.observe(ref.current!);
    return () => io.disconnect();
  }, []);
  return [ref, play] as const;
}

const at = (ms: number, extra?: CSSProperties) => ({ "--d": `${ms}ms`, ...extra }) as CSSProperties;

// ## A diagram on the Dossier dot grid; until it plays, its animations hold their first frame
function Plate({ name, h, label, children }: { name: string; h: number; label: string; children: ReactNode }) {
  const [ref, play] = usePlay();
  const grid = `dg-grid-${useId().replace(/:/g, "")}`;
  return (
    <svg
      ref={ref}
      className={`howto-figure dg ${play ? "dg-play" : "dg-wait"}`}
      data-diagram={name}
      width={W}
      height={h}
      viewBox={`0 0 ${W} ${h}`}
      role="img"
      aria-label={label}
    >
      <defs>
        <pattern id={grid} width="16" height="16" patternUnits="userSpaceOnUse">
          <circle className="dg-dot" cx="8" cy="8" r=".6" />
        </pattern>
      </defs>
      <rect className="dg-ground" width={W} height={h} fill={`url(#${grid})`} />
      {children}
    </svg>
  );
}

// A square-cornered node with its text centred; `hit` is the step's highlight.
function Node({ x, y, w, h = 24, d, hit, label, children }: { x: number; y: number; w: number; h?: number; d: number; hit?: boolean; label?: boolean; children: ReactNode }) {
  return (
    <g className="dg-in" style={at(d)}>
      <rect className={hit ? "dg-node dg-hit" : "dg-node"} x={x + 0.5} y={y + 0.5} width={w - 1} height={h - 1} />
      <text className={`${label ? "dg-label" : "dg-datum"}${hit ? " dg-signal" : ""}`} x={x + w / 2} y={y + h / 2} textAnchor="middle" dominantBaseline="central">
        {children}
      </text>
    </g>
  );
}

// A 1 px line drawn from its start, then the solid pointer at its end (right or down).
function Arrow({ path, tip, down, d }: { path: string; tip: [number, number]; down?: boolean; d: number }) {
  const [x, y] = tip;
  const ptr = down ? `M${x - 4} ${y - 7}L${x} ${y}L${x + 4} ${y - 7}Z` : `M${x - 7} ${y - 4}L${x} ${y}L${x - 7} ${y + 4}Z`;
  return (
    <g data-arrow="">
      <path className="dg-line dg-draw" d={path} pathLength={1} style={at(d)} />
      <path className="dg-ptr dg-in" d={ptr} style={at(d + 140)} />
    </g>
  );
}

const Label = ({ x, y, anchor, muted, d, children }: { x: number; y: number; anchor?: "middle" | "end"; muted?: boolean; d: number; children: ReactNode }) => (
  <text className={`dg-label dg-in${muted ? " dg-muted" : ""}`} x={x} y={y} textAnchor={anchor} style={at(d)}>
    {children}
  </text>
);

// ## Step 1: version 0 hashes 123; version 3 puts its number in front
export function VersionDiagram() {
  return (
    <Plate name="version" h={78} label="Version 0 hashes 123. Version 3 puts 3 in front: 3 and 123 give 3123.">
      <Label x={54} y={11} muted d={0}>Keyword</Label>
      <Label x={164} y={11} muted d={0}>Input</Label>
      <Label x={0} y={34} d={0}>V0</Label>
      <Node x={54} y={18} w={44} d={0}>123</Node>
      <Arrow path="M104 30.5H157" tip={[158, 30.5]} d={80} />
      <Node x={164} y={18} w={68} d={220}>123</Node>
      <Label x={0} y={68} d={40}>V3</Label>
      <Node x={20} y={52} w={20} d={40} hit>3</Node>
      <text className="dg-datum dg-in" x={47} y={64} textAnchor="middle" dominantBaseline="central" style={at(40)}>+</text>
      <Node x={54} y={52} w={44} d={60}>123</Node>
      <Arrow path="M104 64.5H157" tip={[158, 64.5]} d={140} />
      <Node x={164} y={52} w={68} d={280}>
        <tspan className="dg-signal">3</tspan>123
      </Node>
    </Plate>
  );
}

// ## Step 2: each character of 123 to its UTF-8 byte
export function BytesDiagram() {
  const cols = [64, 120, 176];
  return (
    <Plate name="bytes" h={80} label="1, 2 and 3 become the UTF-8 bytes 31, 32 and 33.">
      <Label x={0} y={16} muted d={0}>Text</Label>
      <Label x={0} y={72} muted d={0}>UTF-8</Label>
      {"123".split("").map((c, i) => {
        const x = cols[i];
        const mid = x + 18;
        return (
          <g key={c} data-pair={`${c} ${c.charCodeAt(0).toString(16)}`}>
            <Node x={x} y={0} w={36} d={i * 50}>{c}</Node>
            <Arrow path={`M${mid + 0.5} 24V49`} tip={[mid + 0.5, 56]} down d={120 + i * 50} />
            <Node x={x} y={56} w={36} d={260 + i * 50} hit>
              {c.charCodeAt(0).toString(16)}
            </Node>
          </g>
        );
      })}
    </Plate>
  );
}

// ## Step 3: the bytes go into SHA-256 and SHA-512
export function HashDiagram() {
  const rows = [
    { algo: "SHA-256", y: 36, start: SHA256.slice(0, 6), end: SHA256.slice(-5), size: "32 bytes · 64 hex" },
    { algo: "SHA-512", y: 82, start: SHA512_START.slice(0, 6), end: SHA512_END, size: "64 bytes · 128 hex" },
  ];
  return (
    <Plate
      name="hash"
      h={122}
      label={`The bytes 31 32 33 go into SHA-256, which gives 32 bytes, 64 hex characters from ${rows[0].start} to ${rows[0].end}, and into SHA-512, which gives 64 bytes, 128 hex characters from ${rows[1].start} to ${rows[1].end}.`}
    >
      <Node x={0} y={0} w={72} d={0}>31 32 33</Node>
      {rows.map((r, i) => {
        const mid = r.y + 11;
        return (
          <g key={r.algo} data-digest={r.algo}>
            <Arrow path={`M20.5 24V${mid + 0.5}H45`} tip={[52, mid + 0.5]} d={60 + i * 60} />
            <Node x={52} y={r.y} w={68} h={22} d={200 + i * 60} label>
              {r.algo}
            </Node>
            <Arrow path={`M120 ${mid + 0.5}H131`} tip={[132, mid + 0.5]} d={280 + i * 60} />
            <text className="dg-datum dg-signal dg-in" x={136} y={mid} dominantBaseline="central" style={at(340 + i * 60)} data-ends="">
              {r.start}…{r.end}
            </text>
            <Label x={52} y={r.y + 36} muted d={380 + i * 60}>
              {r.size}
            </Label>
          </g>
        );
      })}
    </Plate>
  );
}

// ## Step 4: each byte, modulo its class size, picks one character of the class
export function SymbolsDiagram() {
  const cell = 8.8;
  return (
    <Plate
      name="symbols"
      h={172}
      label={BYTES.map((b) => `${b.hex} = ${b.dec}, ${b.dec} mod ${b.size} = ${b.rest}: ${b.kind} ${b.char}.`).join(" ")}
    >
      {BYTES.map((b, i) => {
        const top = i * 46;
        const d = i * 40;
        return (
          <g key={b.hex} data-byte={b.hex}>
            <text className="dg-label dg-in" x={0} y={top + 11} style={at(d)} data-sum="">
              {`${b.hex} = ${b.dec} · ${b.dec} mod ${b.size} = ${b.rest}`}
            </text>
            <g className="dg-in" style={at(d + 30)}>
              <rect className="dg-node" x={0.5} y={top + 16.5} width={b.size * cell - 1} height={15} />
            </g>
            <rect
              className="dg-hit dg-scan"
              data-hit=""
              x={b.rest * cell + 0.5}
              y={top + 16.5}
              width={cell - 1}
              height={15}
              style={at(d + 100, { "--from": `${-b.rest * cell}px`, animationTimingFunction: `steps(${Math.max(b.rest + 1, 2)}, jump-none)` } as CSSProperties)}
            />
            <g className="dg-in" style={at(d + 30)} data-chars="">
              {b.chars.split("").map((c, k) => (
                <text
                  key={c}
                  className={k === b.rest ? "dg-glyph dg-signal dg-mark" : "dg-glyph dg-muted"}
                  x={k * cell + cell / 2}
                  y={top + 24}
                  textAnchor="middle"
                  dominantBaseline="central"
                  style={k === b.rest ? at(d + 400) : undefined}
                >
                  {c}
                </text>
              ))}
            </g>
          </g>
        );
      })}
    </Plate>
  );
}

// ## Step 5: First 10 and Last 5 of the 64 hex characters
export function CutDiagram() {
  const cell = W / 64;
  const first = SHA256.slice(0, 10);
  const last = SHA256.slice(-5);
  const cells = (from: number, to: number, on: boolean) =>
    Array.from({ length: to - from }, (_, k) => (
      <rect key={from + k} className={on ? "dg-cell dg-on" : "dg-cell"} data-cell={from + k} x={(from + k) * cell} y={22} width={cell - 1} height={14} />
    ));
  const tick = (x1: number, x2: number) => `M${x1 + 0.5} 13V19M${x1 + 0.5} 16.5H${x2 - 0.5}M${x2 - 0.5} 13V19`;
  return (
    <Plate name="cut" h={60} label={`Of the 64 hex characters, First 10 copies ${first} and Last 5 copies ${last}.`}>
      <Label x={0} y={11} d={0}>First 10</Label>
      <Label x={W} y={11} anchor="end" d={0}>Last 5</Label>
      <g className="dg-in" style={at(0)}>
        {cells(10, 59, false)}
      </g>
      <g className="dg-grow" style={at(100)}>
        {cells(0, 10, true)}
      </g>
      <g className="dg-grow dg-grow-end" style={at(160)}>
        {cells(59, 64, true)}
      </g>
      <path className="dg-line dg-signal-line dg-draw" d={tick(0, 10 * cell - 1)} pathLength={1} style={at(220)} />
      <path className="dg-line dg-signal-line dg-draw" d={tick(59 * cell, W)} pathLength={1} style={at(260)} />
      <text className="dg-datum dg-signal dg-in" x={0} y={52} style={at(320)} data-cut="first">
        {first}
      </text>
      <Label x={W / 2} y={51} anchor="middle" muted d={320}>
        64 hex
      </Label>
      <text className="dg-datum dg-signal dg-in" x={W} y={52} textAnchor="end" style={at(360)} data-cut="last">
        {last}
      </text>
    </Plate>
  );
}

