import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 24, children, ...rest }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      {children}
    </svg>
  );
}

export const ChevronLeft = (p: P) => (
  <Svg {...p} strokeWidth={2.4}><path d="M15 4.5 7.5 12 15 19.5" /></Svg>
);
export const ChevronRight = (p: P) => (
  <Svg {...p} strokeWidth={2.2}><path d="m9 5 7 7-7 7" /></Svg>
);
export const Ellipsis = (p: P) => (
  <Svg {...p} stroke="none" fill="currentColor">
    <circle cx="4.5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19.5" cy="12" r="2" />
  </Svg>
);
export const ShareIcon = (p: P) => (
  <Svg {...p} strokeWidth={1.7}>
    <path d="M12 3v12M7.8 7.2 12 3l4.2 4.2" />
    <path d="M8.5 10H6.5a1.5 1.5 0 0 0-1.5 1.5v8A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-8a1.5 1.5 0 0 0-1.5-1.5h-2" />
  </Svg>
);
export const Compose = (p: P) => (
  <Svg {...p} strokeWidth={2}>
    <path d="M11 4H6.5A2.5 2.5 0 0 0 4 6.5v11A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5V13" />
    <path d="M18.4 3.6a1.8 1.8 0 0 1 2.6 2.6l-8.3 8.3-3.4.9.9-3.4z" />
  </Svg>
);
export const Search = (p: P) => (
  <Svg {...p} strokeWidth={2.4}><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></Svg>
);
export const Mic = (p: P) => (
  <Svg {...p} strokeWidth={1.9}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M9 21h6" />
  </Svg>
);
export const Checklist = (p: P) => (
  <Svg {...p} strokeWidth={2}>
    <circle cx="5.5" cy="7" r="2.6" fill="currentColor" />
    <path d="m4.3 7 .9.9 1.6-1.8" stroke="var(--glass-solid, #fff)" strokeWidth={1.4} />
    <circle cx="5.5" cy="17" r="2.6" />
    <path d="M11 7h9.5M11 17h9.5" />
  </Svg>
);
export const Paperclip = (p: P) => (
  <Svg {...p} strokeWidth={1.9}>
    <path d="m20 11.5-8.2 8.2a5 5 0 0 1-7.1-7.1l8.6-8.6a3.4 3.4 0 0 1 4.8 4.8l-8.4 8.4a1.8 1.8 0 0 1-2.5-2.5l7.6-7.6" />
  </Svg>
);
export const Markup = (p: P) => (
  <Svg {...p} strokeWidth={1.9}>
    <circle cx="12" cy="12" r="9.2" />
    <path d="M8.6 20.5 11 9.5h2l2.4 11" />
    <path d="M11 9.5 12 6l1 3.5" fill="currentColor" />
  </Svg>
);
export const Lock = (p: P) => (
  <Svg {...p} stroke="none" fill="currentColor">
    <path d="M7 10V7.5a5 5 0 0 1 10 0V10h.5A1.5 1.5 0 0 1 19 11.5v8a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-8A1.5 1.5 0 0 1 6.5 10zm2.2 0h5.6V7.5a2.8 2.8 0 0 0-5.6 0z" />
  </Svg>
);
export const LockOpen = (p: P) => (
  <Svg {...p} stroke="none" fill="currentColor">
    <path d="M15 10V7.5a2.8 2.8 0 0 0-5.6 0V8H7.2v-.5a5 5 0 0 1 10 0V10h.3A1.5 1.5 0 0 1 19 11.5v8a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-8A1.5 1.5 0 0 1 6.5 10z" />
  </Svg>
);
export const Trash = (p: P) => (
  <Svg {...p} strokeWidth={1.9}>
    <path d="M4 6.5h16M9.5 6.5V4.8c0-.7.5-1.3 1.3-1.3h2.4c.8 0 1.3.6 1.3 1.3v1.7" />
    <path d="m6 6.5.9 12.6c.1 1 .9 1.9 2 1.9h6.2c1.1 0 1.9-.9 2-1.9L18 6.5M10 10.5v6.5M14 10.5v6.5" />
  </Svg>
);
export const Pin = (p: P) => (
  <Svg {...p} stroke="none" fill="currentColor">
    <path d="M8 3h8l-1.3 6.2 3.3 3.3v1.5h-5.1L12 21l-.9-7H6v-1.5l3.3-3.3z" />
  </Svg>
);
export const PinSlash = (p: P) => (
  <Svg {...p}>
    <path d="M8 3h8l-1.3 6.2 3.3 3.3v1.5h-5.1L12 21l-.9-7H6v-1.5l3.3-3.3z" fill="currentColor" stroke="none" />
    <path d="m3.5 3.5 17 17" stroke="var(--slash-bg, #fff)" strokeWidth={4} />
    <path d="m3.5 3.5 17 17" />
  </Svg>
);
export const Folder = (p: P) => (
  <Svg {...p} strokeWidth={1.9}>
    <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h3.7l2 2.2h7.3A2.5 2.5 0 0 1 21 9.7v7.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z" />
    <path d="M3 10h18" />
  </Svg>
);
export const FolderPlus = (p: P) => (
  <Svg {...p} strokeWidth={1.9}>
    <path d="M12 20H5.5A2.5 2.5 0 0 1 3 17.5v-10A2.5 2.5 0 0 1 5.5 5h3.7l2 2.2h7.3A2.5 2.5 0 0 1 21 9.7V12" />
    <path d="M18 15v6M15 18h6" />
  </Svg>
);
export const Check = (p: P) => (
  <Svg {...p} strokeWidth={2.4}><path d="m4.5 12.5 5 5 10-11" /></Svg>
);
export const Close = (p: P) => (
  <Svg {...p} strokeWidth={2.4}><path d="M6 6l12 12M18 6 6 18" /></Svg>
);
export const Plus = (p: P) => (
  <Svg {...p} strokeWidth={2.2}><path d="M12 5v14M5 12h14" /></Svg>
);
export const Undo = (p: P) => (
  <Svg {...p} strokeWidth={2}><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></Svg>
);
export const Redo = (p: P) => (
  <Svg {...p} strokeWidth={2}><path d="m15 14 5-5-5-5" /><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" /></Svg>
);
export const Gallery = (p: P) => (
  <Svg {...p} strokeWidth={1.9}>
    <rect x="3.5" y="3.5" width="7" height="7" rx="1.8" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.8" />
    <rect x="3.5" y="13.5" width="7" height="7" rx="1.8" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.8" />
  </Svg>
);
export const ListIcon = (p: P) => (
  <Svg {...p} strokeWidth={1.9}><path d="M8.5 6.5h12M8.5 12h12M8.5 17.5h12" /><circle cx="4" cy="6.5" r=".8" fill="currentColor" /><circle cx="4" cy="12" r=".8" fill="currentColor" /><circle cx="4" cy="17.5" r=".8" fill="currentColor" /></Svg>
);
export const SelectIcon = (p: P) => (
  <Svg {...p} strokeWidth={1.9}><circle cx="12" cy="12" r="9" /><path d="m8 12.3 2.8 2.8L16.2 9.5" /></Svg>
);
export const Calendar = (p: P) => (
  <Svg {...p} strokeWidth={1.9}><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></Svg>
);
export const SortIcon = (p: P) => (
  <Svg {...p} strokeWidth={1.9}><path d="M7 4v16M3.5 16.5 7 20l3.5-3.5M17 20V4M13.5 7.5 17 4l3.5 3.5" /></Svg>
);
export const Recover = (p: P) => (
  <Svg {...p} strokeWidth={1.9}><path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5" /><path d="M4 4v4.5h4.5" /></Svg>
);
