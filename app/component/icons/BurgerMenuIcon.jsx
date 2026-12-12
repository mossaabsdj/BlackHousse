// components/icons/BurgerMenuIcon.jsx
const MASK = "url(/icons/burger-menu.svg) center / contain no-repeat";

export function BurgerMenuIcon({ size = 24, className = "", style, ...props }) {
  return (
    <span
      aria-hidden="true"
      className={"inline-block shrink-0 bg-current " + className}
      style={{ width: size, height: size, WebkitMask: MASK, mask: MASK, ...style }}
      {...props}
    />
  );
}