import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { FileQuestionIcon } from "lucide-react";
import { buttonVariants } from "#/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
} from "#/components/ui/empty";

export function RouteNotFound() {
  return (
    <Empty className="min-h-64">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FileQuestionIcon aria-hidden="true" />
        </EmptyMedia>

        <h1 className="text-2xl font-semibold tracking-tight">
          Page not found
        </h1>

        <EmptyDescription>
          The page you requested does not exist or is no longer available.
        </EmptyDescription>
      </EmptyHeader>

      <EmptyContent>
        <Link
          to="/"
          className={cn(
            buttonVariants({
              className: "min-h-11 px-4",
            }),
          )}
        >
          Return home
        </Link>
      </EmptyContent>
    </Empty>
  );
}
