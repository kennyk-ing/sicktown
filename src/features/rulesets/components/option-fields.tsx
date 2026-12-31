import { PlusIcon, Trash2Icon } from "lucide-react";
import { type ReactNode, useId } from "react";
import { Button } from "#/components/ui/button";
import { FieldSet } from "#/components/ui/field";

type OptionCardProps = {
  title: string;
  onRemove: () => void;
  children: ReactNode;
};

export function OptionCard({ title, onRemove, children }: OptionCardProps) {
  const titleId = useId();

  return (
    <FieldSet aria-labelledby={titleId} className="rounded-lg border p-4">
      <div className="flex items-center justify-between gap-4">
        <h3 id={titleId} className="font-medium">
          {title}
        </h3>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Remove ${title.toLowerCase()}`}
          onClick={onRemove}
        >
          <Trash2Icon aria-hidden="true" />
        </Button>
      </div>

      {children}
    </FieldSet>
  );
}

type CreateOptionButtonProps = {
  label: string;
  onClick: () => void;
};

export function CreateOptionButton({
  label,
  onClick,
}: CreateOptionButtonProps) {
  return (
    <Button
      type="button"
      variant="outline"
      className="min-h-11 self-start"
      onClick={onClick}
    >
      <PlusIcon aria-hidden="true" data-icon="inline-start" />
      {label}
    </Button>
  );
}
