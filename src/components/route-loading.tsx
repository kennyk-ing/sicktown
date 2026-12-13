import { Spinner } from "#/components/ui/spinner";

export function RouteLoading() {
  return (
    <output className="flex min-h-48 flex-col items-center justify-center gap-3 text-muted-foreground">
      <Spinner aria-hidden="true" className="size-6" />
      <span className="text-sm">Loading...</span>
    </output>
  );
}
