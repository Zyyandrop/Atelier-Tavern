/** A switch at the end of a row whose title says what it is for. */
export function RowSwitch({ checked, onChange, label, disabled }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Read aloud */
  label: string;
  disabled?: boolean;
}) {
  return (
    <label className="bench-row-switch">
      <input type="checkbox" role="switch" className="switch" aria-label={label} checked={checked} disabled={disabled}
        onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}
