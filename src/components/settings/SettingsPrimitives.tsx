import React from "react";
import { cn } from "../../lib/utils";
import { IconChevronDown } from "../../icons";

export const SectionGroup: React.FC<{
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ title, action, children, className }) => (
  <section className={cn("space-y-2", className)}>
    <div className="flex items-center justify-between px-1">
      <h3 className="text-[11.5px] font-semibold tracking-[0.01em] text-muted-foreground/90">{title}</h3>
      {action}
    </div>
    <div className="divide-y divide-border/45 rounded-xl border border-border/65 bg-secondary/25 dark:bg-white/[0.025] px-4">
      {children}
    </div>
  </section>
);

export const CardRow: React.FC<{
  label: string;
  hint?: string;
  children: React.ReactNode;
  alignTop?: boolean;
}> = ({ label, hint, children, alignTop = false }) => (
  <div className={cn("flex justify-between gap-4 py-3", alignTop ? "items-start" : "items-center")}>
    <div className="min-w-0 flex-1 pr-2">
      <div className="text-[12.5px] font-medium leading-snug text-foreground">{label}</div>
      {hint && <div className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground/75">{hint}</div>}
    </div>
    <div className="flex shrink-0 items-center justify-end">{children}</div>
  </div>
);

export const SettingsInput: React.FC<{
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  mono?: boolean;
  suffix?: React.ReactNode;
  className?: string;
}> = ({ value, onChange, placeholder, type = "text", mono = false, suffix, className }) => (
  <div className={cn("relative w-full max-w-[290px]", className)}>
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      spellCheck={false}
      className={cn(
        "h-[30px] w-full rounded-lg border border-border/80 bg-background/80 px-2.5 text-xs text-foreground placeholder:text-muted-foreground/50 transition-colors focus:border-primary/70 focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/20 select-text",
        mono && "font-mono text-[11.5px]",
        Boolean(suffix) && "pr-8"
      )}
    />
    {suffix && <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center">{suffix}</div>}
  </div>
);

export const SettingsSelect: React.FC<{
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  className?: string;
}> = ({ value, onChange, options, className }) => (
  <div className={cn("relative inline-flex items-center", className)}>
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-[30px] min-w-[156px] appearance-none rounded-lg border border-border/80 bg-background/85 pl-3 pr-8 text-xs font-medium text-foreground transition-colors hover:border-border focus:border-primary/70 focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/20 cursor-pointer"
    >
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
    <IconChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-muted-foreground/80" />
  </div>
);

export const SettingsSwitch: React.FC<{
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
}> = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    className={cn(
      "relative inline-flex h-[21px] w-[36px] shrink-0 items-center rounded-full transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 cursor-pointer",
      checked ? "bg-primary" : "bg-border/90 dark:bg-white/15"
    )}
  >
    <span
      className={cn(
        "inline-block h-[17px] w-[17px] rounded-full bg-white shadow-sm transition-transform duration-150",
        checked ? "translate-x-[17px]" : "translate-x-[2px]"
      )}
    />
  </button>
);

export function SettingsSegmented<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { id: T; label: string }[];
  className?: string;
}) {
  return (
    <div
      role="radiogroup"
      className={cn("inline-flex rounded-lg border border-border/75 bg-background/75 p-0.5", className)}
    >
      {options.map((o) => {
        const active = value === o.id;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.id)}
            className={cn(
              "h-[25px] rounded-md px-2.5 text-[11.5px] font-medium transition-all cursor-pointer",
              active
                ? "bg-card text-foreground shadow-2xs ring-1 ring-black/[0.04] dark:bg-white/[0.12] dark:ring-white/[0.06]"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export const KbdGroup: React.FC<{ keys: string[]; className?: string }> = ({ keys, className }) => (
  <span className={cn("inline-flex items-center gap-1", className)}>
    {keys.map((k, idx) =>
      k === "·" ? (
        <span key={idx} className="px-0.5 text-[10px] text-muted-foreground/50">
          ·
        </span>
      ) : (
        <kbd
          key={idx}
          className="inline-flex min-w-[22px] items-center justify-center rounded-md border border-border/80 bg-background/90 px-1.5 py-0.5 font-mono text-[10.5px] font-medium leading-none text-muted-foreground shadow-[0_1px_0_rgba(0,0,0,0.04)]"
        >
          {k}
        </kbd>
      )
    )}
  </span>
);
