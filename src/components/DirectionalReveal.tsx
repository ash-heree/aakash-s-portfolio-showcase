import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useRef,
  type ElementType,
  type FormEventHandler,
  type ForwardedRef,
  type ReactNode,
} from "react";
import {
  motion,
  useAnimationControls,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  type HTMLMotionProps,
  type MotionValue,
  type TargetAndTransition,
  type ViewportOptions,
} from "framer-motion";

type ScrollDirection = "down" | "up";
type RevealTag = "div" | "form" | "h3";

const ScrollDirectionContext = createContext<MotionValue<ScrollDirection> | null>(null);

export const ScrollDirectionProvider = ({ children }: { children: ReactNode }) => {
  const { scrollY } = useScroll();
  const direction = useMotionValue<ScrollDirection>("down");
  const previousY = useRef(0);
  const candidate = useRef<ScrollDirection | null>(null);
  const candidateDistance = useRef(0);

  useMotionValueEvent(scrollY, "change", (latest) => {
    const delta = latest - previousY.current;
    previousY.current = latest;
    if (Math.abs(delta) < 0.25) return;

    const nextDirection: ScrollDirection = delta > 0 ? "down" : "up";
    if (nextDirection === direction.get()) {
      candidate.current = null;
      candidateDistance.current = 0;
      return;
    }

    if (candidate.current !== nextDirection) {
      candidate.current = nextDirection;
      candidateDistance.current = 0;
    }
    candidateDistance.current += Math.abs(delta);

    // Ignore tiny scroll jitter; update only after a deliberate 3px direction change.
    if (candidateDistance.current >= 3) {
      direction.set(nextDirection);
      candidate.current = null;
      candidateDistance.current = 0;
    }
  });

  return (
    <ScrollDirectionContext.Provider value={direction}>
      {children}
    </ScrollDirectionContext.Provider>
  );
};

type DirectionalRevealProps = Omit<
  HTMLMotionProps<"div">,
  | "initial"
  | "animate"
  | "whileInView"
  | "viewport"
  | "onViewportEnter"
  | "onViewportLeave"
  | "onSubmit"
> & {
  as?: RevealTag;
  initial?: TargetAndTransition | false;
  whileInView: TargetAndTransition;
  viewport?: ViewportOptions;
  onSubmit?: FormEventHandler<HTMLFormElement>;
};

const motionElements: Record<RevealTag, ElementType> = {
  div: motion.div,
  form: motion.form,
  h3: motion.h3,
};

const assignRef = (ref: ForwardedRef<HTMLElement>, node: HTMLElement | null) => {
  if (typeof ref === "function") ref(node);
  else if (ref) ref.current = node;
};

const DirectionalReveal = forwardRef<HTMLElement, DirectionalRevealProps>(
  function DirectionalReveal(
    {
      as = "div",
      initial,
      whileInView: visibleTarget,
      viewport,
      ...motionProps
    },
    forwardedRef,
  ) {
    const direction = useContext(ScrollDirectionContext);
    if (!direction) {
      throw new Error("DirectionalReveal must be rendered inside ScrollDirectionProvider.");
    }

    const controls = useAnimationControls();
    const reduced = useReducedMotion();
    const elementRef = useRef<HTMLElement | null>(null);
    const inView = useRef(false);
    const isRevealed = useRef(Boolean(reduced) || initial === false);
    const hiddenTarget = initial && initial !== false ? initial : visibleTarget;

    const setRef = useCallback(
      (node: HTMLElement | null) => {
        elementRef.current = node;
        assignRef(forwardedRef, node);
      },
      [forwardedRef],
    );

    const reveal = useCallback(() => {
      if (reduced) {
        controls.set(visibleTarget);
        isRevealed.current = true;
        return;
      }
      if (isRevealed.current) return;
      controls.stop();
      isRevealed.current = true;
      void controls.start(visibleTarget);
    }, [controls, reduced, visibleTarget]);

    const conceal = useCallback(() => {
      if (reduced) {
        controls.set(visibleTarget);
        isRevealed.current = true;
        return;
      }
      if (!isRevealed.current) return;
      controls.stop();
      isRevealed.current = false;
      void controls.start(hiddenTarget);
    }, [controls, hiddenTarget, reduced, visibleTarget]);

    const handleViewportEnter = useCallback(() => {
      inView.current = true;
      if (direction.get() === "down") reveal();
      else if (reduced) reveal();
    }, [direction, reduced, reveal]);

    const handleViewportLeave = useCallback(() => {
      inView.current = false;
      if (direction.get() === "up") conceal();
    }, [conceal, direction]);

    useMotionValueEvent(direction, "change", (nextDirection) => {
      if (nextDirection === "down" && inView.current) reveal();
      if (nextDirection === "up" && !inView.current) conceal();
    });

    const MotionElement = motionElements[as];

    return (
      <MotionElement
        {...motionProps}
        ref={setRef}
        initial={reduced || initial === false ? visibleTarget : hiddenTarget}
        animate={controls}
        viewport={{ ...viewport, once: false, amount: viewport?.amount ?? 0.12 }}
        onViewportEnter={handleViewportEnter}
        onViewportLeave={handleViewportLeave}
      />
    );
  },
);

DirectionalReveal.displayName = "DirectionalReveal";

export default DirectionalReveal;