import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode, type ButtonHTMLAttributes, type InputHTMLAttributes, type SelectHTMLAttributes } from "react";

export const Card = ({ title, sub, children, className = "", right }: { title?: ReactNode; sub?: ReactNode; children: ReactNode; className?: string; right?: ReactNode }) => (
  <section className={`card ${className}`}>
    {(title || right) && <header className="card-h"><div><h2>{title}</h2>{sub && <p className="sub">{sub}</p>}</div>{right}</header>}
    {children}
  </section>
);

export const Button = ({ variant = "primary", busy, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger" | "plain"; busy?: boolean }) => (
  <button {...p} className={`btn btn-${variant} ${p.className ?? ""}`} disabled={p.disabled || busy} aria-busy={busy || undefined}>
    {busy ? <span className="spin" aria-hidden /> : null}{children}
  </button>
);

/** A labelled form control: the label names the control, the hint or error describes it (for screen readers too). */
const isControl = (c: unknown): c is ReactElement<Record<string, unknown>> =>
  isValidElement(c) && (typeof c.type !== "string" || ["input", "select", "textarea"].includes(c.type));

export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode }) {
  const id = useId();
  const desc = error ? `${id}-e` : hint ? `${id}-h` : undefined;
  const kids = Array.isArray(children) ? children : [children];
  const first = kids.findIndex(isControl);
  const body = first < 0
    ? <div role="group" aria-labelledby={`${id}-l`} aria-describedby={desc}>{children}</div>
    : kids.map((c, i) => (i === first && isControl(c)
        ? cloneElement(c, { key: i, id, "aria-describedby": desc, "aria-invalid": error ? true : undefined }) : c));
  return (
    <div className="field">
      <label className="lbl" id={`${id}-l`} htmlFor={first < 0 ? undefined : id}>{label}</label>
      {body}
      {hint && !error && <span className="hint" id={`${id}-h`}>{hint}</span>}
      {error && <span className="err" id={`${id}-e`} role="alert">{error}</span>}
    </div>
  );
}
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={`inp ${p.className ?? ""}`} />;
export const Select = ({ children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => (
  <div className="sel-wrap"><select {...p} className="inp sel">{children}</select></div>
);

export const Notice = ({ kind = "info", children }: { kind?: "info" | "ok" | "warn" | "err"; children: ReactNode }) => (
  <div className={`notice notice-${kind}`} role={kind === "err" ? "alert" : "status"}>{children}</div>
);
export const Spinner = ({ label }: { label?: string }) => (
  <div className="center-load"><span className="spin big" aria-hidden /><span>{label}</span></div>
);
export const Stat = ({ label, value, tone }: { label: string; value: ReactNode; tone?: "pos" | "neg" }) => (
  <div className="stat"><div className={`stat-v ${tone ?? ""}`}>{value}</div><div className="stat-l">{label}</div></div>
);

/** Mobile number box with a fixed +91 in front (label and hints go to the input itself). */
export const PhoneInput = (p: InputHTMLAttributes<HTMLInputElement>) => (
  <div className="prefix"><span aria-hidden>+91</span><input {...p} type="tel" inputMode="numeric" className="inp" /></div>
);
