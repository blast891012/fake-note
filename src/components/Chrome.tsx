import type { ReactNode } from 'react';
import { ChevronLeft } from './Icons';

export function GlassButton({
  children,
  onClick,
  label,
  className = '',
  disabled,
}: {
  children: ReactNode;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  label: string;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <button
      className={`glass glass-circle ${className}`}
      aria-label={label}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <GlassButton label="Back" onClick={onClick}>
      <ChevronLeft size={26} />
    </GlassButton>
  );
}

export function TopBar({ left, center, right, showCenter }: { left?: ReactNode; center?: ReactNode; right?: ReactNode; showCenter?: boolean }) {
  return (
    <div className="topbar">
      <div className="topbar-side">{left}</div>
      <div className={`topbar-title ${showCenter ? 'visible' : ''}`}>{center}</div>
      <div className="topbar-side right">{right}</div>
    </div>
  );
}
