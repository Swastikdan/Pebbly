export function ToggleSwitch({
  enabled,
  label,
  onChange,
}: {
  enabled: boolean;
  label: string;
  onChange: (value: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={enabled}
      onClick={() => {
        onChange(!enabled);
      }}
      className={`focus-visible:ring-ring relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-hidden ${
        enabled ? "bg-foreground" : "bg-muted-foreground/20 ring-border ring-1"
      } cursor-pointer`}
    >
      <span
        className={`bg-background ring-border/50 inline-block size-4 transform rounded-full ring-1 transition-transform duration-150 ${
          enabled ? "translate-x-6" : "translate-x-1"
        }`}
      />
    </button>
  );
}
