import { MoonIcon, SunIcon } from "lucide-react";
import { Button } from "#/components/ui/button";
import { useTheme } from "./theme-provider";

type ThemeToggleProps = {
  showLabel?: boolean;
};

export function ThemeToggle({ showLabel = false }: ThemeToggleProps) {
  const { theme, setTheme } = useTheme();

  function toggleTheme() {
    const isDark =
      theme === "dark" ||
      (theme === "system" &&
        window.matchMedia("(prefers-color-scheme: dark)").matches);

    setTheme(isDark ? "light" : "dark");
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size={showLabel ? "default" : "icon"}
      className={
        showLabel ? "min-h-11 w-full justify-start gap-3 px-3" : "size-11"
      }
      onClick={toggleTheme}
    >
      <MoonIcon className="size-5 dark:hidden" aria-hidden="true" />
      <SunIcon className="hidden size-5 dark:block" aria-hidden="true" />

      <span className={showLabel ? "dark:hidden" : "sr-only dark:hidden"}>
        Switch to dark mode
      </span>

      <span
        className={
          showLabel ? "hidden dark:block" : "sr-only hidden dark:block"
        }
      >
        Switch to light mode
      </span>
    </Button>
  );
}
