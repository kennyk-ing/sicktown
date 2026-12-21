import type { ReactNode } from "react";
import { TableCell, TableHead } from "#/components/ui/table";
import type { PurchaseOption } from "../schemas";

type PurchaseHeadersProps = {
  label: string;
  rowSpan?: number;
};

type PurchaseCellsProps = {
  option: PurchaseOption;
};

type PurchaseCardProps = {
  option: PurchaseOption;
  children?: ReactNode;
};

// Shared desktop and tablet column headings.
export function PurchaseHeaders({ label, rowSpan }: PurchaseHeadersProps) {
  return (
    <>
      <TableHead scope="col" rowSpan={rowSpan}>
        {label}
      </TableHead>
      <TableHead scope="col" rowSpan={rowSpan} className="text-right">
        Cost
      </TableHead>
      <TableHead scope="col" rowSpan={rowSpan} className="text-right">
        VIP contribution
      </TableHead>
      <TableHead scope="col" rowSpan={rowSpan} className="text-right">
        Chips
      </TableHead>
    </>
  );
}

// Shared desktop and tablet purchase details.
export function PurchaseCells({ option }: PurchaseCellsProps) {
  return (
    <>
      <TableHead scope="row" className="whitespace-normal">
        {option.name}
        {option.description && (
          <p className="font-normal text-muted-foreground">
            {option.description}
          </p>
        )}
      </TableHead>
      <TableCell className="text-right">${option.amount}</TableCell>
      <TableCell className="text-right">${option.vipContribution}</TableCell>
      <TableCell className="text-right">
        {option.chips.toLocaleString("en-US")}
      </TableCell>
    </>
  );
}

// Mobile purchase details with optional fields for rebuy limits.
export function PurchaseCard({ option, children }: PurchaseCardProps) {
  return (
    <div className="space-y-3 p-4">
      <div>
        <div className="flex justify-between gap-4 font-medium">
          <h3>{option.name}</h3>
          <span>${option.amount}</span>
        </div>
        {option.description && (
          <p className="text-sm text-muted-foreground">{option.description}</p>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-muted-foreground">VIP contribution</dt>
          <dd>${option.vipContribution}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Chips</dt>
          <dd>{option.chips.toLocaleString("en-US")}</dd>
        </div>
        {children}
      </dl>
    </div>
  );
}
