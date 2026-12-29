import React from 'react';
import { CaretRight } from '@phosphor-icons/react';

interface SettingsGroupProps {
  title?: string;
  footer?: string;
  children: React.ReactNode;
}

export const SettingsGroup: React.FC<SettingsGroupProps> = ({ title, footer, children }) => {
  return (
    <section className="mb-6 animate-shelf-item">
      {title && (
        <h2
          className="m-0 mb-2 px-4 font-semibold tracking-tight"
          style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}
        >
          {title}
        </h2>
      )}
      <div
        className="rounded-[14px] overflow-hidden"
        style={{
          background: 'var(--bg-surface)',
          border: '0.5px solid var(--hairline)',
          boxShadow: 'var(--card-shadow)',
        }}
      >
        {children}
      </div>
      {footer && (
        <p
          className="m-0 mt-2 px-4 leading-relaxed"
          style={{ fontSize: '13px', color: 'var(--ink-tertiary)' }}
        >
          {footer}
        </p>
      )}
    </section>
  );
};

interface SettingsRowProps {
  icon?: React.ReactNode;
  title: string;
  subtitle?: string;
  value?: string;
  onClick?: () => void;
  rightElement?: React.ReactNode;
  showDivider?: boolean;
  danger?: boolean;
}

export const SettingsRow: React.FC<SettingsRowProps> = ({
  icon,
  title,
  subtitle,
  value,
  onClick,
  rightElement,
  showDivider = true,
  danger = false,
}) => {
  const content = (
    <div
      className="flex items-center justify-between gap-3 px-4 py-3.5 text-left w-full"
      style={{
        borderBottom: showDivider ? '0.5px solid var(--hairline)' : 'none',
      }}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {icon && (
          <span
            className="shrink-0 flex items-center justify-center"
            style={{ color: danger ? 'var(--danger)' : 'var(--ink-secondary)' }}
          >
            {icon}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div
            className="font-medium truncate"
            style={{
              fontSize: '15px',
              color: danger ? 'var(--danger)' : 'var(--ink-primary)',
            }}
          >
            {title}
          </div>
          {subtitle && (
            <div
              className="mt-0.5 truncate"
              style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}
            >
              {subtitle}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 shrink-0 min-w-0 max-w-[42%] sm:max-w-[48%]">
        {value && (
          <span
            className="tabular-nums truncate"
            style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}
          >
            {value}
          </span>
        )}
        {rightElement}
        {onClick && !rightElement && (
          <CaretRight
            size={17}
            weight="regular"
            className="shrink-0 transition-transform duration-180 group-hover:translate-x-0.5"
            style={{ color: 'var(--ink-tertiary)' }}
          />
        )}
      </div>
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="group w-full bg-transparent border-0 p-0 cursor-pointer block transition-opacity active:opacity-70"
      >
        {content}
      </button>
    );
  }

  return <div>{content}</div>;
};
