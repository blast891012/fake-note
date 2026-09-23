import type { ToolId } from '../types';

/** Stylised drawing tools like the iOS PencilKit palette. */
export default function ToolGraphic({ kind, color }: { kind: ToolId; color: string }) {
  const gid = `body-${kind}`;
  const body = (
    <>
      <defs>
        <linearGradient id={gid} x1="0" x2="1">
          <stop offset="0" stopColor="#dcdcdc" />
          <stop offset=".25" stopColor="#ffffff" />
          <stop offset=".7" stopColor="#f7f7f7" />
          <stop offset="1" stopColor="#d2d2d2" />
        </linearGradient>
      </defs>
      <rect x="6" y="40" width="32" height="80" fill={`url(#${gid})`} />
    </>
  );
  switch (kind) {
    case 'pen':
      return (
        <svg viewBox="0 0 44 120" className="tool-svg">
          {body}
          <path d="M6 41 L20 8 Q22 3 24 8 L38 41 Z" fill={`url(#${gid})`} />
          <path d="M18.4 13 L21 4 Q22 1.8 23 4 L25.6 13 Z" fill={color} />
          <rect x="6" y="64" width="32" height="6" fill={color} />
        </svg>
      );
    case 'monoline':
      return (
        <svg viewBox="0 0 44 120" className="tool-svg">
          {body}
          <rect x="21" y="4" width="2" height="18" rx="1" fill="#555" />
          <path d="M16 40 L17 20 H27 L28 40 Z" fill={`url(#${gid})`} />
          <rect x="17" y="24" width="10" height="2" fill="#bbb" />
          <rect x="6" y="40" width="32" height="10" fill="#efefef" />
          <rect x="6" y="80" width="32" height="4" fill={color} />
        </svg>
      );
    case 'highlighter':
      return (
        <svg viewBox="0 0 44 120" className="tool-svg">
          {body}
          <path d="M8 41 V24 L36 12 V41 Z" fill={color} />
          <path d="M6 41 H38 V48 H6 Z" fill="#f0f0f0" />
          <rect x="6" y="84" width="32" height="10" fill={color} />
          <text x="22" y="112" textAnchor="middle" fontSize="11" fill="#666" fontFamily="-apple-system, sans-serif">80</text>
        </svg>
      );
    case 'eraser':
      return (
        <svg viewBox="0 0 44 120" className="tool-svg">
          {body}
          <path d="M6 44 V12 Q6 4 14 4 H30 Q38 4 38 12 V44 Z" fill="#e39a9a" />
          <rect x="6" y="40" width="32" height="4" fill="#d18787" />
          <path d="M17 58 L27 68 M27 58 L17 68" stroke="#e17a7a" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'pencil':
      return (
        <svg viewBox="0 0 44 120" className="tool-svg">
          {body}
          <path d="M6 41 L20 8 Q22 3 24 8 L38 41 Z" fill="#e9cfa9" />
          <path d="M18.4 13 L21 4 Q22 1.8 23 4 L25.6 13 Z" fill={color} />
          <rect x="6" y="64" width="32" height="6" fill={color} />
        </svg>
      );
    case 'fountain':
      return (
        <svg viewBox="0 0 44 120" className="tool-svg">
          {body}
          <path d="M10 41 L19 12 L22 3 L25 12 L34 41 Z" fill="#c9c9c9" />
          <path d="M22 5 V24" stroke="#777" strokeWidth="1" />
          <circle cx="22" cy="26" r="1.6" fill="#777" />
          <rect x="6" y="64" width="32" height="6" fill={color} />
        </svg>
      );
  }
}
