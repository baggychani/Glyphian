import {
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type KeyboardEvent,
  type PointerEvent,
} from "react";

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & {
  onConfirm: () => void;
  duration?: number;
  requireHold?: boolean;
};

export function HoldDangerButton({
  onConfirm,
  duration = 1500,
  requireHold = true,
  disabled,
  className,
  children,
  ...rest
}: Props) {
  const [holding, setHolding] = useState(false);
  const [pastHalf, setPastHalf] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const frameRef = useRef(0);
  const startRef = useRef(0);
  const pointerRef = useRef<number | null>(null);
  const firedRef = useRef(false);
  const confirmRef = useRef(onConfirm);
  confirmRef.current = onConfirm;

  const stop = () => {
    if (frameRef.current) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = 0;
    }
    pointerRef.current = null;
    setHolding(false);
    setPastHalf(false);
    btnRef.current?.style.setProperty("--hold", "0");
  };

  useEffect(() => () => stop(), []);
  useEffect(() => {
    if (disabled || !requireHold) stop();
  }, [disabled, requireHold]);

  const begin = () => {
    if (disabled || !requireHold || frameRef.current) return;
    firedRef.current = false;
    startRef.current = performance.now();
    setHolding(true);
    setPastHalf(false);
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - startRef.current) / duration));
      btnRef.current?.style.setProperty("--hold", p.toFixed(4));
      if (p >= 0.42) setPastHalf(true);
      if (p >= 1) {
        firedRef.current = true;
        stop();
        confirmRef.current();
        return;
      }
      frameRef.current = requestAnimationFrame(tick);
    };
    frameRef.current = requestAnimationFrame(tick);
  };

  const handlePointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (disabled || e.button !== 0) return;
    if (!requireHold) return;
    e.preventDefault();
    pointerRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    begin();
  };

  const handlePointerEnd = (e: PointerEvent<HTMLButtonElement>) => {
    if (pointerRef.current !== null && e.pointerId !== pointerRef.current) return;
    stop();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled || e.repeat) return;
    if (e.key === "Enter" || e.key === " ") {
      if (!requireHold) return;
      e.preventDefault();
      begin();
    }
  };

  const handleKeyUp = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      if (requireHold) stop();
    }
  };

  return (
    <button
      {...rest}
      ref={btnRef}
      type="button"
      disabled={disabled}
      data-hold-danger={requireHold ? "true" : "false"}
      className={
        "hold-danger" +
        (requireHold ? " armed" : "") +
        (holding ? " holding" : "") +
        (pastHalf ? " past-half" : "") +
        (className ? " " + className : "")
      }
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onLostPointerCapture={handlePointerEnd}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      onBlur={stop}
      onClick={(e) => {
        if (disabled) return;
        if (requireHold) {
          e.preventDefault();
          return;
        }
        onConfirm();
      }}
    >
      {requireHold && (
        <span className="hold-fill" aria-hidden="true">
          <span className="hold-body" />
          <svg
            className="hold-wave wave-back"
            viewBox="0 0 18 120"
            preserveAspectRatio="none"
          >
            <path d="M0 0 H7 C15 15, 1 30, 8 45 C15 60, 1 75, 8 90 C15 105, 1 120, 7 120 H0 Z" />
          </svg>
          <svg
            className="hold-wave wave-front"
            viewBox="0 0 18 120"
            preserveAspectRatio="none"
          >
            <path d="M0 0 H8 C1 15, 16 30, 9 45 C1 60, 16 75, 9 90 C1 105, 16 120, 8 120 H0 Z" />
          </svg>
        </span>
      )}
      <span className="hold-label">{children}</span>
    </button>
  );
}
