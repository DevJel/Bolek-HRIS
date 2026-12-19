import type { ReactNode } from 'react';

function UniformSvg({
  children,
  size = 18,
  color = 'currentColor',
  strokeWidth = 1.75,
}: {
  children: ReactNode;
  size?: number;
  color?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const NavIcons = {
  home: (
    <UniformSvg strokeWidth={1.8}>
      <path d="M3.5 11.2 12 4l8.5 7.2" />
      <path d="M6 9.6V20h12V9.6" />
      <path className="nv-door" d="M10 20v-5h4v5Z" />
    </UniformSvg>
  ),
  users: (
    <UniformSvg strokeWidth={1.8}>
      <circle cx="9.5" cy="8.5" r="3.2" />
      <path d="M3.5 19.5c.9-3.1 3.1-4.5 6-4.5s5.1 1.4 6 4.5" />
      <path d="M16.2 5.7a2.8 2.8 0 0 1 0 5.4" />
      <path d="M17.5 15.2c1.8.5 3 1.7 3.5 4.3" />
    </UniformSvg>
  ),
  drop: (
    <UniformSvg strokeWidth={1.8}>
      <path d="M12 3.5s6 6.4 6 10.6a6 6 0 0 1-12 0C6 9.9 12 3.5 12 3.5Z" />
      <path d="M9.8 14.5a2.3 2.3 0 0 0 2.2 2.2" />
    </UniformSvg>
  ),
  globe: (
    <UniformSvg strokeWidth={1.8}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.6 2.4 2.6 14.6 0 17M12 3.5c-2.6 2.4-2.6 14.6 0 17" />
    </UniformSvg>
  ),
  plane: (
    <UniformSvg strokeWidth={1.8}>
      <path d="M21 12.2 3.6 5.4l2.7 6.8-2.7 6.4L21 12.2Zm-14.7 0H13" />
    </UniformSvg>
  ),
  user: (
    <UniformSvg strokeWidth={1.8}>
      <circle cx="12" cy="8.5" r="3.6" />
      <path d="M4.8 20c1.2-3.4 4-5 7.2-5s6 1.6 7.2 5" />
    </UniformSvg>
  ),
};

export type UiIconName =
  | 'search'
  | 'bell'
  | 'plus'
  | 'close'
  | 'users'
  | 'pulse'
  | 'clock'
  | 'currency'
  | 'check'
  | 'mail'
  | 'send'
  | 'download'
  | 'github'
  | 'cloud'
  | 'shield'
  | 'logIn'
  | 'logOut'
  | 'rotateCcw'
  | 'arrowLeft'
  | 'key'
  | 'trash'
  | 'alert'
  | 'loader'
  | 'checkCircle'
  | 'edit'
  | 'chat';

export function UiIcon({
  name,
  size = 18,
  color = 'currentColor',
}: {
  name: UiIconName;
  size?: number;
  color?: string;
}) {
  switch (name) {
    case 'search':
      return (
        <UniformSvg size={size} color={color}>
          <circle cx="11" cy="11" r="7.2" />
          <path d="m20 20-3.8-3.8" />
        </UniformSvg>
      );
    case 'bell':
      return (
        <UniformSvg size={size} color={color}>
          <path d="M18 9a6 6 0 1 0-12 0c0 5.6-2 7-2 7h16s-2-1.4-2-7" />
          <path d="M10.2 19.5a2 2 0 0 0 3.6 0" />
        </UniformSvg>
      );
    case 'plus':
      return (
        <UniformSvg size={size} color={color}>
          <path d="M12 5v14M5 12h14" />
        </UniformSvg>
      );
    case 'close':
      return (
        <UniformSvg size={size} color={color}>
          <path d="M6 6l12 12M18 6L6 18" />
        </UniformSvg>
      );
    case 'chat':
      return (
        <UniformSvg size={size} color={color}>
          <path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H8l-4 2v-5.5a7.5 7.5 0 1 1 16-4Z" />
        </UniformSvg>
      );
    case 'users':
      return (
        <UniformSvg size={size} color={color}>
          <circle cx="9.5" cy="8.5" r="3.2" />
          <path d="M3.5 19.5c.9-3.1 3.1-4.5 6-4.5s5.1 1.4 6 4.5" />
          <path d="M16.2 5.7a2.8 2.8 0 0 1 0 5.4" />
          <path d="M17.5 15.2c1.8.5 3 1.7 3.5 4.3" />
        </UniformSvg>
      );
    case 'pulse':
      return (
        <UniformSvg size={size} color={color}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M8 12.2h2.2l1.3-3.2 2 6 1.3-2.8H16" />
        </UniformSvg>
      );
    case 'clock':
      return (
        <UniformSvg size={size} color={color}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 7.5V12l3 2" />
        </UniformSvg>
      );
    case 'currency':
      return (
        <UniformSvg size={size} color={color}>
          <path d="M12 3.5v17" />
          <path d="M16.2 7.5c0-1.7-1.9-2.8-4.2-2.8s-4.2 1.1-4.2 2.8c0 1.8 1.9 2.5 4.2 3 2.3.5 4.2 1.2 4.2 3.1 0 1.8-1.9 2.9-4.2 2.9s-4.2-1.1-4.2-2.9" />
        </UniformSvg>
      );
    case 'check':
      return (
        <UniformSvg size={size} color={color}>
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </UniformSvg>
      );
    case 'mail':
      return (
        <UniformSvg size={size} color={color}>
          <rect x="3.5" y="5.5" width="17" height="13" rx="2.5" />
          <path d="m4.5 7 7.5 5.5L19.5 7" />
        </UniformSvg>
      );
    case 'send':
      return (
        <UniformSvg size={size} color={color}>
          <path d="M20.5 4.5 10.5 14.5" />
          <path d="m20.5 4.5-6.2 15.5-3.8-6.2L4.3 10l16.2-5.5Z" />
        </UniformSvg>
      );
    case 'download':
      return (
        <UniformSvg size={size} color={color}>
          <path d="M12 4.5v10.5" />
          <path d="m7.8 11.2 4.2 4.2 4.2-4.2" />
          <path d="M4.5 18.5h15" />
        </UniformSvg>
      );
    case 'github':
      return (
        <UniformSvg size={size} color={color}>
          <path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21" />
        </UniformSvg>
      );
    case 'cloud':
      return (
        <UniformSvg size={size} color={color}>
          <path d="M7.5 18h9.2a4.3 4.3 0 0 0 .5-8.6A5.5 5.5 0 0 0 6.5 10.7 3.7 3.7 0 0 0 7.5 18Z" />
        </UniformSvg>
      );
    case 'shield':
      return (
        <UniformSvg size={size} color={color}>
          <path d="M12 3.5 5 6.5v5.3c0 4.4 3 7.7 7 8.7 4-1 7-4.3 7-8.7V6.5l-7-3Z" />
          <path d="m9.2 12 2 2 3.8-4" />
        </UniformSvg>
      );
    case 'logIn':
      return (
        <UniformSvg size={size} color={color}>
          <path d="M14 4.5h3.5a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H14" />
          <path d="M4.5 12h10.5m-3.5-3.5L15 12l-3.5 3.5" />
        </UniformSvg>
      );
    case 'logOut':
      return (
        <UniformSvg size={size} color={color}>
          <path d="M10 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H10" />
          <path d="M19.5 12H9m7-3.5 3.5 3.5-3.5 3.5" />
        </UniformSvg>
      );
    case 'rotateCcw':
      return (
        <UniformSvg size={size} color={color}>
          <path d="M4.5 10.5A7.5 7.5 0 1 1 6 16.5" />
          <path d="M4.5 5.5v5h5" />
        </UniformSvg>
      );
    case 'arrowLeft':
      return (
        <UniformSvg size={size} color={color}>
          <path d="M19 12H5m5.5-5.5L5 12l5.5 5.5" />
        </UniformSvg>
      );
    case 'key':
      return (
        <UniformSvg size={size} color={color}>
          <circle cx="8.5" cy="14" r="4" />
          <path d="m11.5 11.2 7.5-6.7M16.5 6.8l2.5 2.5M14 9l2 2" />
        </UniformSvg>
      );
    case 'trash':
      return (
        <UniformSvg size={size} color={color}>
          <path d="M4.5 7h15" />
          <path d="M9.5 4.5h5" />
          <path d="M7 7v11.5a1.5 1.5 0 0 0 1.5 1.5h7a1.5 1.5 0 0 0 1.5-1.5V7" />
        </UniformSvg>
      );
    case 'alert':
      return (
        <UniformSvg size={size} color={color}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 8.2v4.6" />
          <path d="M12 15.8h.01" />
        </UniformSvg>
      );
    case 'loader':
      return (
        <UniformSvg size={size} color={color}>
          <path d="M12 4.5a7.5 7.5 0 1 1-7.5 7.5" />
        </UniformSvg>
      );
    case 'checkCircle':
      return (
        <UniformSvg size={size} color={color}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="m8.8 12.2 2.2 2.2 4.4-4.6" />
        </UniformSvg>
      );
    case 'edit':
      return (
        <UniformSvg size={size} color={color}>
          <path d="M12.5 5.5 18.5 11.5" />
          <path d="M4.5 19.5h4.2L19.5 8.7a1.7 1.7 0 0 0 0-2.4l-1.8-1.8a1.7 1.7 0 0 0-2.4 0L4.5 15.3v4.2Z" />
        </UniformSvg>
      );
  }
}
