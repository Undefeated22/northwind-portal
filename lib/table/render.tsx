import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import { formatAmount, formatDateTime, formatDate, type Money } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { isMoney, type ColumnDef, type ColumnType } from "./types";

/**
 * One place decides how a value looks and how it serialises. Every report gets
 * the same behaviour for free, and a new column type is added once.
 */

export function alignFor(type: ColumnType): string {
  switch (type.kind) {
    case "money":
    case "signedMoney":
    case "number":
    case "percentBps":
      return "text-right";
    default:
      return "text-left";
  }
}

export function isNumeric(type: ColumnType): boolean {
  return ["money", "signedMoney", "number", "percentBps"].includes(type.kind);
}

/** The cell, as React. */
export function renderCell(type: ColumnType, value: unknown): React.ReactNode {
  if (value === null || value === undefined || value === "") {
    return <span className="text-ink-4" aria-label="No value">—</span>;
  }

  switch (type.kind) {
    case "id":
      return <span className="font-[family-name:var(--font-mono)] text-[12.5px] text-ink-2">{String(value)}</span>;

    case "money":
      return (
        <span className="font-[family-name:var(--font-mono)] tabular-nums text-ink">
          {isMoney(value) ? formatAmount(value) : String(value)}
        </span>
      );

    case "signedMoney": {
      if (!isMoney(value)) return String(value);
      const n = Number(value.minor);
      const Icon = n > 0 ? ArrowUp : n < 0 ? ArrowDown : Minus;
      return (
        <span
          className={cn(
            "inline-flex items-center gap-1 font-[family-name:var(--font-mono)] tabular-nums font-medium",
            n > 0 && "text-pos",
            n < 0 && "text-neg",
            n === 0 && "text-ink-3",
          )}
        >
          <Icon className="size-3" strokeWidth={2.5} aria-hidden />
          {formatAmount(value, { signed: true })}
        </span>
      );
    }

    case "number":
      return (
        <span className="font-[family-name:var(--font-mono)] tabular-nums text-ink-2">
          {Number(value).toLocaleString("en-US", {
            minimumFractionDigits: type.decimals ?? 0,
            maximumFractionDigits: type.decimals ?? 0,
          })}
        </span>
      );

    case "percentBps":
      return (
        <span className="font-[family-name:var(--font-mono)] tabular-nums text-ink-2">
          {(Number(value) / 100).toFixed(type.decimals ?? 2)}%
        </span>
      );

    case "timestamp":
      return (
        <span className="font-[family-name:var(--font-mono)] tabular-nums text-[12.5px] text-ink-2 whitespace-nowrap">
          {formatDateTime(value as string)}
        </span>
      );

    case "date":
      return (
        <span className="font-[family-name:var(--font-mono)] tabular-nums text-[12.5px] text-ink-2 whitespace-nowrap">
          {formatDate(value as string)}
        </span>
      );

    case "enum": {
      const option = type.options.find((o) => o.value === value);
      // Status is a pill, not bare text — state should read at a glance.
      return <Badge tone={option?.tone ?? "neutral"}>{option?.label ?? String(value)}</Badge>;
    }

    default:
      return <span className="text-ink-2">{String(value)}</span>;
  }
}

/** The same value, as a CSV field. Exports and the screen cannot drift apart. */
export function csvCell(type: ColumnType, value: unknown): string {
  if (value === null || value === undefined) return "";
  switch (type.kind) {
    case "money":
    case "signedMoney":
      return isMoney(value) ? formatAmount(value as Money, { signed: type.kind === "signedMoney" }).replace(/,/g, "") : String(value);
    case "percentBps":
      return (Number(value) / 100).toFixed(type.decimals ?? 2);
    case "timestamp":
    case "date":
      return new Date(value as string).toISOString();
    case "enum": {
      const option = type.options.find((o) => o.value === value);
      return option?.label ?? String(value);
    }
    default:
      return String(value);
  }
}

/** RFC 4180 quoting. A stray comma or quote must not shift every later column. */
export function csvEscape(field: string): string {
  return /[",\n\r]/.test(field) ? `"${field.replace(/"/g, '""')}"` : field;
}

export function toCsv<Row>(columns: ColumnDef<Row>[], rows: Row[]): string {
  const head = columns.map((c) => csvEscape(c.header)).join(",");
  const body = rows.map((row) =>
    columns.map((c) => csvEscape(csvCell(c.type, c.get(row)))).join(","),
  );
  // CRLF and a BOM so Excel opens UTF-8 correctly rather than mangling it.
  return `﻿${[head, ...body].join("\r\n")}\r\n`;
}
