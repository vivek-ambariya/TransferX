import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useTransform,
} from "motion/react";
import { ArrowUpRight, Info, X } from "lucide-react";

export const EXPO = [0.16, 1, 0.3, 1];
export const IN_OUT = [0.65, 0, 0.35, 1];
export const BACK = [0.22, 1, 0.36, 1];

// Extract up to two uppercase initials from a user's display name
export function initialsOf(name = "") {
  return (
    name
      .replace(/&/g, "")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w.charAt(0).toUpperCase())
      .join("") || "TX"
  );
}

// Compute a deterministic pastel hue from any string (name or filename)
export function hueOf(str = "") {
  let h = 210;
  for (let i = 0; i < str.length; i += 1) {
    h = (h * 31 + str.charCodeAt(i)) % 360;
  }
  return h;
}

// Geometric TransferX emblem mark
export function Logo({ className = "h-6 w-6" }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M5 6.5h14v3.2h-5.2v8.8h-3.6V9.7H5V6.5Zm9.5 6.2 4.5 5.8h-3.6l-2.7-3.6-2.7 3.6H6.4l4.5-5.8"
        fill="currentColor"
      />
    </svg>
  );
}

// Circular user avatar tinted by a deterministic hue
export function Avatar({ name = "User", size = 36 }) {
  const hue = hueOf(name);
  return (
    <span
      className="cb-av"
      style={{
        "--h": String(hue),
        width: size,
        height: size,
        fontSize: size <= 28 ? 11 : 12,
      }}
      aria-hidden="true"
    >
      {initialsOf(name)}
    </span>
  );
}

// Animated numeric counter that smoothly tweens to its target value
export function Count({ value, format = (n) => String(Math.round(n)), duration = 1.0, delay = 0, className = "" }) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => format(v));

  useEffect(() => {
    if (reduce) {
      mv.set(value);
      return;
    }
    const ctrl = animate(mv, value, { duration, delay, ease: [0.33, 1, 0.68, 1] });
    return () => ctrl.stop();
  }, [value, duration, delay, reduce, mv]);

  return <motion.span className={className}>{text}</motion.span>;
}

// Subtle info icon with native tooltip on hover/focus
export function InfoDot({ text }) {
  return (
    <span
      className="cb-faint inline-grid place-items-center rounded-full"
      tabIndex={0}
      role="note"
      aria-label={text}
      title={text}
    >
      <Info size={14} aria-hidden="true" />
    </span>
  );
}

