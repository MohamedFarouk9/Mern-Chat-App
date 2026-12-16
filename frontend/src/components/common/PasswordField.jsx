import { useMemo, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

/**
 * Evaluates password strength against PulseMesh backend Joi complexity rules
 * (8+ chars, uppercase, lowercase, digit, special `@$!%*?&`).
 *
 * @param {string} pwd
 * @returns {{ score: number, label: string, colorClass: string }}
 */
function evaluateStrength(pwd) {
  if (!pwd) return { score: 0, label: '', colorClass: '' };
  let checks = 0;
  if (pwd.length >= 8) checks += 1;
  if (/[a-z]/.test(pwd) && /[A-Z]/.test(pwd)) checks += 1;
  if (/\d/.test(pwd)) checks += 1;
  if (/[@$!%*?&]/.test(pwd)) checks += 1;

  if (checks <= 1) return { score: 1, label: 'Weak', colorClass: 'bg-red-500' };
  if (checks === 2) return { score: 2, label: 'Fair', colorClass: 'bg-amber-500' };
  if (checks === 3) return { score: 3, label: 'Good', colorClass: 'bg-sky-500' };
  return { score: 4, label: 'Strong', colorClass: 'bg-emerald-500' };
}

/**
 * Accessible Password Input with toggleable visibility and optional live strength meter.
 *
 * @param {object} props
 * @param {string} props.label
 * @param {string} [props.name]
 * @param {string} props.value
 * @param {(e: any) => void} props.onChange
 * @param {string} [props.placeholder='••••••••']
 * @param {boolean} [props.required=true]
 * @param {boolean} [props.showStrength=false]
 * @param {import("react").ReactNode} [props.labelRight]
 */
export const PasswordField = ({
  label,
  name,
  value,
  onChange,
  placeholder = '••••••••',
  required = true,
  showStrength = false,
  labelRight,
}) => {
  const [visible, setVisible] = useState(false);
  const strength = useMemo(
    () => (showStrength ? evaluateStrength(value) : null),
    [showStrength, value]
  );

  return (
    <div className="form-group">
      <label className="flex items-center justify-between">
        <span>{label}</span>
        {labelRight}
      </label>
      <div className="relative">
        <input
          type={visible ? 'text' : 'password'}
          name={name}
          value={value}
          onChange={onChange}
          className="input-field pr-10"
          placeholder={placeholder}
          required={required}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>

      {showStrength && value && strength && (
        <div className="mt-2 space-y-1">
          <div className="grid grid-cols-4 gap-1">
            {[1, 2, 3, 4].map((step) => (
              <div
                key={step}
                className={`h-1 rounded-full transition-colors ${
                  step <= strength.score ? strength.colorClass : 'bg-[var(--bg-elevated)]'
                }`}
              />
            ))}
          </div>
          <p className="text-[11px] text-[var(--text-muted)]">
            Strength: <span className="font-medium text-[var(--text-secondary)]">{strength.label}</span> (8+ chars, upper/lower, number, @$!%*?&)
          </p>
        </div>
      )}
    </div>
  );
};
