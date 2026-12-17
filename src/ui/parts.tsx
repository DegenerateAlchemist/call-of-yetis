import type { ButtonHTMLAttributes, ReactNode } from 'react';

export function Button({ kind = 'plain', className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'main' | 'plain' }) {
  return <button type="button" className={`btn btn-${kind} ${className}`} {...rest} />;
}

/** Race bib: the one decorative element in the game. Used for who you are, how healthy you are and where you placed. */
export function Bib({ children, className = '', color }: { children: ReactNode; className?: string; color?: string }) {
  return (
    <div className={`bib ${className}`} style={color ? ({ '--bib': color } as React.CSSProperties) : undefined}>
      <i className="pin" /><i className="pin" /><i className="pin" /><i className="pin" />
      {children}
    </div>
  );
}

export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
export const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
