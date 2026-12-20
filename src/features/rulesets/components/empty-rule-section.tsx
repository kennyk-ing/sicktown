type EmptyRuleSectionProps = {
  title: string;
  description?: string;
};

export function EmptyRuleSection({
  title,
  description = "None",
}: EmptyRuleSectionProps) {
  return (
    <section className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      <p className="text-sm text-muted-foreground">{description}</p>
    </section>
  );
}
