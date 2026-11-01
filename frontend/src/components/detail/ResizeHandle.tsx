import { useCallback, useEffect, useRef, useState } from 'react';

interface ResizeHandleProps {
  onResize: (delta: number) => void;
  onResizeEnd?: () => void;
}

const ResizeHandle: React.FC<ResizeHandleProps> = ({ onResize, onResizeEnd }) => {
  const handle = useRef<HTMLDivElement>(null);
  const dragging = useRef<{ y: number; cursor: string; userSelect: string } | null>(null);
  const [actualHeight, setActualHeight] = useState(0);
  const finish = useCallback(() => {
    if (!dragging.current) return;
    document.body.style.cursor = dragging.current.cursor;
    document.body.style.userSelect = dragging.current.userSelect;
    dragging.current = null;
    onResizeEnd?.();
  }, [onResizeEnd]);
  useEffect(() => {
    window.addEventListener('blur', finish);
    return () => { window.removeEventListener('blur', finish); finish(); };
  }, [finish]);
  useEffect(() => {
    const panel = handle.current?.parentElement;
    if (!panel) return;
    const measure = () => setActualHeight(panel.clientHeight);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(panel);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={handle}
      role="separator"
      aria-label="Resize inspector"
      aria-orientation="horizontal"
      aria-valuenow={actualHeight}
      aria-valuetext={`${actualHeight} pixels`}
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault();
          onResize(event.key === 'ArrowUp' ? 20 : -20);
        }
      }}
      className="resize-handle relative group shrink-0 touch-none"
      onPointerDown={(event) => {
        if (event.button !== undefined && event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.focus();
        event.currentTarget.setPointerCapture?.(event.pointerId);
        dragging.current = { y: event.clientY, cursor: document.body.style.cursor, userSelect: document.body.style.userSelect };
        document.body.style.cursor = 'ns-resize';
        document.body.style.userSelect = 'none';
      }}
      onPointerMove={(event) => {
        if (!dragging.current) return;
        const delta = dragging.current.y - event.clientY;
        dragging.current.y = event.clientY;
        onResize(delta);
      }}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
      onBlur={finish}
    >
      <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-0.5 bg-transparent group-hover:bg-primary/50 transition-colors" />
      <div className="absolute left-1/2 -translate-x-1/2 top-1/2 -translate-y-1/2 w-8 h-1 rounded-full bg-base-content/20 group-hover:bg-primary/50 transition-colors" />
    </div>
  );
};

export default ResizeHandle;
