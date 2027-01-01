import type { Personal } from '../../src/tabs/personal';
declare global {
  interface Window {
    demo: {
      variant: string;
      data?: Personal;
      open: (variant: 'setup' | 'board', data?: Personal) => void;
    };
  }
}
