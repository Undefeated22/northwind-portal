"use client";

import * as React from "react";
import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * One field wrapper for every form in the product. Owns the label/description/
 * error relationship so no form has to remember to wire aria-describedby.
 */
export function Field({
  label, htmlFor, error, hint, required, children, className,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const hintId = hint ? `${htmlFor}-hint` : undefined;
  const errorId = error ? `${htmlFor}-error` : undefined;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={htmlFor} className="text-[13px] font-medium text-ink-2">
        {label}
        {required && <span className="text-neg ml-0.5" aria-hidden>*</span>}
        {!required && <span className="text-ink-4 font-normal ml-1.5 text-[12px]">optional</span>}
      </label>
      {hint && <p id={hintId} className="text-[12px] text-ink-3 -mt-0.5">{hint}</p>}
      <FieldContext.Provider value={{ id: htmlFor, describedBy: [hintId, errorId].filter(Boolean).join(" ") || undefined, invalid: !!error }}>
        {children}
      </FieldContext.Provider>
      {error && (
        <p id={errorId} className="flex items-start gap-1.5 text-[12.5px] text-neg" role="alert">
          <AlertCircle className="size-3.5 shrink-0 mt-[1px]" aria-hidden />
          {error}
        </p>
      )}
    </div>
  );
}

const FieldContext = React.createContext<{ id: string; describedBy?: string; invalid: boolean }>({
  id: "",
  invalid: false,
});

const control =
  "w-full h-[var(--control-h)] px-3 rounded-control border bg-surface text-[14px] text-ink outline-none " +
  "placeholder:text-ink-4 transition-colors duration-[120ms] disabled:opacity-50 disabled:cursor-not-allowed";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...props }, ref) {
    const f = React.useContext(FieldContext);
    return (
      <input
        ref={ref}
        id={f.id || props.id}
        aria-describedby={f.describedBy}
        aria-invalid={f.invalid || undefined}
        className={cn(control, f.invalid ? "border-neg" : "border-line-2 focus:border-accent", className)}
        {...props}
      />
    );
  },
);

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, children, ...props }, ref) {
    const f = React.useContext(FieldContext);
    return (
      <select
        ref={ref}
        id={f.id || props.id}
        aria-describedby={f.describedBy}
        aria-invalid={f.invalid || undefined}
        className={cn(control, f.invalid ? "border-neg" : "border-line-2 focus:border-accent", className)}
        {...props}
      >
        {children}
      </select>
    );
  },
);

export function Checkbox({
  id, label, description, ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { id: string; label: React.ReactNode; description?: string }) {
  return (
    <div className="flex items-start gap-2.5">
      <input
        id={id}
        type="checkbox"
        className="mt-0.5 size-4 rounded-[4px] border-line-2 text-accent accent-[var(--accent)] shrink-0"
        {...props}
      />
      <label htmlFor={id} className="text-[13px] text-ink-2 leading-snug">
        {label}
        {description && <span className="block text-[12px] text-ink-3 mt-0.5">{description}</span>}
      </label>
    </div>
  );
}