// Equal-column segmented control with a sliding pill indicator
export function Segmented({ items, value, onChange, label, small = false, counts }) {
  const activeIdx = Math.max(0, items.findIndex((x) => x.id === value));

  const onKeyDown = (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const nextIdx = (activeIdx + (e.key === "ArrowRight" ? 1 : items.length - 1)) % items.length;
    const next = items[nextIdx];
    if (!next) return;
    onChange(next.id);
    e.currentTarget.querySelectorAll("button")[nextIdx]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className="cb-well relative inline-grid auto-cols-fr grid-flow-col rounded-full p-[3px]"
    >
      <span
        className="pointer-events-none absolute inset-y-[3px] left-[3px]"
        style={{ width: `calc((100% - 6px) / ${items.length})` }}
        aria-hidden="true"
      >
        <motion.span
          className="block h-full rounded-full bg-[var(--cb-glass-3)] shadow-[0_2px_8px_rgba(20,40,56,.1)] [.cb[data-theme=dark]_&]:bg-white/15"
          initial={false}
          animate={{ x: `${activeIdx * 100}%` }}
          transition={{ duration: 0.45, ease: EXPO }}
        />
      </span>
      {items.map((it) => {
        const on = it.id === value;
        const n = counts?.[it.id];
        return (
          <button
            key={it.id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(it.id)}
            className={`relative z-[1] inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-semibold transition-colors ${
              small ? "h-7 px-[11px] text-xs" : "h-8 px-3.5 text-[12.5px]"
            } ${on ? "" : "cb-muted hover:text-[var(--cb-text)]"}`}
          >
            {it.label}
            {n !== undefined && (
              <span
                className={`min-w-5 rounded-full px-1.5 text-center text-[11px] font-semibold leading-[18px] transition-colors ${
                  on ? "bg-[var(--cb-primary-soft)] text-[var(--cb-primary-ink)]" : "cb-well cb-faint"
                }`}
              >
                {n}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// Navigation pill tabs with a stretching clip-path ink pill
export function PillTabs({ items, value, onSelect, label, variant = "ink" }) {
  const track = useRef(null);
  const l = useMotionValue(0);
  const r = useMotionValue(0);
  const t = useMotionValue(0);
  const b = useMotionValue(0);
  const op = useMotionValue(0);
  const clip = useTransform([l, r, t, b], ([a, c, d, e]) => `inset(${d}px ${c}px ${e}px ${a}px round 999px)`);
  const prev = useRef(null);
  const reduce = useReducedMotion();

  const place = useCallback(
    (animated) => {
      const box = track.current;
      if (!box) return;
      const el = value ? box.querySelector(`[data-tab="${value}"]`) : null;
      if (!el || !el.offsetWidth) {
        animate(op, 0, { duration: 0.2 });
        prev.current = null;
        return;
      }
      const W = box.scrollWidth;
      const H = box.offsetHeight;
      const L0 = el.offsetLeft;
      const R0 = W - (el.offsetLeft + el.offsetWidth);
      t.set(el.offsetTop);
      b.set(H - (el.offsetTop + el.offsetHeight));
      const p = prev.current;
      prev.current = [L0, R0];

      if (!animated || reduce || !p) {
        l.set(L0);
        r.set(R0);
        animate(op, 1, { duration: p || !animated ? 0 : 0.25 });
        return;
      }
      animate(op, 1, { duration: 0.2 });
      const right = L0 > p[0];
      animate(l, L0, { duration: right ? 0.52 : 0.34, ease: right ? IN_OUT : BACK });
      animate(r, R0, { duration: right ? 0.34 : 0.52, ease: right ? BACK : IN_OUT });
    },
    [value, reduce, l, r, t, b, op]
  );

  useLayoutEffect(() => {
    place(true);
  }, [place]);

  useEffect(() => {
    const box = track.current;
    if (!box) return;
    const ro = new ResizeObserver(() => place(false));
    ro.observe(box);
    return () => ro.disconnect();
  }, [place]);

  const ink = variant === "ink";
  const renderRow = (copy) =>
    items.map((it) => {
      const on = it.id === value;
      const inner = (
        <>
          {it.label}
          {it.count !== undefined && it.count > 0 ? (
            <span
              className={`min-w-5 rounded-full px-1.5 text-center text-[11px] font-bold leading-4 ${
                copy && ink ? "bg-white/20 [.cb[data-theme=dark]_&]:bg-black/15" : "cb-well"
              }`}
            >
              {it.count}
            </span>
          ) : null}
        </>
      );
      const cls =
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-semibold px-4 py-2 text-[13.5px]";

      return copy ? (
        <span key={it.id} className={cls}>
          {inner}
        </span>
      ) : (
        <button
          key={it.id}
          type="button"
          data-tab={it.id}
          aria-current={on ? "page" : undefined}
          onClick={() => onSelect(it.id)}
          className={`${cls} relative z-[1] transition-colors ${on ? "" : "hover:bg-[var(--cb-well)]"}`}
        >
          {inner}
        </button>
      );
    });

  return (
    <nav
      aria-label={label}
      className="cb-noscroll min-w-0 max-w-full overflow-x-auto rounded-full bg-[var(--cb-glass)] shadow-[inset_0_0_0_1px_var(--cb-rim)] backdrop-blur-md"
    >
      <div ref={track} className="relative flex w-max gap-0.5 p-1">
        {renderRow(false)}
        <motion.span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 z-[2] flex gap-0.5 p-1 ${
            ink
              ? "bg-[var(--cb-pill)] text-[var(--cb-on-pill)]"
              : "bg-[var(--cb-glass-3)] [.cb[data-theme=dark]_&]:bg-white/15"
          }`}
          style={{ clipPath: clip, opacity: op }}
        >
          {renderRow(true)}
        </motion.span>
      </div>
    </nav>
  );
}

// Per-character rising title animation
export function RiseTitle({ text }) {
  const words = text.split(" ");
  let n = 0;
  return (
    <h1
      aria-label={text}
      className="whitespace-nowrap text-[28px] font-semibold leading-[1.06] tracking-[-0.025em] lg:text-[clamp(28px,2.3vw,36px)]"
    >
      {words.map((w, wi) => (
        <span key={`${text}-${wi}`} aria-hidden="true">
          <span className="inline-block overflow-hidden pb-[.08em] align-top -mb-[.08em]">
            {[...w].map((c, ci) => {
              const d = n++ * 0.018;
              return (
                <motion.span
                  key={ci}
                  className="inline-block"
                  initial={{ y: "110%" }}
                  animate={{ y: 0 }}
                  transition={{ duration: 0.72, ease: EXPO, delay: d }}
                >
                  {c}
                </motion.span>
              );
            })}
          </span>
          {wi < words.length - 1 ? " " : null}
        </span>
      ))}
    </h1>
  );
}

// Staggered entrance container for cards and panels
export function Land({ i = 0, className = "", children }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 20, scale: 0.988 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.7, ease: EXPO, delay: 0.04 + i * 0.06 }}
    >
      {children}
    </motion.div>
  );
}

// Mini bar strip inside KPI tiles
export function MiniBars({ values, delay = 0.3 }) {
  const max = Math.max(1, ...values);
  return (
    <span className="flex h-[42px] items-stretch gap-[5px]">
      {values.map((v, i) => {
        const yPct = (1 - Math.min(1, v / max)) * 100;
        return (
          <span key={i} className="cb-well relative w-[12px] overflow-hidden rounded-[5px]">
            <motion.span
              className="absolute inset-0 rounded-[5px]"
              style={{ background: i === values.length - 1 ? "var(--cb-primary)" : "var(--cb-c2)" }}
              initial={{ y: "100%" }}
              animate={{ y: `${yPct}%` }}
              transition={{ duration: 0.9, ease: EXPO, delay: delay + i * 0.07 }}
            />
          </span>
        );
      })}
    </span>
  );
}

// Mini circular progress ring for compression savings or quota
export function MiniRing({ share = 0, delay = 0.3 }) {
  const clamped = Math.max(0, Math.min(1, share));
  return (
    <span className="relative h-[46px] w-[46px]">
      <svg viewBox="0 0 44 44" className="h-full w-full -rotate-90">
        <circle cx="22" cy="22" r="17" fill="none" strokeWidth={5} stroke="var(--cb-well)" />
        <motion.circle
          cx="22"
          cy="22"
          r="17"
          fill="none"
          strokeWidth={5}
          stroke="var(--cb-c3)"
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: clamped }}
          transition={{ duration: 1.2, ease: IN_OUT, delay }}
        />
      </svg>
      <b className="absolute inset-0 grid place-items-center text-[11px] font-semibold">
        <Count value={clamped * 100} format={(n) => `${Math.round(n)}%`} duration={1.2} delay={delay} />
      </b>
    </span>
  );
}

// Equalizer-style bars for active share link activity
export function Equaliser({ values, delay = 0.3 }) {
  return (
    <span className="flex h-[42px] items-stretch gap-[3px]">
      {values.map((v, i) => {
        const yPct = (1 - Math.min(1, Math.max(0.12, v))) * 100;
        return (
          <span key={i} className="cb-well relative w-[5px] overflow-hidden rounded-[3px]">
            <motion.span
              className="absolute inset-0 rounded-[3px]"
              style={{ background: i === values.length - 1 ? "var(--cb-primary)" : "var(--cb-c2)" }}
              initial={{ y: "100%" }}
              animate={{ y: `${yPct}%` }}
              transition={{ duration: 0.85, ease: EXPO, delay: delay + i * 0.04 }}
            />
          </span>
        );
      })}
    </span>
  );
}

const TICKS = 31;
const GAUGE_ARC = "M30 125 A90 90 0 0 1 210 125";
const TICK_LINES = Array.from({ length: TICKS }, (_, i) => {
  const a = Math.PI - (i / (TICKS - 1)) * Math.PI;
  const r1 = 104;
  const r2 = i % 5 === 0 ? 113 : 109;
  return {
    x1: 120 + r1 * Math.cos(a),
    y1: 125 - r1 * Math.sin(a),
    x2: 120 + r2 * Math.cos(a),
    y2: 125 - r2 * Math.sin(a),
  };
});

// Semicircular quota gauge showing percentage of 50 GB storage used
export function StorageGauge({ percent = 0, subtitle = "of 50 GB quota" }) {
  const id = useId().replace(/:/g, "");
  const reduce = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, percent));
  const v = useMotionValue(0);

  useEffect(() => {
    if (reduce) {
      v.set(clamped);
      return;
    }
    const ctrl = animate(v, clamped, { duration: 1.4, ease: IN_OUT });
    return () => ctrl.stop();
  }, [clamped, reduce, v]);

  const len = useTransform(v, (x) => x / 100);
  const kx = useTransform(v, (x) => 120 + 90 * Math.cos(Math.PI - (x / 100) * Math.PI));
  const ky = useTransform(v, (x) => 125 - 90 * Math.sin(Math.PI - (x / 100) * Math.PI));
  const txt = useTransform(v, (x) => `${Math.round(x)}%`);
  const [lit, setLit] = useState(-1);

  useMotionValueEvent(v, "change", (x) => {
    const n = x > 0.5 ? Math.round((x / 100) * (TICKS - 1)) : -1;
    setLit((p) => (p === n ? p : n));
  });

  return (
    <div className="relative mx-auto mt-0.5 w-full max-w-[270px]">
      <svg
        viewBox="0 0 240 136"
        className="block h-auto w-full overflow-visible"
        role="img"
        aria-label={`Storage usage ${Math.round(clamped)}%`}
      >
        <defs>
          <linearGradient id={`${id}g`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" style={{ stopColor: "var(--cb-c2)" }} />
            <stop offset="0.55" style={{ stopColor: "var(--cb-c1)" }} />
            <stop offset="1" style={{ stopColor: "var(--cb-c4)" }} />
          </linearGradient>
        </defs>
        <g>
          {TICK_LINES.map((t, i) => (
            <line
              key={i}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke="var(--cb-primary)"
              strokeWidth={2}
              strokeLinecap="round"
              style={{ opacity: i <= lit ? 0.85 : 0.14, transition: "opacity .25s" }}
            />
          ))}
        </g>
        <path d={GAUGE_ARC} fill="none" stroke="var(--cb-well)" strokeWidth={16} strokeLinecap="round" />
        <motion.path
          d={GAUGE_ARC}
          fill="none"
          stroke={`url(#${id}g)`}
          strokeWidth={16}
          strokeLinecap="round"
          style={{ pathLength: len }}
        />
        <motion.circle r={10} cx={kx} cy={ky} fill="var(--cb-surface)" stroke="var(--cb-primary)" strokeWidth={3} />
        <motion.circle r={4} cx={kx} cy={ky} fill="var(--cb-primary)" />
      </svg>
      <div className="absolute inset-x-0 bottom-0 grid justify-items-center gap-0.5">
        <motion.b className="text-[32px] font-semibold leading-none tracking-[-0.035em]">{txt}</motion.b>
        <small className="cb-faint text-xs">{subtitle}</small>
      </div>
    </div>
  );
}

// Pastel KPI tile matching the Corbel bento cards
export function KpiTile({ i = 0, tone = "sky", label, tip, value, format, footer, onFooter, children }) {
  return (
    <motion.article
      className={`cb-tile cb-${tone} grid min-w-0 gap-3 px-5 pb-4 pt-[18px] max-sm:gap-2 max-sm:p-3.5`}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, ease: BACK, delay: 0.15 + i * 0.07 }}
      whileHover={{ y: -3, transition: { duration: 0.35, ease: BACK } }}
    >
      <h2 className="cb-muted flex items-center gap-1.5 text-[12.5px] font-semibold">
        {label} {tip ? <InfoDot text={tip} /> : null}
      </h2>
      <div className="flex items-end justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <p className="whitespace-nowrap text-[26px] font-semibold leading-[1.1] tracking-[-0.025em] max-sm:text-[22px]">
            <Count value={value} format={format} duration={1.1} delay={0.25} />
          </p>
        </div>
        <div className="flex h-11 w-[84px] flex-none items-end justify-end max-sm:hidden" aria-hidden="true">
          {children}
        </div>
      </div>
      <button
        type="button"
        onClick={onFooter}
        className="cb-muted inline-flex w-full items-center justify-between gap-1.5 border-t border-dashed border-[var(--cb-line-2)] pt-2.5 text-left text-[12.5px] font-semibold underline decoration-[var(--cb-line-2)] underline-offset-[3px] hover:decoration-current max-sm:text-xs"
      >
        <span>{footer}</span>
        <ArrowUpRight size={14} aria-hidden="true" />
      </button>
    </motion.article>
  );
}

// Floating toast notification stack in the bottom-right corner
export function ToastStack({ toasts, onDismiss }) {
  return (
    <div
      className="pointer-events-none fixed bottom-20 right-4 z-[60] grid w-[min(360px,calc(100vw-32px))] gap-2.5 lg:bottom-5 lg:right-6"
      aria-live="polite"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.96 }}
            transition={{ duration: 0.35, ease: EXPO }}
            className="cb-float pointer-events-auto flex items-start justify-between gap-3 rounded-2xl px-4 py-3 text-[13px]"
          >
            <div className="min-w-0">
              <p className="font-semibold">{t.title}</p>
              {t.body ? <p className="cb-muted mt-0.5 text-xs">{t.body}</p> : null}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss notification"
              className="cb-btn-ghost grid h-7 w-7 flex-none place-items-center rounded-full"
            >
              <X size={14} />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
