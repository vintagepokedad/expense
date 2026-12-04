// On/off switch row, like the "Reimbursable" toggle in Expensify
export default function Toggle({ label, hint, checked, onChange, disabled }) {
  return (
    <div className="toggle-row">
      <div>
        <div className="field-label">{label}</div>
        {hint && <div className="muted small">{hint}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className={checked ? 'switch on' : 'switch'}
        onClick={() => !disabled && onChange(!checked)}
        disabled={disabled}
      >
        <span className="knob" />
      </button>
    </div>
  )
}
