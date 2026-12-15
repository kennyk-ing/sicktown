import { createFileRoute, Link } from "@tanstack/react-router";
import { cn } from "cn";
import { ArrowRightIcon } from "lucide-react";
import { buttonVariants } from "#/components/ui/button";

export const Route = createFileRoute("/_app/")({
  component: Home,
});

function Home() {
  return (
    <div className="flex flex-col items-start gap-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Sicktown Poker
        </h1>
        <p className="text-muted-foreground">Private poker league</p>
      </header>

      <Link
        to="/players"
        className={cn(
          buttonVariants({
            className: "min-h-11 px-4",
          }),
        )}
      >
        View players
        <ArrowRightIcon aria-hidden="true" data-icon="inline-end" />
      </Link>
    </div>
  );
}
