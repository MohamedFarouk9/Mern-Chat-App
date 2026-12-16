import { cn } from '../../core/utils/cn';

/**
 * Shared PulseMesh Authentication Card Layout (DRY Presenter).
 * Standardizes glassmorphic card framing, gradient icon badge, title, subtitle, and footer slot
 * across Login, Register, ForgotPassword, ResetPassword, and VerifyEmail pages.
 *
 * @param {object} props
 * @param {import("react").ReactNode} props.icon - Lucide icon rendered inside badge.
 * @param {string} props.title - Card heading.
 * @param {string} [props.subtitle] - Descriptive subtitle.
 * @param {import("react").ReactNode} props.children - Form or status content.
 * @param {import("react").ReactNode} [props.footer] - Footer links.
 * @param {string} [props.maxWidthClass='max-w-[420px]'] - Optional max-width override.
 */
export const AuthCardLayout = ({
  icon,
  title,
  subtitle,
  children,
  footer,
  maxWidthClass = 'max-w-[420px]',
}) => {
  return (
    <div className="auth-page">
      <div className={cn('auth-card', maxWidthClass)}>
        <div className="flex items-center gap-3 mb-2">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0 shadow-md"
            style={{ background: 'var(--gradient-primary)' }}
          >
            {icon}
          </div>
          <h1>{title}</h1>
        </div>
        {subtitle && <p className="subtitle">{subtitle}</p>}

        {children}

        {footer && <div className="auth-footer">{footer}</div>}
      </div>
    </div>
  );
};
