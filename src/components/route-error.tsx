import { Link, useRouter } from "@tanstack/react-router";
import { cn } from "cn";
import { AlertCircleIcon } from "lucide-react";
import { Button, buttonVariants } from "#/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
} from "#/components/ui/empty";

export function RouteError() {
  const router = useRouter();

  return (
    <Empty className="min-h-64">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <AlertCircleIcon aria-hidden="true" />
        </EmptyMedia>

        <h1 className="text-2xl font-semibold tracking-tight">
          Something went wrong
        </h1>

        <EmptyDescription>
          We couldn't load this page. Please try again.
        </EmptyDescription>
      </EmptyHeader>

      <EmptyContent>
        <div className="flex flex-wrap justify-center gap-2">
          <Link
            to="/"
            className={cn(
              buttonVariants({
                variant: "outline",
                className: "min-h-11 px-4",
              }),
            )}
          >
            Return home
          </Link>

          <Button
            type="button"
            className="min-h-11 px-4"
            onClick={() => router.invalidate()}
          >
            Try again
          </Button>
        </div>
      </EmptyContent>
    </Empty>
  );
}
